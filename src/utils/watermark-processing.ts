import { createTextWatermark } from "@/utils/text-watermark";
import { createBlurredWatermarkBackground, createWatermarkBlurPatch } from "@/utils/watermark-blur";
import { ImageRotation, ImageType, MixedWatermarkConfig, WatermarkPosition } from "@/types";
import { getRotatedDimensions, normalizeImageRotation } from "@/utils/image-rotation";
import {
    createPreviewUrl,
    disposeImageSource,
    loadImageSource,
    type LoadedImage,
} from "@/utils/image-loading";
import {
    getAdaptiveWatermarkRenderMetrics,
    fitWatermarkPosition,
    getImageOpaqueBounds,
} from "@/utils/watermark-editor";
import {
    compositeLargeImage,
    getJpegDimensions,
    getLargeImageAsset,
    isLargeImageDimensions,
} from '@/utils/large-image';
import { createLargeJpegBrowserPreview } from '@/utils/large-jpeg-browser';
import type { JpegWasmOverlayLayer } from '@/utils/jpeg-wasm';
import { TRANSPARENT_WATERMARK_CONTRAST_OPACITY, TRANSPARENT_WATERMARK_OPACITY, TRANSPARENT_WATERMARK_SCALE } from '@/utils/transparent-watermark';

class CanvasPool {
    private static instance: CanvasPool;
    private pool: HTMLCanvasElement[] = [];
    private readonly maxPoolSize = 4;

    static getInstance(): CanvasPool {
        if (!CanvasPool.instance) {
            CanvasPool.instance = new CanvasPool();
        }
        return CanvasPool.instance;
    }

    getCanvas(): HTMLCanvasElement {
        if (this.pool.length > 0) {
            return this.pool.pop()!;
        }
        return document.createElement("canvas");
    }

    releaseCanvas(canvas: HTMLCanvasElement): void {
        const ctx = canvas.getContext("2d");
        if (ctx) {
            ctx.globalCompositeOperation = "source-over";
            ctx.globalAlpha = 1;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
        // Release the full-resolution GPU/RGBA backing store immediately.
        canvas.width = 0;
        canvas.height = 0;
        if (this.pool.length < this.maxPoolSize) {
            this.pool.push(canvas);
        }
    }
}

class MemoryManager {
    private static instance: MemoryManager;
    private readonly canvasPool = CanvasPool.getInstance();
    private readonly urlCache = new Set<string>();

    static getInstance(): MemoryManager {
        if (!MemoryManager.instance) {
            MemoryManager.instance = new MemoryManager();
        }
        return MemoryManager.instance;
    }

    getCanvas(): HTMLCanvasElement {
        return this.canvasPool.getCanvas();
    }

    releaseCanvas(canvas: HTMLCanvasElement): void {
        this.canvasPool.releaseCanvas(canvas);
    }

    createObjectURL(blob: Blob): string {
        const url = URL.createObjectURL(blob);
        this.urlCache.add(url);
        return url;
    }
}

type RenderableImageSource = LoadedImage | HTMLImageElement;

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
    });
}

function getRenderableImageDimensions(source: RenderableImageSource) {
    if ("naturalWidth" in source) {
        return {
            width: source.naturalWidth,
            height: source.naturalHeight,
        };
    }

    return {
        width: source.width,
        height: source.height,
    };
}

async function loadRenderableImageSource(src: string | File): Promise<{
    image: RenderableImageSource;
    dispose: () => void;
}> {
    if (typeof src === "string") {
        return { image: await loadImage(src), dispose: () => {} };
    }

    const image = await loadImageSource(src);
    return {
        image,
        dispose: () => disposeImageSource(image),
    };
}

function uuid(): string {
    let idStr = Date.now().toString(36);
    idStr += Math.random().toString(36).slice(2);
    return idStr;
}

interface LoadImageDataResult {
    images: ImageType[];
    failedFiles: string[];
}

const HIGH_QUALITY_FLOOR = 0.88;
const MAX_AUTO_QUALITY_DROP = 0.04;
const EXPORT_QUALITY_STEP = 0.02;
const SOFT_MAX_SIZE_RATIO = 1.2;

function clampExportQuality(quality: number): number {
    return Math.max(0.01, Math.min(1, quality));
}

function getExportMimeType(file: File): "image/jpeg" | "image/webp" {
    return file.type === "image/webp" ? "image/webp" : "image/jpeg";
}

function canvasToBlob(
    canvas: HTMLCanvasElement,
    type: "image/jpeg" | "image/webp",
    quality: number
): Promise<Blob> {
    return new Promise((resolve, reject) => {
        canvas.toBlob(
            (blob) => {
                if (!blob) {
                    reject(new Error("图片导出失败"));
                    return;
                }
                resolve(blob);
            },
            type,
            quality
        );
    });
}

async function applyCopyrightToJpeg(blob: Blob, copyright: string): Promise<Blob> {
    const value = copyright.trim();
    if (!value || blob.type !== 'image/jpeg' || blob.size < 2) return blob;
    const header = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
    if (header.length < 2 || header[0] !== 0xff || header[1] !== 0xd8) return blob;
    const text = new TextEncoder().encode(value);
    const count = text.length + 1;
    const tiffLength = 26 + count;
    const exifPayload = new Uint8Array(6 + tiffLength);
    exifPayload.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 0);
    const view = new DataView(exifPayload.buffer);
    const tiff = 6;
    exifPayload.set([0x49, 0x49], tiff);
    view.setUint16(tiff + 2, 42, true);
    view.setUint32(tiff + 4, 8, true);
    view.setUint16(tiff + 8, 1, true);
    view.setUint16(tiff + 10, 0x8298, true);
    view.setUint16(tiff + 12, 2, true);
    view.setUint32(tiff + 14, count, true);
    view.setUint32(tiff + 18, 26, true);
    view.setUint32(tiff + 22, 0, true);
    exifPayload.set(text, tiff + 26);
    const segmentLength = exifPayload.length + 2;
    if (segmentLength > 0xffff) return blob;
    const app1 = new Uint8Array(4 + exifPayload.length);
    app1.set([0xff, 0xe1, segmentLength >> 8, segmentLength & 0xff], 0);
    app1.set(exifPayload, 4);
    // Slice the Blob directly to stay zero-copy on multi-hundred-MB / 1GB+ JPEGs.
    return new Blob([header, app1, blob.slice(2)], {type: 'image/jpeg'});
}

async function exportCanvasWithSizeBudget(
    canvas: HTMLCanvasElement,
    file: File,
    quality: number,
    copyright = ''
): Promise<{ blob: Blob; mimeType: string }> {
    const exportType = getExportMimeType(file);
    const requestedQuality = clampExportQuality(quality);
    const minAutoQuality =
        requestedQuality >= HIGH_QUALITY_FLOOR
            ? Math.max(
                  HIGH_QUALITY_FLOOR,
                  Number(
                      (requestedQuality - MAX_AUTO_QUALITY_DROP).toFixed(2)
                  )
              )
            : requestedQuality;
    const softSizeLimit = Math.max(
        file.size,
        Math.round(file.size * SOFT_MAX_SIZE_RATIO)
    );

    let currentQuality = requestedQuality;
    let blob = await canvasToBlob(canvas, exportType, currentQuality);
    blob = await applyCopyrightToJpeg(blob, copyright);
    let bestBlob = blob;

    if (blob.size <= softSizeLimit) {
        return { blob, mimeType: blob.type || exportType };
    }

    while (
        blob.size > softSizeLimit &&
        currentQuality > minAutoQuality + Number.EPSILON
    ) {
        currentQuality = Math.max(
            minAutoQuality,
            Number((currentQuality - EXPORT_QUALITY_STEP).toFixed(2))
        );
        blob = await canvasToBlob(canvas, exportType, currentQuality);
        blob = await applyCopyrightToJpeg(blob, copyright);
        if (blob.size < bestBlob.size) {
            bestBlob = blob;
        }
        if (blob.size <= softSizeLimit) {
            return { blob, mimeType: blob.type || exportType };
        }
    }

    return { blob: bestBlob, mimeType: bestBlob.type || exportType };
}

export async function loadImageData(
    files: File[]
): Promise<LoadImageDataResult> {
    const results = await Promise.allSettled(
        files.map(async (file): Promise<ImageType> => {
            let source: LoadedImage | null = null;
            let previewUrl: string | null = null;
            try {
                const largeAsset = await getLargeImageAsset(file);
                if (largeAsset) {
                    return { id: uuid(), width: largeAsset.width, height: largeAsset.height,
                        file, previewUrl: largeAsset.previewUrl };
                }
                const browserLarge = await createLargeJpegBrowserPreview(file);
                if (browserLarge) {
                    previewUrl = browserLarge.previewUrl;
                    return {
                        id: uuid(),
                        width: browserLarge.width,
                        height: browserLarge.height,
                        file,
                        previewUrl: browserLarge.previewUrl,
                    };
                }
                previewUrl = await createPreviewUrl(file);
                // Reuse the editor's blob URL and EXIF-aware dimensions. A separate
                // full-resolution ImageBitmap just for sizing can cost hundreds of MB.
                if (file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name)) {
                    const preview = await loadImage(previewUrl);
                    return {id: uuid(), width: preview.naturalWidth, height: preview.naturalHeight, file, previewUrl};
                }
                source = await loadImageSource(file);
                return {
                    id: uuid(),
                    width: source.width,
                    height: source.height,
                    file,
                    previewUrl,
                };
            } catch (error) {
                if (previewUrl) {
                    URL.revokeObjectURL(previewUrl);
                }
                throw error;
            } finally {
                if (source) {
                    disposeImageSource(source);
                }
            }
        })
    );

    const loadedImages: ImageType[] = [];
    const failedFiles: string[] = [];

    results.forEach((result, index) => {
        if (result.status === "fulfilled") {
            loadedImages.push(result.value);
            return;
        }

        const fileName = files[index]?.name || `第 ${index + 1} 个文件`;
        const reason =
            result.reason instanceof Error ? result.reason.message : "图片加载失败";
        console.error(`读取图片失败: ${fileName}`, result.reason);
        failedFiles.push(`${fileName}（${reason}）`);
    });

    if (loadedImages.length === 0) {
        throw new Error(`读取图片失败：${failedFiles.join("、")}`);
    }

    return { images: loadedImages, failedFiles };
}

export async function createMixedWatermark(
    config: MixedWatermarkConfig
): Promise<string> {
    return createTextWatermark(config);
}

export interface TransparentWatermarkOptions {
    image: HTMLImageElement;
    opacity?: number;
    scale?: number;
    position?: {x: number; y: number};
}

function calculateWatermarkPosition(
    watermarkImage: HTMLImageElement,
    imageWidth: number,
    imageHeight: number,
    position: WatermarkPosition
) {
    position = fitWatermarkPosition(imageWidth,imageHeight,watermarkImage,position);
    const contentBounds = getImageOpaqueBounds(watermarkImage);
    const renderMetrics = getAdaptiveWatermarkRenderMetrics(
        imageWidth,
        imageHeight,
        watermarkImage,
        position.scaleX || 1
    );
    const watermarkWidth = renderMetrics.width;
    const watermarkHeight = renderMetrics.height;

    const relX = Math.max(0, Math.min(1, position.x ?? 0.5));
    const relY = Math.max(0, Math.min(1, position.y ?? 0.5));
    let pxX = relX * imageWidth;
    let pxY = relY * imageHeight;

    pxX = Math.max(0, Math.min(imageWidth - watermarkWidth, pxX));
    pxY = Math.max(0, Math.min(imageHeight - watermarkHeight, pxY));

    return {
        x: pxX,
        y: pxY,
        width: watermarkWidth,
        height: watermarkHeight,
        crop: {
            x: contentBounds.x,
            y: contentBounds.y,
            width: contentBounds.width,
            height: contentBounds.height,
        },
    };
}

function getTransparentWatermarkPlacement(
    imageWidth: number,
    imageHeight: number,
    options: TransparentWatermarkOptions
) {
    const crop = getImageOpaqueBounds(options.image);
    const metrics = getAdaptiveWatermarkRenderMetrics(
        imageWidth,
        imageHeight,
        options.image,
        options.scale ?? TRANSPARENT_WATERMARK_SCALE
    );
    const maxX = Math.max(0, imageWidth - metrics.width);
    const maxY = Math.max(0, imageHeight - metrics.height);
    return {
        x: Math.max(0, Math.round(Math.max(0, Math.min(1, options.position?.x ?? 0.5)) * maxX)),
        y: Math.max(0, Math.round(Math.max(0, Math.min(1, options.position?.y ?? 0.5)) * maxY)),
        width: metrics.width,
        height: metrics.height,
        crop,
        opacity: Math.max(0, Math.min(1, options.opacity ?? TRANSPARENT_WATERMARK_OPACITY)),
    };
}

function createWatermarkContrastMask(
    image: HTMLImageElement,
    crop: {x: number; y: number; width: number; height: number},
    width: number,
    height: number
) {
    const mask = document.createElement('canvas');
    mask.width = Math.max(1, Math.ceil(width));
    mask.height = Math.max(1, Math.ceil(height));
    const ctx = mask.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, mask.width, mask.height);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, mask.width, mask.height);
    return mask;
}

function drawWatermarkContrastMask(
    ctx: CanvasRenderingContext2D,
    mask: HTMLCanvasElement | null,
    x: number,
    y: number,
    width: number,
    height: number,
    opacity: number
) {
    if (!mask || opacity <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'difference';
    ctx.globalAlpha = Math.min(TRANSPARENT_WATERMARK_CONTRAST_OPACITY, Math.max(0, opacity * 0.65));
    ctx.drawImage(mask, x, y, width, height);
    ctx.restore();
}

async function renderPrimaryWatermarkOverlay(
    imageWidth: number,
    imageHeight: number,
    watermarkImage: HTMLImageElement,
    position: WatermarkPosition,
    watermarkOpacity: number
): Promise<{ blob: Blob; x: number; y: number }> {
    const placement = calculateWatermarkPosition(
        watermarkImage,
        imageWidth,
        imageHeight,
        position
    );
    const radians = (position.rotation * Math.PI) / 180;
    const overlayWidth = Math.max(
        1,
        Math.ceil(
            Math.abs(placement.width * Math.cos(radians)) +
                Math.abs(placement.height * Math.sin(radians))
        )
    );
    const overlayHeight = Math.max(
        1,
        Math.ceil(
            Math.abs(placement.width * Math.sin(radians)) +
                Math.abs(placement.height * Math.cos(radians))
        )
    );
    const primaryLeft = Math.max(
        0,
        Math.min(
            imageWidth - overlayWidth,
            Math.round(placement.x + (placement.width - overlayWidth) / 2)
        )
    );
    const primaryTop = Math.max(
        0,
        Math.min(
            imageHeight - overlayHeight,
            Math.round(placement.y + (placement.height - overlayHeight) / 2)
        )
    );
    const canvas = document.createElement("canvas");
    canvas.width = overlayWidth;
    canvas.height = overlayHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法绘制大图水印");
    ctx.globalAlpha = watermarkOpacity;
    ctx.translate(overlayWidth / 2, overlayHeight / 2);
    ctx.rotate(radians);
    ctx.drawImage(
        watermarkImage,
        placement.crop.x,
        placement.crop.y,
        placement.crop.width,
        placement.crop.height,
        -placement.width / 2,
        -placement.height / 2,
        placement.width,
        placement.height
    );
    try {
        const blob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(
                (value) => (value ? resolve(value) : reject(new Error("大图水印图层生成失败"))),
                "image/png"
            )
        );
        return { blob, x: primaryLeft, y: primaryTop };
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
}

async function renderProtectionWatermarkOverlay(
    imageWidth: number,
    imageHeight: number,
    transparentWatermark: TransparentWatermarkOptions
): Promise<{ blob: Blob; x: number; y: number }> {
    const protectionPlacement = getTransparentWatermarkPlacement(
        imageWidth,
        imageHeight,
        transparentWatermark
    );
    const width = Math.max(1, Math.ceil(protectionPlacement.width));
    const height = Math.max(1, Math.ceil(protectionPlacement.height));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法绘制大图防盗水印");
    const contrastMask = createWatermarkContrastMask(
        transparentWatermark.image,
        protectionPlacement.crop,
        protectionPlacement.width,
        protectionPlacement.height
    );
    drawWatermarkContrastMask(
        ctx,
        contrastMask,
        0,
        0,
        protectionPlacement.width,
        protectionPlacement.height,
        protectionPlacement.opacity
    );
    if (contrastMask) {
        contrastMask.width = 0;
        contrastMask.height = 0;
    }
    ctx.globalAlpha = protectionPlacement.opacity;
    ctx.drawImage(
        transparentWatermark.image,
        protectionPlacement.crop.x,
        protectionPlacement.crop.y,
        protectionPlacement.crop.width,
        protectionPlacement.crop.height,
        0,
        0,
        protectionPlacement.width,
        protectionPlacement.height
    );
    try {
        const blob = await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob(
                (value) => (value ? resolve(value) : reject(new Error("大图防盗水印图层生成失败"))),
                "image/png"
            )
        );
        return { blob, x: protectionPlacement.x, y: protectionPlacement.y };
    } finally {
        canvas.width = 0;
        canvas.height = 0;
    }
}

export async function processImage(
    file: File,
    watermarkImage: HTMLImageElement,
    position: WatermarkPosition,
    watermarkBlur: boolean,
    quality: number,
    watermarkOpacity = 1,
    transparentWatermark?: TransparentWatermarkOptions,
    copyrightStatement = '',
    onProgress?: (progress: number) => void,
    imageRotation: ImageRotation = 0
): Promise<{ blob: Blob; name: string; mimeType: string }> {
    const normalizedRotation = normalizeImageRotation(imageRotation);
    const largeAsset = await getLargeImageAsset(file);
    if (largeAsset) {
        onProgress?.(20);
        const { width: targetWidth, height: targetHeight } = getRotatedDimensions(
            largeAsset.width, largeAsset.height, normalizedRotation
        );
        const placement = calculateWatermarkPosition(
            watermarkImage, targetWidth, targetHeight, position
        );
        const radians = (position.rotation * Math.PI) / 180;
        const overlayWidth = Math.max(1, Math.ceil(Math.abs(placement.width * Math.cos(radians)) +
            Math.abs(placement.height * Math.sin(radians))));
        const overlayHeight = Math.max(1, Math.ceil(Math.abs(placement.width * Math.sin(radians)) +
            Math.abs(placement.height * Math.cos(radians))));
        const protectionPlacement = transparentWatermark
            ? getTransparentWatermarkPlacement(targetWidth, targetHeight, transparentWatermark)
            : null;
        const protectionLeft = protectionPlacement ? protectionPlacement.x : null;
        const protectionTop = protectionPlacement ? protectionPlacement.y : null;
        const primaryLeft = Math.max(0, Math.min(targetWidth - overlayWidth,
            Math.round(placement.x + (placement.width - overlayWidth) / 2)));
        const primaryTop = Math.max(0, Math.min(targetHeight - overlayHeight,
            Math.round(placement.y + (placement.height - overlayHeight) / 2)));
        const overlayLeft = protectionLeft !== null ? Math.min(primaryLeft, protectionLeft) : primaryLeft;
        const overlayTop = protectionTop !== null ? Math.min(primaryTop, protectionTop) : primaryTop;
        const overlayRight = protectionLeft !== null && protectionPlacement
            ? Math.max(primaryLeft + overlayWidth, protectionLeft + protectionPlacement.width)
            : primaryLeft + overlayWidth;
        const overlayBottom = protectionTop !== null && protectionPlacement
            ? Math.max(primaryTop + overlayHeight, protectionTop + protectionPlacement.height)
            : primaryTop + overlayHeight;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, overlayRight - overlayLeft);
        canvas.height = Math.max(1, overlayBottom - overlayTop);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('无法绘制大图水印');
        ctx.globalAlpha = watermarkOpacity;
        ctx.translate(primaryLeft - overlayLeft + overlayWidth / 2, primaryTop - overlayTop + overlayHeight / 2);
        ctx.rotate(radians);
        ctx.drawImage(watermarkImage,
            placement.crop.x,
            placement.crop.y,
            placement.crop.width,
            placement.crop.height,
            -placement.width / 2, -placement.height / 2, placement.width, placement.height);
        if (protectionPlacement && transparentWatermark) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            const contrastMask = createWatermarkContrastMask(
                transparentWatermark.image,
                protectionPlacement.crop,
                protectionPlacement.width,
                protectionPlacement.height
            );
            drawWatermarkContrastMask(ctx, contrastMask, protectionPlacement.x - overlayLeft, protectionPlacement.y - overlayTop,
                protectionPlacement.width, protectionPlacement.height, protectionPlacement.opacity);
            if (contrastMask) {
                contrastMask.width = 0;
                contrastMask.height = 0;
            }
            ctx.globalAlpha = protectionPlacement.opacity;
            ctx.drawImage(transparentWatermark.image,
                protectionPlacement.crop.x,
                protectionPlacement.crop.y,
                protectionPlacement.crop.width,
                protectionPlacement.crop.height,
                protectionPlacement.x - overlayLeft,
                protectionPlacement.y - overlayTop,
                protectionPlacement.width,
                protectionPlacement.height);
        }
        let overlay: Blob;
        try {
            overlay = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
                (blob) => blob ? resolve(blob) : reject(new Error('大图水印图层生成失败')), 'image/png'
            ));
        } finally {
            canvas.width = 0;
            canvas.height = 0;
        }
        onProgress?.(55);
        const composited = await compositeLargeImage(file, overlay, {
            x: overlayLeft, y: overlayTop, quality: Math.round(Math.max(0.01, Math.min(1, quality)) * 100),
            blur: watermarkBlur, rotate: normalizedRotation,
        });
        if (!composited) throw new Error('大图水印服务不可用');
        const blob = await applyCopyrightToJpeg(composited, copyrightStatement);
        onProgress?.(100);
        return { blob, name: file.name, mimeType: 'image/jpeg' };
    }
    const jpegSize = await getJpegDimensions(file);
    if (jpegSize && isLargeImageDimensions(jpegSize.width, jpegSize.height)) {
        if (typeof window !== 'undefined' && !window.crossOriginIsolated) {
            throw new Error('当前页面未启用跨源隔离，请刷新页面后重试导出超大图片。');
        }
        onProgress?.(20);
        const { width: targetWidth, height: targetHeight } = getRotatedDimensions(
            jpegSize.width, jpegSize.height, normalizedRotation
        );
        const layers: JpegWasmOverlayLayer[] = [];
        const primaryOverlay = await renderPrimaryWatermarkOverlay(
            targetWidth,
            targetHeight,
            watermarkImage,
            position,
            watermarkOpacity
        );
        layers.push({
            buffer: await primaryOverlay.blob.arrayBuffer(),
            x: primaryOverlay.x,
            y: primaryOverlay.y,
            blur: watermarkBlur,
        });
        if (transparentWatermark) {
            const protectionOverlay = await renderProtectionWatermarkOverlay(
                targetWidth,
                targetHeight,
                transparentWatermark
            );
            layers.push({
                buffer: await protectionOverlay.blob.arrayBuffer(),
                x: protectionOverlay.x,
                y: protectionOverlay.y,
            });
        }
        onProgress?.(50);
        const { compositeJpegWithWasm } = await import('@/utils/jpeg-wasm');
        const result = await compositeJpegWithWasm(file, layers, {
            quality: Math.round(clampExportQuality(quality) * 100),
            rotate: normalizedRotation,
        });
        const blob = await applyCopyrightToJpeg(result.blob, copyrightStatement);
        onProgress?.(100);
        return { blob, name: file.name, mimeType: 'image/jpeg' };
    }
    const memoryManager = MemoryManager.getInstance();

    return new Promise((resolve, reject) => {
        void (async () => {
            if (!file || !watermarkImage) {
                reject(new Error("缺少必要的文件或水印图片"));
                return;
            }

            onProgress?.(10);
            const { image, dispose } = await loadRenderableImageSource(file);
            onProgress?.(30);

            let canvas: HTMLCanvasElement | null = null;
            let tempCanvas: HTMLCanvasElement | null = null;
            let exportStarted = false;

            try {
                const { width: rawWidth, height: rawHeight } =
                    getRenderableImageDimensions(image);
                const { width: imageWidth, height: imageHeight } = getRotatedDimensions(
                    rawWidth,
                    rawHeight,
                    normalizedRotation
                );

                canvas = memoryManager.getCanvas();
                const ctx = canvas.getContext("2d");
                if (!ctx) {
                    throw new Error("无法创建Canvas上下文");
                }

                canvas.width = imageWidth;
                canvas.height = imageHeight;
                if (getExportMimeType(file) === "image/jpeg") {
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, imageWidth, imageHeight);
                }
                if (normalizedRotation !== 0) {
                    ctx.save();
                    ctx.translate(imageWidth / 2, imageHeight / 2);
                    ctx.rotate((normalizedRotation * Math.PI) / 180);
                    ctx.drawImage(image as CanvasImageSource, -rawWidth / 2, -rawHeight / 2, rawWidth, rawHeight);
                    ctx.restore();
                } else {
                    ctx.drawImage(image as CanvasImageSource, 0, 0, imageWidth, imageHeight);
                }

                const watermarkPosition = calculateWatermarkPosition(
                    watermarkImage,
                    imageWidth,
                    imageHeight,
                    position
                );

                const { x: watermarkX, y: watermarkY, width: watermarkWidth, height: watermarkHeight, crop: watermarkCrop } =
                    watermarkPosition;

                if (watermarkBlur) {
                    const blurSource: CanvasImageSource = normalizedRotation !== 0 ? canvas : (image as CanvasImageSource);
                    tempCanvas = createBlurredWatermarkBackground(blurSource, imageWidth, imageHeight);
                    const patch = createWatermarkBlurPatch(tempCanvas, {
                        x: watermarkX, y: watermarkY, width: watermarkWidth, height: watermarkHeight,
                    });
                    ctx.drawImage(patch.canvas, patch.x, patch.y, patch.width, patch.height);
                    patch.canvas.width = 0;
                    patch.canvas.height = 0;
                }

                ctx.globalCompositeOperation = "source-over";
                ctx.save();
                ctx.globalAlpha = watermarkOpacity;
                ctx.translate(
                    watermarkX + watermarkWidth / 2,
                    watermarkY + watermarkHeight / 2
                );
                ctx.rotate((position.rotation * Math.PI) / 180);

                ctx.drawImage(
                    watermarkImage,
                    watermarkCrop.x, watermarkCrop.y, watermarkCrop.width, watermarkCrop.height,
                    -watermarkWidth / 2, -watermarkHeight / 2, watermarkWidth, watermarkHeight
                );

                ctx.restore();
                if (transparentWatermark) {
                    const protectionPlacement = getTransparentWatermarkPlacement(imageWidth, imageHeight, transparentWatermark);
                    const contrastMask = createWatermarkContrastMask(
                        transparentWatermark.image,
                        protectionPlacement.crop,
                        protectionPlacement.width,
                        protectionPlacement.height
                    );
                    drawWatermarkContrastMask(ctx, contrastMask, protectionPlacement.x, protectionPlacement.y,
                        protectionPlacement.width, protectionPlacement.height, protectionPlacement.opacity);
                    if (contrastMask) {
                        contrastMask.width = 0;
                        contrastMask.height = 0;
                    }
                    ctx.save();
                    ctx.globalAlpha = protectionPlacement.opacity;
                    ctx.drawImage(
                        transparentWatermark.image,
                        protectionPlacement.crop.x,
                        protectionPlacement.crop.y,
                        protectionPlacement.crop.width,
                        protectionPlacement.crop.height,
                        protectionPlacement.x,
                        protectionPlacement.y,
                        protectionPlacement.width,
                        protectionPlacement.height
                    );
                    ctx.restore();
                }
                exportStarted = true;
                void exportCanvasWithSizeBudget(canvas, file, quality, copyrightStatement)
                    .then(({ blob, mimeType }) => {
                        try {
                            onProgress?.(100);
                            resolve({ blob, name: file.name, mimeType });
                        } finally {
                            if (canvas) {
                                memoryManager.releaseCanvas(canvas);
                            }
                        }
                    })
                    .catch((error) => {
                        if (canvas) {
                            memoryManager.releaseCanvas(canvas);
                        }
                        reject(error);
                    });
            } catch (error) {
                if (canvas && !exportStarted) {
                    memoryManager.releaseCanvas(canvas);
                }
                reject(error);
            } finally {
                dispose();
                if (tempCanvas) {
                    memoryManager.releaseCanvas(tempCanvas);
                }
            }
        })().catch(reject);
    });
}
