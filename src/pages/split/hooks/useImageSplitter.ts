import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import type {
  GeneratedResultMode,
  ManualSliceStarts,
  Orientation,
  SplitImage,
  SplitSourceItemSummary,
} from '@/pages/split/types';
import {
  applyManualStartsToPlan,
  buildAxisSplitImages,
  buildAxisSplitPlan,
  buildGridSplitPlan,
  buildGridSplitImages,
  buildTransferFiles,
  exportSplitImagesZip,
  exportSplitImagesIndividually,
  generatePreviewImageUrl,
  revokeGeneratedImageUrls,
} from '@/pages/split/utils';
import { setPendingCropTransfer } from '@/utils/crop-transfer';
import { createJpegWasmPreview, cropJpegWithWasm } from '@/utils/jpeg-wasm';
import { createJpegNativePreview, cropJpegNativelyWithPreview } from '@/utils/jpeg-native';
import { getJpegDimensions } from '@/utils/large-image';

interface SourceImageItem extends SplitSourceItemSummary {
  image: HTMLImageElement;
  originalUrl: string;
  previewUrl: string;
  file?: File;
  wasmSource?: boolean;
  nativeSource?: boolean;
  localSourceId?: string;
}

export interface SplitLoadingStatus {
  title: string;
  detail: string;
  completed?: number;
  total?: number;
}

const revokeSourceImageUrls = (items: SourceImageItem[]) => {
  items.forEach((item) => {
    if (item.localSourceId) {
      void fetch(`/__local_split/item/${item.localSourceId}`, { method: 'DELETE' });
      return;
    }
    URL.revokeObjectURL(item.originalUrl);
    if (item.previewUrl !== item.originalUrl) {
      URL.revokeObjectURL(item.previewUrl);
    }
  });
};

const MAX_BROWSER_IMAGE_PIXELS = 80_000_000;
const MAX_BROWSER_IMAGE_SIDE = 16_384;
const LOCAL_SPLIT_REQUEST_TIMEOUT_MS = 15_000;
const BROWSER_IMAGE_LOAD_TIMEOUT_MS = 30_000;
const WASM_PREVIEW_MAX_DIMENSION = 2400;
// Keep each browser-side tile below a pixel budget appropriate for its decoder
// so common high-res slices (e.g. 7548x7548 ~= 57MP) stay intact instead of
// being unexpectedly subdivided, while still guarding against OOM on 1-tile
// multi-hundred-megapixel crops.
const NATIVE_MAX_TILE_PIXELS = 128_000_000;
const WASM_MAX_TILE_PIXELS = 96_000_000;
const MAX_BROWSER_TILE_SIDE = 16_384;
// Above 512MB compressed JPEG, prefer streaming libvips WASM first (when
// cross-origin isolated) to avoid native full-file decode memory spikes.
const STREAM_WASM_FIRST_FILE_BYTES = 512 * 1024 * 1024;
const PREVIEW_THUMB_MAX_DIMENSION = 960;

const canUseLocalSplitService = () => {
  if (typeof window === 'undefined') return false;
  // localSplitPlugin is injected by Vite's dev server; deployed builds must stay client-only.
  return import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(window.location.hostname);
};

const loadImage = (url: string): Promise<HTMLImageElement> => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('无法读取图片预览'));
  image.src = url;
});

const importLargeJpegLocally = async (
  file: File,
  index: number,
  onStatus: (status: SplitLoadingStatus) => void
): Promise<SourceImageItem> => {
  const result = await new Promise<{ id: string; width: number; height: number; previewUrl: string }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/__local_split/import');
    request.timeout = LOCAL_SPLIT_REQUEST_TIMEOUT_MS;
    request.setRequestHeader('Content-Type', 'image/jpeg');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onStatus({ title: '正在传入原图', detail: `${file.name} · 已传输 ${Math.round(event.loaded / event.total * 100)}%`,
          completed: event.loaded, total: event.total });
      }
    };
    request.upload.onload = () => onStatus({ title: '正在生成预览', detail: `${file.name} · 原图已传入，正在读取尺寸与缩略图` });
    request.onerror = () => reject(new Error('本地大图处理服务不可用。请通过本机 Vite 服务打开应用。'));
    request.ontimeout = () => reject(new Error('本地大图处理服务响应超时。'));
    request.onabort = () => reject(new Error('本地大图处理服务请求已取消。'));
    request.onload = () => {
      let payload: { id?: string; width?: number; height?: number; previewUrl?: string; error?: string } = {};
      try { payload = JSON.parse(request.responseText); } catch { /* handled below */ }
      if (request.status < 200 || request.status >= 300 || !payload.id || !payload.previewUrl || !payload.width || !payload.height) {
        reject(new Error(payload.error || '本地大图服务未启用。请通过本机 Vite 服务打开应用。'));
        return;
      }
      resolve(payload as { id: string; width: number; height: number; previewUrl: string });
    };
    request.send(file);
  });
  try {
    const image = await loadImage(result.previewUrl);
    return {
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: file.name,
      naturalWidth: result.width,
      naturalHeight: result.height,
      image,
      originalUrl: result.previewUrl,
      previewUrl: result.previewUrl,
      localSourceId: result.id,
    };
  } catch (error) {
    void fetch(`/__local_split/item/${result.id}`, { method: 'DELETE' });
    throw error;
  }
};

const loadBrowserImageItem = async (
  file: File,
  index: number,
  onStatus: (status: SplitLoadingStatus) => void
): Promise<SourceImageItem> => {
  onStatus({ title: '正在读取图片', detail: file.name });
  const originalUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        reject(new Error(`读取图片超时：${file.name}`));
      }, BROWSER_IMAGE_LOAD_TIMEOUT_MS);
      image.onload = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      image.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error(`无法读取图片：${file.name}`));
      };
      image.src = originalUrl;
    });

    onStatus({ title: '正在生成预览', detail: file.name });
    const previewUrl = await generatePreviewImageUrl(image, originalUrl);

    return {
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: file.name,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      image,
      originalUrl,
      previewUrl,
    };
  } catch (error) {
    URL.revokeObjectURL(originalUrl);
    throw error;
  }
};

const loadLargeJpegWithWasm = async (
  file: File,
  index: number,
  jpegSize: { width: number; height: number },
  onStatus: (status: SplitLoadingStatus) => void
): Promise<SourceImageItem> => {
  onStatus({ title: '正在启动浏览器解码器', detail: `${file.name} · 首次使用会加载约 5MB WASM` });
  const preview = await createJpegWasmPreview(file, WASM_PREVIEW_MAX_DIMENSION);
  const previewUrl = URL.createObjectURL(preview.blob);
  try {
    const image = await loadImage(previewUrl);
    onStatus({ title: '已在浏览器中读取原图', detail: `${file.name} · ${jpegSize.width}×${jpegSize.height}` });
    return {
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: file.name,
      naturalWidth: jpegSize.width,
      naturalHeight: jpegSize.height,
      image,
      originalUrl: previewUrl,
      previewUrl,
      file,
      wasmSource: true,
    };
  } catch (error) {
    URL.revokeObjectURL(previewUrl);
    throw error;
  }
};

const loadLargeJpegNatively = async (
  file: File,
  index: number,
  jpegSize: { width: number; height: number },
  onStatus: (status: SplitLoadingStatus) => void
): Promise<SourceImageItem> => {
  onStatus({ title: '正在生成浏览器预览', detail: file.name });
  const preview = await createJpegNativePreview(file, jpegSize.width, jpegSize.height, WASM_PREVIEW_MAX_DIMENSION);
  const previewUrl = URL.createObjectURL(preview);
  try {
    const image = await loadImage(previewUrl);
    return {
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`,
      fileName: file.name,
      naturalWidth: jpegSize.width,
      naturalHeight: jpegSize.height,
      image,
      originalUrl: previewUrl,
      previewUrl,
      file,
      nativeSource: true,
    };
  } catch (error) {
    URL.revokeObjectURL(previewUrl);
    throw error;
  }
};

const loadSourceImageItem = async (file: File, index: number, onStatus: (status: SplitLoadingStatus) => void): Promise<SourceImageItem> => {
  const jpegSize = await getJpegDimensions(file);
  const oversize = jpegSize && (
    jpegSize.width * jpegSize.height > MAX_BROWSER_IMAGE_PIXELS ||
    Math.max(jpegSize.width, jpegSize.height) > MAX_BROWSER_IMAGE_SIDE
  );
  if (oversize && canUseLocalSplitService()) {
    try {
      return await importLargeJpegLocally(file, index, onStatus);
    } catch (error) {
      onStatus({ title: '本地大图服务不可用，尝试浏览器读取', detail: file.name });
      console.warn('Local split service unavailable; falling back to browser image loading.', error);
    }
  }
  if (oversize) {
    const preferStreamingWasm = file.size > STREAM_WASM_FIRST_FILE_BYTES
      && typeof window !== 'undefined'
      && window.crossOriginIsolated;

    if (preferStreamingWasm) {
      try {
        return await loadLargeJpegWithWasm(file, index, jpegSize!, onStatus);
      } catch (error) {
        console.warn('Streaming WASM preview failed for >512MB JPEG; trying native decoder.', error);
      }
    }
    if (typeof createImageBitmap === 'function') {
      try {
        return await loadLargeJpegNatively(file, index, jpegSize!, onStatus);
      } catch (error) {
        console.warn('Browser JPEG region decoder unavailable; trying WASM.', error);
      }
    }
    try {
      return await loadLargeJpegWithWasm(file, index, jpegSize!, onStatus);
    } catch (error) {
      console.warn('WASM JPEG decoder failed to load or decode the image.', error);
      const reason = error instanceof Error ? error.message : String(error);
      const isolationHint = window.crossOriginIsolated
        ? ''
        : ' 当前页面未启用跨源隔离，请直接刷新 /split 后重试。';
      throw new Error(
        `图片 ${file.name} 为 ${jpegSize!.width}×${jpegSize!.height}（约 ${Math.round(jpegSize!.width * jpegSize!.height / 1_000_000)} 百万像素），浏览器 WASM 处理失败：${reason}。${isolationHint}`
      );
    }
  }
  return loadBrowserImageItem(file, index, onStatus);
};

const buildLocalSplitImages = async (
  sourceId: string,
  regions: Array<{ x: number; y: number; width: number; height: number; fileName: string }>,
  onProgress?: (completed: number, total: number) => void,
  quality = 0.95
): Promise<SplitImage[]> => {
  const images: SplitImage[] = [];
  try {
    for (const [index, region] of regions.entries()) {
      const query = new URLSearchParams({
        x: String(region.x), y: String(region.y),
        w: String(region.width), h: String(region.height), quality: String(Math.round(quality * 100)),
      });
      const response = await fetch(`/__local_split/crop/${sourceId}?${query}`);
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error || `第 ${index + 1} 张切片生成失败`);
      }
      const blob = await response.blob();
      const previewResponse = await fetch(`/__local_split/crop/${sourceId}?${query}&preview=1`);
      if (!previewResponse.ok) throw new Error(`第 ${index + 1} 张切片预览生成失败`);
      const previewBlob = await previewResponse.blob();
      images.push({ id: index, url: URL.createObjectURL(blob),
        previewUrl: URL.createObjectURL(previewBlob), blob, fileName: region.fileName });
      onProgress?.(index + 1, regions.length);
    }
    return images;
  } catch (error) {
    revokeGeneratedImageUrls(images);
    throw error;
  }
};

const buildWasmSplitImages = async (
  file: File,
  regions: Array<{ x: number; y: number; width: number; height: number; fileName: string }>,
  onProgress?: (completed: number, total: number) => void,
  quality = 0.95
): Promise<SplitImage[]> => {
  const images: SplitImage[] = [];
  try {
    for (const [index, region] of regions.entries()) {
      const result = await cropJpegWithWasm(file, {
        x: region.x,
        y: region.y,
        width: region.width,
        height: region.height,
      }, Math.round(quality * 100));
      const url = URL.createObjectURL(result.blob);
      let previewUrl = url;
      if (typeof createImageBitmap === 'function' && Math.max(result.width, result.height) > PREVIEW_THUMB_MAX_DIMENSION) {
        try {
          const thumbFile = new File([result.blob], region.fileName, { type: 'image/jpeg' });
          const thumbBlob = await createJpegNativePreview(thumbFile, result.width, result.height, PREVIEW_THUMB_MAX_DIMENSION);
          previewUrl = URL.createObjectURL(thumbBlob);
        } catch {
          // Fall back to full-res blob URL if thumbnail downscale fails.
        }
      }
      images.push({
        id: index,
        url,
        previewUrl,
        blob: result.blob,
        fileName: region.fileName,
      });
      onProgress?.(index + 1, regions.length);
    }
    return images;
  } catch (error) {
    revokeGeneratedImageUrls(images);
    throw error;
  }
};

const buildNativeSplitImages = async (
  file: File,
  regions: WasmRegion[],
  onProgress?: (completed: number, total: number) => void,
  quality = 0.95
): Promise<SplitImage[]> => {
  if (regions.length === 0) return [];
  const results = new Array<SplitImage | undefined>(regions.length);
  const maxTilePixels = regions.reduce((max, region) => Math.max(max, region.width * region.height), 0);
  const hardwareThreads = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? navigator.hardwareConcurrency
    : 2;
  const maxConcurrency = (file.size > 250 * 1024 * 1024 || maxTilePixels > 80_000_000)
    ? 1
    : (file.size > 100 * 1024 * 1024 || maxTilePixels > 24_000_000)
      ? 2
      : 3;
  const concurrency = Math.max(1, Math.min(regions.length, maxConcurrency, hardwareThreads));

  let nextIndex = 0;
  let completed = 0;
  let firstError: unknown = null;

  const runWorker = async () => {
    while (firstError === null) {
      const currentIndex = nextIndex;
      if (currentIndex >= regions.length) return;
      nextIndex += 1;
      const region = regions[currentIndex];
      try {
        const { blob, previewBlob } = await cropJpegNativelyWithPreview(file, region, quality);
        if (firstError !== null) return;
        const url = URL.createObjectURL(blob);
        const previewUrl = previewBlob ? URL.createObjectURL(previewBlob) : url;
        results[currentIndex] = { id: currentIndex, url, previewUrl, blob, fileName: region.fileName };
        completed += 1;
        onProgress?.(completed, regions.length);
      } catch (error) {
        if (firstError === null) firstError = error;
        return;
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
    if (firstError !== null) throw firstError;
    return results.filter((item): item is SplitImage => Boolean(item));
  } catch (error) {
    revokeGeneratedImageUrls(results.filter((item): item is SplitImage => Boolean(item)));
    throw error;
  }
};

type WasmRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
  fileName: string;
};

const appendWasmPartSuffix = (fileName: string, part: number, total: number) => {
  if (total <= 1) return fileName;
  const dot = fileName.lastIndexOf('.');
  const suffix = `-part-${String(part).padStart(2, '0')}`;
  return dot > 0
    ? `${fileName.slice(0, dot)}${suffix}${fileName.slice(dot)}`
    : `${fileName}${suffix}`;
};

/** Keep each browser canvas below both its side and pixel budgets. */
const splitWasmRegions = (
  regions: WasmRegion[],
  orientation?: Orientation,
  maxTilePixels = WASM_MAX_TILE_PIXELS
): WasmRegion[] => {
  const result: WasmRegion[] = [];
  for (const region of regions) {
    const splitOrientation = orientation ?? (region.width >= region.height ? 'vertical' : 'horizontal');
    let columns = Math.max(1, Math.ceil(region.width / MAX_BROWSER_TILE_SIDE));
    let rows = Math.max(1, Math.ceil(region.height / MAX_BROWSER_TILE_SIDE));
    while (Math.ceil(region.width / columns) * Math.ceil(region.height / rows) > maxTilePixels) {
      if (splitOrientation === 'vertical') columns += 1;
      else rows += 1;
    }
    const tileWidth = Math.ceil(region.width / columns);
    const tileHeight = Math.ceil(region.height / rows);
    const partCount = columns * rows;

    for (let part = 0; part < partCount; part += 1) {
      const column = splitOrientation === 'vertical' ? Math.floor(part / rows) : part % columns;
      const row = splitOrientation === 'vertical' ? part % rows : Math.floor(part / columns);
      const xOffset = column * tileWidth;
      const yOffset = row * tileHeight;
      result.push({
        x: region.x + xOffset,
        y: region.y + yOffset,
        width: Math.min(tileWidth, region.width - xOffset),
        height: Math.min(tileHeight, region.height - yOffset),
        fileName: appendWasmPartSuffix(region.fileName, part + 1, partCount),
      });
    }
  }
  return result;
};

export function useImageSplitter() {
  const navigate = useNavigate();
  const [sourceItems, setSourceItems] = useState<SourceImageItem[]>([]);
  const [activeSourceId, setActiveSourceId] = useState<string | null>(null);
  const [aspectW, setAspectW] = useState<number>(1);
  const [aspectH, setAspectH] = useState<number>(1);
  const [gridRatioW, setGridRatioW] = useState<number | null>(null);
  const [gridRatioH, setGridRatioH] = useState<number | null>(null);
  const [hvMode, setHvMode] = useState<'ratio' | 'count'>('ratio');
  const [hvRatioW, setHvRatioW] = useState<number>(1);
  const [hvRatioH, setHvRatioH] = useState<number>(1);
  const [hvCount, setHvCount] = useState<number>(1);
  const [hvCountReduction, setHvCountReduction] = useState<number>(0);
  const [middleOverlapPercent, setMiddleOverlapPercent] = useState(10);
  const [overlapPercent, setOverlapPercent] = useState<number>(10);
  const [quality, setQuality] = useState(0.95);
  const axisOverlapPercent = hvMode === 'ratio' ? middleOverlapPercent : overlapPercent;
  const [generatedImages, setGeneratedImages] = useState<SplitImage[]>([]);
  const [generatedMode, setGeneratedMode] = useState<GeneratedResultMode>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState<SplitLoadingStatus | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [manualSliceStarts, setManualSliceStarts] = useState<ManualSliceStarts>({
    vertical: null,
    horizontal: null,
  });
  const [activePreviewOrientation, setActivePreviewOrientation] = useState<Orientation>('vertical');
  const sourceItemsRef = useRef<SourceImageItem[]>([]);
  const generatedImagesRef = useRef<SplitImage[]>([]);
  const lastPlanSignatureRef = useRef('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activeSource = useMemo(
    () => sourceItems.find((item) => item.id === activeSourceId) ?? sourceItems[0] ?? null,
    [activeSourceId, sourceItems]
  );
  const sourceImage = activeSource?.image ?? null;
  const sourceNaturalWidth = activeSource?.naturalWidth;
  const sourceNaturalHeight = activeSource?.naturalHeight;
  const sourceFileName = activeSource?.fileName ?? '';
  const previewUrl = activeSource?.previewUrl ?? null;
  const sourceImageSummaries = useMemo<SplitSourceItemSummary[]>(
    () => sourceItems.map(({ id, fileName, naturalWidth, naturalHeight }) => ({
      id,
      fileName,
      naturalWidth,
      naturalHeight,
    })),
    [sourceItems]
  );

  const baseVerticalPlan = useMemo(
    () =>
      activeSource
        ? buildAxisSplitPlan(
            'vertical',
            activeSource.naturalWidth,
            activeSource.naturalHeight,
            hvMode,
            hvRatioW,
            hvRatioH,
            hvCount,
            axisOverlapPercent,
            hvCountReduction,
            sourceFileName
          )
        : null,
    [activeSource, hvMode, hvRatioW, hvRatioH, hvCount, axisOverlapPercent, hvCountReduction, sourceFileName]
  );

  const baseHorizontalPlan = useMemo(
    () =>
      activeSource
        ? buildAxisSplitPlan(
            'horizontal',
            activeSource.naturalWidth,
            activeSource.naturalHeight,
            hvMode,
            hvRatioW,
            hvRatioH,
            hvCount,
            axisOverlapPercent,
            hvCountReduction,
            sourceFileName
          )
        : null,
    [activeSource, hvMode, hvRatioW, hvRatioH, hvCount, axisOverlapPercent, hvCountReduction, sourceFileName]
  );

  const verticalPlan = useMemo(
    () => applyManualStartsToPlan(baseVerticalPlan, manualSliceStarts.vertical),
    [baseVerticalPlan, manualSliceStarts.vertical]
  );

  const horizontalPlan = useMemo(
    () => applyManualStartsToPlan(baseHorizontalPlan, manualSliceStarts.horizontal),
    [baseHorizontalPlan, manualSliceStarts.horizontal]
  );
  const gridPlan = useMemo(
    () =>
      activeSource
        ? buildGridSplitPlan(
            activeSource.naturalWidth,
            activeSource.naturalHeight,
            aspectW,
            aspectH,
            gridRatioW,
            gridRatioH,
            overlapPercent,
            sourceFileName
          )
        : null,
    [aspectH, aspectW, gridRatioH, gridRatioW, overlapPercent, sourceFileName, activeSource]
  );

  const activePlan = activePreviewOrientation === 'vertical' ? verticalPlan : horizontalPlan;
  const planSignature = JSON.stringify({
    sourceId: activeSourceId,
    vertical: verticalPlan?.regions.map(({ start, size }) => [start, size]),
    horizontal: horizontalPlan?.regions.map(({ start, size }) => [start, size]),
    grid: gridPlan?.regions.map(({ startX, startY, width, height }) => [startX, startY, width, height]),
  });
  const activeTitle = activePreviewOrientation === 'vertical' ? '纵向分列预览' : '横向分行预览';
  const activeIsAdjusted = activePreviewOrientation === 'vertical'
    ? Boolean(manualSliceStarts.vertical)
    : Boolean(manualSliceStarts.horizontal);

  const setGeneratedImagesWithCleanup = useCallback((images: SplitImage[]) => {
    setGeneratedImages((current) => {
      revokeGeneratedImageUrls(current);
      return images;
    });
  }, []);
  const changeQuality = useCallback((value: number) => {
    setQuality(value);
    setGeneratedMode(null);
    setGeneratedImagesWithCleanup([]);
  }, [setGeneratedImagesWithCleanup]);

  useEffect(() => {
    if (lastPlanSignatureRef.current !== planSignature) {
      lastPlanSignatureRef.current = planSignature;
      if (activeSource?.localSourceId && generatedImages.length > 0) {
        setGeneratedImagesWithCleanup([]);
        setGeneratedMode(null);
      }
    }
  }, [activeSource, generatedImages.length, planSignature, setGeneratedImagesWithCleanup]);

  useEffect(() => {
    sourceItemsRef.current = sourceItems;
  }, [sourceItems]);

  useEffect(() => {
    if (!activeSourceId && sourceItems.length > 0) {
      setActiveSourceId(sourceItems[0].id);
      return;
    }

    if (activeSourceId && !sourceItems.some((item) => item.id === activeSourceId)) {
      setActiveSourceId(sourceItems[0]?.id ?? null);
    }
  }, [activeSourceId, sourceItems]);

  useEffect(() => {
    setManualSliceStarts({
      vertical: null,
      horizontal: null,
    });
  }, [activeSourceId, hvMode, hvRatioW, hvRatioH, hvCount, hvCountReduction, axisOverlapPercent, sourceItems.length]);

  useEffect(() => {
    generatedImagesRef.current = generatedImages;
  }, [generatedImages]);

  useEffect(() => {
    return () => {
      revokeSourceImageUrls(sourceItemsRef.current);
      revokeGeneratedImageUrls(generatedImagesRef.current);
    };
  }, []);

  useEffect(() => {
    if (!activeSource) return;

    setActivePreviewOrientation(
      activeSource.naturalHeight > activeSource.naturalWidth * 1.5 ? 'horizontal' : 'vertical'
    );
  }, [activeSource]);

  useEffect(() => {
    const syncGeneratedPreview = async () => {
      if (isProcessing || !generatedMode || generatedMode === 'grid' || sourceItems.length !== 1 || activeSource?.localSourceId || activeSource?.file) return;
      if (!sourceImage || !canvasRef.current || generatedImages.length === 0) return;

      const targetPlan = generatedMode === 'vertical' ? verticalPlan : horizontalPlan;
      if (!targetPlan) return;

      const syncedImages = await buildAxisSplitImages(
        sourceImage,
        canvasRef.current,
        generatedMode,
        targetPlan,
        undefined,
        quality
      );
      setGeneratedImagesWithCleanup(syncedImages);
    };

    void syncGeneratedPreview();
  }, [
    generatedMode,
    activeSource,
    generatedImages.length,
    horizontalPlan,
    isProcessing,
    setGeneratedImagesWithCleanup,
    sourceImage,
    sourceItems.length,
    verticalPlan,
    quality,
  ]);

  const commitManualRegionStarts = useCallback((orientation: Orientation, starts: number[]) => {
    const currentPlan = orientation === 'vertical' ? verticalPlan : horizontalPlan;
    if (!currentPlan) return;

    setManualSliceStarts((prev) => ({
      ...prev,
      [orientation]: starts.slice(0, currentPlan.regions.length),
    }));
  }, [horizontalPlan, verticalPlan]);

  const resetManualRegionStart = useCallback((orientation: Orientation) => {
    setManualSliceStarts((prev) => ({
      ...prev,
      [orientation]: null,
    }));
  }, []);

  const handleFileChange = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files?.length) return;

    const files = Array.from(event.target.files);
    setIsImporting(true);
    setLoadingStatus({ title: '准备导入图片', detail: `共 ${files.length} 张` });
    void (async () => {
      try {
        const nextSourceItems: SourceImageItem[] = [];
        try {
          for (const [index, file] of files.entries()) {
            const item = await loadSourceImageItem(file, index, (status) => setLoadingStatus({
              ...status, detail: files.length > 1 ? `第 ${index + 1}/${files.length} 张 · ${status.detail}` : status.detail,
            }));
            nextSourceItems.push(item);
            setLoadingStatus({ title: '正在导入图片', detail: `已完成 ${index + 1}/${files.length} 张`, completed: index + 1, total: files.length });
          }
        } catch (error) {
          revokeSourceImageUrls(nextSourceItems);
          throw error;
        }
        revokeSourceImageUrls(sourceItemsRef.current);
        setSourceItems(nextSourceItems);
        setActiveSourceId(nextSourceItems[0]?.id ?? null);
        setGeneratedMode(null);
        setGeneratedImagesWithCleanup([]);
      } catch (error) {
        console.error('Error loading source images:', error);
        toast.error(error instanceof Error ? error.message : '读取图片时出错');
      } finally {
        setIsImporting(false);
        setLoadingStatus(null);
      }
    })();
  }, [setGeneratedImagesWithCleanup]);

  const handleActiveSourceChange = useCallback((id: string) => {
    setActiveSourceId(id);
  }, []);

  const handleAxisSplit = useCallback(async (orientation: Orientation) => {
    if (sourceItems.length === 0 || !canvasRef.current) return;

    setActivePreviewOrientation(orientation);
    setIsProcessing(true);
    setLoadingStatus({ title: '准备生成切片', detail: `共 ${sourceItems.length} 张原图` });
    setGeneratedMode(orientation);
    setGeneratedImagesWithCleanup([]);

    try {
      const nextImages: SplitImage[] = [];
      let nextId = 0;

      for (const [sourceIndex, item] of sourceItems.entries()) {
        let plan = buildAxisSplitPlan(
          orientation,
          item.naturalWidth,
          item.naturalHeight,
          hvMode,
          hvRatioW,
          hvRatioH,
          hvCount,
          axisOverlapPercent,
          hvCountReduction,
          item.fileName
        );

        if (sourceItems.length === 1 && item.id === activeSourceId) {
          plan = applyManualStartsToPlan(
            plan,
            orientation === 'vertical' ? manualSliceStarts.vertical : manualSliceStarts.horizontal
          ) ?? plan;
        }

        if (plan.tileSize <= 0) {
          throw new Error(`切片尺寸计算错误：${item.fileName}`);
        }

        const requestedRegions = plan.regions.map((region) => ({
              x: orientation === 'vertical' ? Math.round(region.start) : 0,
              y: orientation === 'horizontal' ? Math.round(region.start) : 0,
              width: orientation === 'vertical' ? Math.round(region.size) : item.naturalWidth,
              height: orientation === 'horizontal' ? Math.round(region.size) : item.naturalHeight,
              fileName: region.fileName,
            }));
        // A browser-side WASM item keeps the original File. Use that as the
        // runtime source of truth as well as the marker, so a state/cache
        // boundary cannot accidentally send an oversized crop down the
        // single-tile path.
        const isBrowserLarge = Boolean(item.file && !item.localSourceId);
        const maxTilePixels = item.nativeSource ? NATIVE_MAX_TILE_PIXELS : WASM_MAX_TILE_PIXELS;
        const regions = isBrowserLarge
          ? splitWasmRegions(requestedRegions, orientation, maxTilePixels)
          : requestedRegions;
        const autoSubdivided = regions.length !== requestedRegions.length;
        const onProgress = (completed: number, total: number) => setLoadingStatus({
          title: orientation === 'vertical' ? '正在生成纵向切片' : '正在生成横向切片',
          detail: autoSubdivided
            ? `原图 ${sourceIndex + 1}/${sourceItems.length} · 自动细分 ${completed}/${total}`
            : `原图 ${sourceIndex + 1}/${sourceItems.length} · 切片 ${completed}/${total}`,
          completed, total,
        });
        onProgress(0, regions.length);
        let finalRegions = regions;
        let itemImages: SplitImage[];
        if (item.localSourceId) {
          itemImages = await buildLocalSplitImages(item.localSourceId, regions, onProgress, quality);
        } else if (item.nativeSource && item.file) {
          try {
            itemImages = await buildNativeSplitImages(item.file, regions, onProgress, quality);
          } catch (nativeError) {
            if (typeof window === 'undefined' || !window.crossOriginIsolated) throw nativeError;
            console.warn('Native JPEG split failed; falling back to streaming WASM.', nativeError);
            finalRegions = splitWasmRegions(requestedRegions, orientation, WASM_MAX_TILE_PIXELS);
            onProgress(0, finalRegions.length);
            itemImages = await buildWasmSplitImages(item.file, finalRegions, onProgress, quality);
          }
        } else if (isBrowserLarge && item.file) {
          itemImages = await buildWasmSplitImages(item.file, regions, onProgress, quality);
        } else {
          itemImages = await buildAxisSplitImages(item.image, canvasRef.current, orientation, plan, onProgress, quality);
        }
        if (finalRegions.length !== requestedRegions.length) {
          toast.info(`单张切片超出浏览器画布上限，已自动细分为 ${finalRegions.length} 张以保证完整清晰度`);
        }
        nextImages.push(...itemImages.map((image) => ({ ...image, id: nextId++ })));
      }

      setGeneratedImagesWithCleanup(nextImages);
    } catch (error) {
      console.error('Error processing images:', error);
      toast.error(error instanceof Error ? error.message : '处理图片时出错');
    } finally {
      setIsProcessing(false);
      setLoadingStatus(null);
    }
  }, [
    activeSourceId,
    axisOverlapPercent,
    hvCount,
    hvCountReduction,
    hvMode,
    hvRatioH,
    hvRatioW,
    manualSliceStarts.horizontal,
    manualSliceStarts.vertical,
    quality,
    setGeneratedImagesWithCleanup,
    sourceItems,
  ]);

  const handleVerticalSplit = useCallback(() => {
    void handleAxisSplit('vertical');
  }, [handleAxisSplit]);

  const handleHorizontalSplit = useCallback(() => {
    void handleAxisSplit('horizontal');
  }, [handleAxisSplit]);

  const handleGridSplit = useCallback(async () => {
    if (sourceItems.length === 0 || !canvasRef.current) return;

    setIsProcessing(true);
    setLoadingStatus({ title: '准备生成网格切片', detail: `共 ${sourceItems.length} 张原图` });
    setGeneratedMode('grid');
    setGeneratedImagesWithCleanup([]);

    try {
      const cols = Math.max(1, Math.floor(aspectW));
      const rows = Math.max(1, Math.floor(aspectH));
      const nextImages: SplitImage[] = [];
      let nextId = 0;

      for (const [sourceIndex, item] of sourceItems.entries()) {
        const regions = buildGridSplitPlan(item.naturalWidth, item.naturalHeight, cols, rows,
          gridRatioW, gridRatioH, overlapPercent, item.fileName).regions.map((region) => ({
                  x: Math.round(region.startX), y: Math.round(region.startY),
                  width: Math.round(region.width), height: Math.round(region.height),
                  fileName: region.fileName,
                }));
        const isBrowserLarge = Boolean(item.file && !item.localSourceId);
        const maxTilePixels = item.nativeSource ? NATIVE_MAX_TILE_PIXELS : WASM_MAX_TILE_PIXELS;
        const browserRegions = isBrowserLarge ? splitWasmRegions(regions, undefined, maxTilePixels) : regions;
        const autoSubdivided = browserRegions.length !== regions.length;
        const onProgress = (completed: number, total: number) => setLoadingStatus({
          title: '正在生成网格切片',
          detail: autoSubdivided
            ? `原图 ${sourceIndex + 1}/${sourceItems.length} · 自动细分 ${completed}/${total}`
            : `原图 ${sourceIndex + 1}/${sourceItems.length} · 切片 ${completed}/${total}`,
          completed, total,
        });
        onProgress(0, browserRegions.length);
        let finalRegions = browserRegions;
        let itemImages: SplitImage[];
        if (item.localSourceId) {
          itemImages = await buildLocalSplitImages(item.localSourceId, regions, onProgress, quality);
        } else if (item.nativeSource && item.file) {
          try {
            itemImages = await buildNativeSplitImages(item.file, browserRegions, onProgress, quality);
          } catch (nativeError) {
            if (typeof window === 'undefined' || !window.crossOriginIsolated) throw nativeError;
            console.warn('Native JPEG grid split failed; falling back to streaming WASM.', nativeError);
            finalRegions = splitWasmRegions(regions, undefined, WASM_MAX_TILE_PIXELS);
            onProgress(0, finalRegions.length);
            itemImages = await buildWasmSplitImages(item.file, finalRegions, onProgress, quality);
          }
        } else if (isBrowserLarge && item.file) {
          itemImages = await buildWasmSplitImages(item.file, browserRegions, onProgress, quality);
        } else {
          itemImages = await buildGridSplitImages(
            item.image,
            canvasRef.current,
            cols,
            rows,
            gridRatioW,
            gridRatioH,
            overlapPercent,
            item.fileName,
            onProgress,
            quality
          );
        }
        if (finalRegions.length !== regions.length) {
          toast.info(`单张切片超出浏览器画布上限，已自动细分为 ${finalRegions.length} 张以保证完整清晰度`);
        }
        nextImages.push(...itemImages.map((image) => ({ ...image, id: nextId++ })));
      }

      setGeneratedImagesWithCleanup(nextImages);
    } catch (error) {
      console.error('Error processing images:', error);
      toast.error(error instanceof Error ? error.message : '处理图片时出错');
    } finally {
      setIsProcessing(false);
      setLoadingStatus(null);
    }
  }, [aspectH, aspectW, gridRatioH, gridRatioW, overlapPercent, quality, setGeneratedImagesWithCleanup, sourceItems]);

  const handleExportZip = useCallback(async () => {
    if (generatedImages.length === 0) return;
    await exportSplitImagesZip(generatedImages);
  }, [generatedImages]);

  const handleBatchDownload = useCallback(async () => {
    if (generatedImages.length === 0) return;
    await exportSplitImagesIndividually(generatedImages);
  }, [generatedImages]);

  const handleSendToWatermark = useCallback(async () => {
    if (generatedImages.length === 0) return;

    await setPendingCropTransfer('watermark', buildTransferFiles(generatedImages));
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    navigate('/watermark');
  }, [generatedImages, navigate]);

  return {
    activeIsAdjusted,
    activePlan,
    activePreviewOrientation,
    activeTitle,
    aspectH,
    aspectW,
    canvasRef,
    commitManualRegionStarts,
    generatedImages,
    gridPlan,
    gridRatioH,
    gridRatioW,
    handleActiveSourceChange,
    handleBatchDownload,
    handleExportZip,
    handleFileChange,
    handleGridSplit,
    handleHorizontalSplit,
    handleSendToWatermark,
    handleVerticalSplit,
    horizontalPlan,
    hvCount,
    hvCountReduction,
    hvMode,
    hvRatioH,
    hvRatioW,
    isPreviewOpen,
    isProcessing,
    isImporting,
    loadingStatus,
    middleOverlapPercent,
    overlapPercent,
    quality,
    previewIndex,
    previewUrl,
    resetManualRegionStart,
    setAspectH,
    setAspectW,
    setGridRatioH,
    setGridRatioW,
    setHvCount,
    setHvCountReduction,
    setHvMode,
    setHvRatioH,
    setHvRatioW,
    setIsPreviewOpen,
    setMiddleOverlapPercent,
    setOverlapPercent,
    setQuality: changeQuality,
    setPreviewIndex,
    sourceImageSummaries,
    sourceFileName,
    sourceImage,
    sourceNaturalWidth,
    sourceNaturalHeight,
    sourceItemsCount: sourceItems.length,
    activeSourceId,
    verticalPlan,
  };
}
