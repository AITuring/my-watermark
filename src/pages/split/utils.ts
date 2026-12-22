import { downloadExportFiles } from "@/utils/image-export";
import type {
  GridCropRegion,
  GridSplitPlan,
  Orientation,
  OverlapRegion,
  PreviewViewportSize,
  SlicePlan,
  SliceRegion,
  SplitImage,
} from '@/pages/split/types';
import { downloadFilesIndividually } from '@/utils/download-files';

const MIN_OVERLAP_PERCENT = -90;
const MAX_OVERLAP_PERCENT = 90;

const getSourceBaseName = (sourceFileName?: string) => {
  const trimmedName = sourceFileName?.trim() ?? '';

  if (!trimmedName) {
    return '';
  }

  const extIndex = trimmedName.lastIndexOf('.');
  const baseName = extIndex > 0 ? trimmedName.slice(0, extIndex) : trimmedName;

  return baseName.trim();
};

const buildSplitFileName = (index: number, sourceFileName?: string) => {
  const sourceBaseName = getSourceBaseName(sourceFileName);
  const suffix = `split_${String(index + 1).padStart(3, '0')}.jpg`;

  return sourceBaseName ? `${sourceBaseName}-${suffix}` : suffix;
};

const calculateSlices = (
  orientation: Orientation,
  naturalWidth: number,
  naturalHeight: number,
  mode: 'ratio' | 'count',
  ratioW: number,
  ratioH: number,
  countInput: number,
  overlapPercent: number,
  countReduction = 0
) => {
  const axisSize = orientation === 'vertical' ? naturalWidth : naturalHeight;
  const fixedOtherSize = orientation === 'vertical' ? naturalHeight : naturalWidth;
  const ov = clampValue(overlapPercent, MIN_OVERLAP_PERCENT, MAX_OVERLAP_PERCENT) / 100;

  let tileSize: number;
  let numSlices: number;
  let step: number;
  let starts: number[];
  let baseNumSlices: number;
  let gapSize = 0;
  let appliedCountReduction = 0;

  if (mode === 'ratio') {
    const rW = Math.max(0.1, ratioW);
    const rH = Math.max(0.1, ratioH);

    tileSize = orientation === 'vertical'
      ? Math.floor(fixedOtherSize * (rW / rH))
      : Math.floor(fixedOtherSize * (rH / rW));

    const targetTileSize = Math.max(1, tileSize);
    baseNumSlices = Math.ceil(axisSize / targetTileSize);
    appliedCountReduction = clampValue(
      Math.floor(countReduction),
      0,
      Math.max(0, Math.min(2, baseNumSlices - 1))
    );
    const useRequestedGap = ov < 0 && appliedCountReduction === 0;

    if (targetTileSize >= axisSize || (useRequestedGap && axisSize <= 2 * targetTileSize)) {
      return {
        numSlices: 1,
        baseNumSlices: 1,
        countReduction: 0,
        tileSize: axisSize,
        step: 0,
        gapSize: 0,
        starts: [0],
      };
    }

    tileSize = targetTileSize;
    const lastStart = axisSize - tileSize;

    if (useRequestedGap) {
      const requestedGap = Math.max(1, Math.round(-ov * tileSize));
      const maxIntervals = Math.floor(lastStart / (tileSize + 1));
      // Keep both edges covered and reserve at least one pixel per gap.
      const intervals = clampValue(Math.round(lastStart / (tileSize + requestedGap)), 1, maxIntervals);
      baseNumSlices = intervals + 1;
    }

    if (appliedCountReduction > 0 || useRequestedGap) {
      numSlices = baseNumSlices - appliedCountReduction;

      if (numSlices === 1) {
        step = 0;
        starts = [0];
        gapSize = lastStart;
      } else {
        const totalGapSpace = Math.max(0, axisSize - numSlices * tileSize);
        gapSize = totalGapSpace / (numSlices - 1);
        step = tileSize + gapSize;
        starts = Array.from({ length: numSlices }, (_, index) => (
          index === numSlices - 1 ? lastStart : index * step
        ));
      }
    } else {
      const overlapSize = Math.round(tileSize * ov);
      const safeStep = Math.max(1, tileSize - overlapSize);
      starts = [0];

      while (starts[starts.length - 1] < lastStart) {
        const prevStart = starts[starts.length - 1] ?? 0;
        const nextStart = Math.min(lastStart, prevStart + safeStep);

        if (nextStart <= prevStart) {
          break;
        }

        starts.push(nextStart);
      }

      baseNumSlices = starts.length;
      numSlices = starts.length;
      step = safeStep;
    }
  } else {
    numSlices = Math.max(1, Math.floor(countInput));
    baseNumSlices = numSlices;
    if (numSlices === 1) {
      tileSize = axisSize;
      step = 0;
      starts = [0];
    } else {
      const denom = (numSlices - 1) * (1 - ov) + 1;
      tileSize = axisSize / denom;
      step = tileSize * (1 - ov);
      const safeTileSize = Math.max(1, Math.round(tileSize));
      const lastStart = Math.max(0, axisSize - safeTileSize);

      starts = Array.from({ length: numSlices }, (_, index) => (
        index === numSlices - 1
          ? lastStart
          : Math.min(lastStart, Math.max(0, Math.round(index * step)))
      ));
      tileSize = safeTileSize;
      gapSize = Math.max(0, step - safeTileSize);
    }
  }

  return {
    numSlices,
    baseNumSlices,
    countReduction: appliedCountReduction,
    tileSize: Math.round(tileSize),
    step,
    gapSize,
    starts,
  };
};

export const clampValue = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

export const buildPreviewViewportSize = (
  naturalWidth: number,
  naturalHeight: number,
  maxWidth = 1120,
  maxHeight = 1800
): PreviewViewportSize => {
  const scale = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight, 1);

  return {
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
};

export const generatePreviewImageUrl = async (
  image: HTMLImageElement,
  originalUrl: string
) => {
  const { width, height } = buildPreviewViewportSize(image.naturalWidth, image.naturalHeight);

  if (width === image.naturalWidth && height === image.naturalHeight) {
    return originalUrl;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return originalUrl;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.84)
  );
  return blob ? URL.createObjectURL(blob) : originalUrl;
};

export const revokeGeneratedImageUrls = (images: SplitImage[]) => {
  images.forEach((image) => {
    URL.revokeObjectURL(image.url);
    if (image.previewUrl) URL.revokeObjectURL(image.previewUrl);
  });
};

export const buildOverlapRegions = (regions: SliceRegion[]): OverlapRegion[] => {
  const overlaps: OverlapRegion[] = [];

  for (let i = 1; i < regions.length; i++) {
    const prev = regions[i - 1];
    const current = regions[i];
    const overlapStart = Math.max(prev.start, current.start);
    const overlapEnd = Math.min(prev.end, current.end);

    if (overlapEnd > overlapStart) {
      overlaps.push({
        id: i - 1,
        start: overlapStart,
        end: overlapEnd,
        size: overlapEnd - overlapStart,
        fromSlice: prev.id,
        toSlice: current.id,
      });
    }
  }

  return overlaps;
};

export const buildAxisSplitPlan = (
  orientation: Orientation,
  naturalWidth: number,
  naturalHeight: number,
  mode: 'ratio' | 'count',
  ratioW: number,
  ratioH: number,
  countInput: number,
  overlapPercent: number,
  countReduction = 0,
  sourceFileName?: string
): SlicePlan => {
  const { tileSize, step, starts, baseNumSlices, countReduction: appliedCountReduction, gapSize } = calculateSlices(
    orientation,
    naturalWidth,
    naturalHeight,
    mode,
    ratioW,
    ratioH,
    countInput,
    overlapPercent,
    countReduction
  );

  const axisSize = orientation === 'vertical' ? naturalWidth : naturalHeight;
  const fixedOtherSize = orientation === 'vertical' ? naturalHeight : naturalWidth;
  const safeTileSize = Math.max(1, Math.round(tileSize));
  const regions: SliceRegion[] = starts.map((startPos, i) => {
    const start = Math.max(0, Math.min(axisSize - safeTileSize, Math.round(startPos)));
    const end = Math.min(axisSize, start + safeTileSize);
    const size = Math.max(1, end - start);

    return {
      id: i,
      start,
      end,
      size,
      fileName: buildSplitFileName(i, sourceFileName),
    };
  });

  return {
    orientation,
    numSlices: regions.length,
    baseNumSlices,
    countReduction: appliedCountReduction,
    tileSize: safeTileSize,
    step,
    gapSize,
    axisSize,
    fixedOtherSize,
    regions,
    overlaps: buildOverlapRegions(regions),
  };
};

export const applyManualStartsToPlan = (
  plan: SlicePlan | null,
  manualStarts: number[] | null
): SlicePlan | null => {
  if (!plan || !manualStarts || manualStarts.length !== plan.regions.length) {
    return plan;
  }

  const regions = plan.regions.map((region, index) => {
    const start = clampValue(
      Math.round(manualStarts[index]),
      0,
      plan.axisSize - region.size
    );
    const end = Math.min(plan.axisSize, start + region.size);

    return {
      ...region,
      start,
      end,
      size: end - start,
    };
  });

  return {
    ...plan,
    regions,
    overlaps: buildOverlapRegions(regions),
  };
};

export const getSliceColor = (index: number, alpha: number) =>
  `hsla(${(index * 53 + 12) % 360}, 85%, 52%, ${alpha})`;

export const buildAxisSplitImages = async (
  sourceImage: HTMLImageElement,
  canvas: HTMLCanvasElement,
  orientation: Orientation,
  plan: SlicePlan,
  onProgress?: (completed: number, total: number) => void,
  quality = 0.95
) => {
  const newImages: SplitImage[] = [];

  for (let i = 0; i < plan.regions.length; i++) {
    const region = plan.regions[i];
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      continue;
    }

    if (orientation === 'vertical') {
      canvas.width = region.size;
      canvas.height = plan.fixedOtherSize;
      ctx.drawImage(
        sourceImage,
        region.start,
        0,
        region.size,
        plan.fixedOtherSize,
        0,
        0,
        region.size,
        plan.fixedOtherSize
      );
    } else {
      canvas.width = plan.fixedOtherSize;
      canvas.height = region.size;
      ctx.drawImage(
        sourceImage,
        0,
        region.start,
        plan.fixedOtherSize,
        region.size,
        0,
        0,
        plan.fixedOtherSize,
        region.size
      );
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );

    if (blob) {
      newImages.push({
        id: i,
        url: URL.createObjectURL(blob),
        blob,
        fileName: region.fileName,
      });
    }
    onProgress?.(i + 1, plan.regions.length);
  }

  return newImages;
};

export const buildGridCropRegion = (
  naturalWidth: number,
  naturalHeight: number,
  cols: number,
  rows: number,
  ratioW?: number | null,
  ratioH?: number | null
) => {
  if (!ratioW || !ratioH || ratioW <= 0 || ratioH <= 0) {
    return {
      startX: 0,
      startY: 0,
      width: naturalWidth,
      height: naturalHeight,
    } satisfies GridCropRegion;
  }

  const targetRatio = (cols * ratioW) / (rows * ratioH);
  const sourceRatio = naturalWidth / naturalHeight;

  if (!Number.isFinite(targetRatio) || targetRatio <= 0) {
    return {
      startX: 0,
      startY: 0,
      width: naturalWidth,
      height: naturalHeight,
    } satisfies GridCropRegion;
  }

  if (sourceRatio > targetRatio) {
    const width = Math.max(1, Math.min(naturalWidth, Math.round(naturalHeight * targetRatio)));
    return {
      startX: Math.max(0, Math.round((naturalWidth - width) / 2)),
      startY: 0,
      width,
      height: naturalHeight,
    } satisfies GridCropRegion;
  }

  const height = Math.max(1, Math.min(naturalHeight, Math.round(naturalWidth / targetRatio)));
  return {
    startX: 0,
    startY: Math.max(0, Math.round((naturalHeight - height) / 2)),
    width: naturalWidth,
    height,
  } satisfies GridCropRegion;
};

const buildGridAxisLayout = (
  axisSize: number,
  tileSize: number,
  count: number
) => {
  if (count <= 1) {
    return {
      roundedTileSize: axisSize,
      step: 0,
      overlap: 0,
      overlapPercent: 0,
      starts: [0],
    };
  }

  const safeTileSize = Math.max(1, tileSize);
  const step = (axisSize - safeTileSize) / (count - 1);
  const overlap = safeTileSize - step;
  const roundedTileSize = Math.max(1, Math.round(safeTileSize));
  const starts = Array.from({ length: count }, (_, index) => {
    if (index === count - 1) {
      return Math.max(0, axisSize - roundedTileSize);
    }
    return Math.max(0, Math.round(index * step));
  });

  return {
    roundedTileSize,
    step,
    overlap,
    overlapPercent: safeTileSize <= 0 ? 0 : overlap / safeTileSize,
    starts,
  };
};

export const buildGridSplitPlan = (
  naturalWidth: number,
  naturalHeight: number,
  cols: number,
  rows: number,
  ratioW?: number | null,
  ratioH?: number | null,
  overlapPercent = 0,
  sourceFileName?: string
): GridSplitPlan => {
  const safeCols = Math.max(1, Math.floor(cols));
  const safeRows = Math.max(1, Math.floor(rows));
  const cropRegion = buildGridCropRegion(naturalWidth, naturalHeight, safeCols, safeRows, null, null);
  const isRatioApplied = Boolean(ratioW && ratioH);
  const overlap = clampValue(overlapPercent, MIN_OVERLAP_PERCENT, MAX_OVERLAP_PERCENT) / 100;
  const colDenominator = safeCols <= 1 ? 1 : 1 + (safeCols - 1) * (1 - overlap);
  const rowDenominator = safeRows <= 1 ? 1 : 1 + (safeRows - 1) * (1 - overlap);

  let tileWidth = naturalWidth / colDenominator;
  let tileHeight = naturalHeight / rowDenominator;

  if (isRatioApplied) {
    const targetRatio = Math.max(0.1, (ratioW as number) / (ratioH as number));
    tileWidth = Math.max(tileWidth, tileHeight * targetRatio);
    tileHeight = tileWidth / targetRatio;
  }

  const xLayout = buildGridAxisLayout(naturalWidth, tileWidth, safeCols);
  const yLayout = buildGridAxisLayout(naturalHeight, tileHeight, safeRows);
  const regions: GridSplitPlan['regions'] = [];
  let index = 0;

  for (let row = 0; row < safeRows; row++) {
    const startY = yLayout.starts[row] ?? 0;
    const endY = row === safeRows - 1
      ? naturalHeight
      : Math.min(naturalHeight, startY + yLayout.roundedTileSize);
    const height = Math.max(1, endY - startY);

    for (let col = 0; col < safeCols; col++) {
      const startX = xLayout.starts[col] ?? 0;
      const endX = col === safeCols - 1
        ? naturalWidth
        : Math.min(naturalWidth, startX + xLayout.roundedTileSize);
      const width = Math.max(1, endX - startX);

      regions.push({
        id: index,
        row,
        col,
        startX,
        startY,
        width,
        height,
        fileName: buildSplitFileName(index, sourceFileName),
      });
      index += 1;
    }
  }

  return {
    cols: safeCols,
    rows: safeRows,
    ratioW: ratioW ?? null,
    ratioH: ratioH ?? null,
    overlapPercent: Math.round(overlap * 100),
    isRatioApplied,
    cropRegion,
    tileWidth: xLayout.roundedTileSize,
    tileHeight: yLayout.roundedTileSize,
    stepX: xLayout.step,
    stepY: yLayout.step,
    overlapX: xLayout.overlap,
    overlapY: yLayout.overlap,
    overlapPercentX: xLayout.overlapPercent,
    overlapPercentY: yLayout.overlapPercent,
    regions,
  };
};

export const buildGridSplitImages = async (
  sourceImage: HTMLImageElement,
  canvas: HTMLCanvasElement,
  cols: number,
  rows: number,
  ratioW?: number | null,
  ratioH?: number | null,
  overlapPercent = 0,
  sourceFileName?: string,
  onProgress?: (completed: number, total: number) => void,
  quality = 0.95
) => {
  const { naturalWidth, naturalHeight } = sourceImage;
  const plan = buildGridSplitPlan(
    naturalWidth,
    naturalHeight,
    cols,
    rows,
    ratioW,
    ratioH,
    overlapPercent,
    sourceFileName
  );
  const newImages: SplitImage[] = [];

  for (const [index, region] of plan.regions.entries()) {
      canvas.width = region.width;
      canvas.height = region.height;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        continue;
      }

      ctx.drawImage(
        sourceImage,
        region.startX,
        region.startY,
        region.width,
        region.height,
        0,
        0,
        region.width,
        region.height
      );
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality)
      );

      if (blob) {
        newImages.push({
          id: region.id,
          url: URL.createObjectURL(blob),
          blob,
          fileName: region.fileName,
        });
      }
      onProgress?.(index + 1, plan.regions.length);
  }

  return newImages;
};

export const exportSplitImagesZip = (images: SplitImage[]) => downloadExportFiles(
  images.map(image => ({ data: image.blob, name: image.fileName })),
  { mode: 'zip', archiveName: 'split_images.zip', folder: 'split_images' },
);

export const exportSplitImagesIndividually = async (images: SplitImage[]) => {
  await downloadFilesIndividually(
    images.map((image) => ({ data: image.blob, name: image.fileName }))
  );
};

export const buildTransferFiles = (images: SplitImage[]) =>
  images.map((image, index) => {
    const baseName = image.fileName.replace(/\.[^.]+$/, '');
    const fileExtension = image.fileName.split('.').pop() || 'jpg';

    return new File([image.blob], `${baseName}.${fileExtension}`, {
      type: image.blob.type || 'image/jpeg',
      lastModified: Date.now() + index,
    });
  });
