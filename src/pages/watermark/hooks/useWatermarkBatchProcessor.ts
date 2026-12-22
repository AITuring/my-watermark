import { watermarkOutputName } from "../export-names";
import {downloadWatermarkOutputs, type WatermarkDownloadMode} from '../export-downloads';
import { useCallback, useState } from "react";
import pLimit from "p-limit";
import confetti from "canvas-confetti";
import { ImgWithPosition, WatermarkPosition } from "@/types";
import { useSmoothProgress } from "@/pages/watermark/hooks/useSmoothProgress";
import { importWithRecovery } from "@/utils/import-recovery";
import {
    DEFAULT_TRANSPARENT_WATERMARK_POSITION,
    TRANSPARENT_WATERMARK_ENABLED,
    TRANSPARENT_WATERMARK_OPACITY,
    TRANSPARENT_WATERMARK_SCALE,
} from "@/utils/transparent-watermark";

interface UseWatermarkBatchProcessorOptions {
    resolveWatermark?: (image: ImgWithPosition) => Promise<{url: string; position: WatermarkPosition}>;
    watermarkUrl: string;
    watermarkColorUrls: Record<string, string>;
    watermarkOpacity: number;
    watermarkBlur: boolean;
    /** Batch defaults plus per-image overrides for the independent transparent watermark. */
    transparentWatermark?: {
        defaultEnabled?: boolean;
        defaultOpacity?: number;
        defaultScale?: number;
        defaultPosition?: {x: number; y: number};
        enabledById: Record<string, boolean>;
        url: string;
        urlsById?: Record<string, string>;
        opacities: Record<string, number>;
        scales: Record<string, number>;
        positions: Record<string, {x: number; y: number}>;
    };
    copyrightStatement: string;
    quality: number;
    downloadMode?: WatermarkDownloadMode;
    oversizeThresholdBytes?: number;
    onOversizedFiles?: (files: File[]) => void | Promise<void>;
    confirmOversizedFiles?: (payload: {
        files: File[];
        thresholdBytes: number;
        largestFileSizeBytes: number;
    }) => Promise<"download" | "compress" | "cancel">;
}

const DEFAULT_OVERSIZE_THRESHOLD_BYTES = 30 * 1024 * 1024;

export function useWatermarkBatchProcessor({
    resolveWatermark,
    watermarkUrl,
    watermarkColorUrls,
    watermarkOpacity,
    watermarkBlur,
    transparentWatermark,
    copyrightStatement,
    quality,
    downloadMode = 'zip',
    oversizeThresholdBytes = DEFAULT_OVERSIZE_THRESHOLD_BYTES,
    onOversizedFiles,
    confirmOversizedFiles,
}: UseWatermarkBatchProcessorOptions) {
    const [loading, setLoading] = useState(false);
    const [downloadFinalizing, setDownloadFinalizing] = useState(false);
    const { smoothProgress, updateProgressSmoothly, resetProgress } =
        useSmoothProgress();

    const downloadImagesWithWatermarkBatch = useCallback(
        async (
            imgPositionList: ImgWithPosition[],
            batchSize = 5,
            globalConcurrency = 10,
            requestedDownloadMode?: WatermarkDownloadMode
        ) => {
            const limit = pLimit(globalConcurrency);
            const downloadLink = document.createElement("a");
            const generatedDownloadUrls: string[] = [];
            const watermarkImageCache = new Map<
                string,
                Promise<HTMLImageElement>
            >();
            const oversizedFiles: File[] = [];
            const outputFiles: File[] = [];
            let processedCount = 0;
            let downloadedCount = 0;

            setLoading(true);
            downloadLink.style.display = "none";
            document.body.appendChild(downloadLink);
            resetProgress();

            console.log("开始批量处理，参数：", {
                watermarkOpacity,
                watermarkBlur,
                quality,
                watermarkUrl,
                imgPostionListLength: imgPositionList.length,
            });

            const getWatermarkImage = (
                src: string
            ): Promise<HTMLImageElement> => {
                const cached = watermarkImageCache.get(src);
                if (cached) {
                    return cached;
                }

                const promise = new Promise<HTMLImageElement>(
                    (resolve, reject) => {
                        const image = new Image();
                        image.onload = () => resolve(image);
                        image.onerror = (error) => {
                            watermarkImageCache.delete(src);
                            reject(error);
                        };
                        image.src = src;
                    }
                );

                watermarkImageCache.set(src, promise);
                return promise;
            };

            const triggerDownload = (file: File) => {
                const url = URL.createObjectURL(file);
                downloadLink.href = url;
                downloadLink.download = file.name;
                downloadLink.click();
                generatedDownloadUrls.push(url);
                downloadedCount += 1;
            };

            let completed = false;

            try {
                const { processImage } = await importWithRecovery(
                    () => import("@/utils/watermark-processing"),
                    "utils:watermark-processing"
                );
                for (let i = 0; i < imgPositionList.length; i += batchSize) {
                    const batch = imgPositionList.slice(i, i + batchSize);

                    const tasks = batch.map((img) =>
                        limit(async () => {
                            console.log(`开始处理图片 ${img.id}`, {
                                watermarkColorUrl: watermarkColorUrls[img.id],
                                position: img.position,
                                watermarkOpacity,
                                watermarkBlur,
                                quality,
                            });

                            const { file } = img;
                            const resolved = await resolveWatermark?.(img);
                            const position = resolved?.position || img.position;
                            const watermarkSrc = resolved?.url || watermarkColorUrls[img.id] || watermarkUrl;
                            if (!watermarkSrc || (resolved && !resolved.url)) throw new Error(`${file.name} 缺少水印文字`);

                            let watermarkImg: HTMLImageElement;
                            try {
                                watermarkImg = await getWatermarkImage(
                                    watermarkSrc
                                );
                                console.log(`水印图像加载成功: ${img.id}`, {
                                    width: watermarkImg.width,
                                    height: watermarkImg.height,
                                    src: watermarkImg.src,
                                });
                            } catch (error) {
                                console.error(
                                    `图片 ${img.id} 的水印加载失败:`,
                                    error
                                );
                                throw new Error(`图片 ${img.id} 的水印加载失败`);
                            }

                            const protection = transparentWatermark;
                            const transparentEnabled = protection
                                ? (protection.enabledById[img.id] ?? protection.defaultEnabled ?? TRANSPARENT_WATERMARK_ENABLED)
                                : false;
                            const transparentUrl = protection
                                ? (protection.urlsById?.[img.id] ?? protection.url)
                                : '';
                            const transparentImg = transparentEnabled && transparentUrl
                                ? await getWatermarkImage(transparentUrl)
                                : undefined;

                            console.log("调用 processImage，参数：", {
                                fileName: file.name,
                                position,
                                watermarkBlur,
                                quality,
                                watermarkOpacity,
                            });

                            const { blob, name, mimeType } = await processImage(
                                file,
                                watermarkImg,
                                position,
                                watermarkBlur,
                                quality,
                                watermarkOpacity,
                                transparentImg && protection ? {
                                    image: transparentImg,
                                    opacity: protection.opacities[img.id] ?? protection.defaultOpacity ?? TRANSPARENT_WATERMARK_OPACITY,
                                    scale: protection.scales[img.id] ?? protection.defaultScale ?? TRANSPARENT_WATERMARK_SCALE,
                                    position: protection.positions[img.id] ?? protection.defaultPosition ?? DEFAULT_TRANSPARENT_WATERMARK_POSITION,
                                } : undefined,
                                copyrightStatement,
                                (progress) => {
                                    console.log(
                                        `图片 ${img.id} 处理进度: ${progress}%`
                                    );
                                },
                                img.imageRotation ?? 0
                            );

                            const outputFile = new File([blob],watermarkOutputName(name,mimeType),{type:mimeType});

                            console.log(`图片 ${img.id} 处理完成`, {
                                size: outputFile.size,
                                name,
                            });

                            if (outputFile.size > oversizeThresholdBytes) {
                                oversizedFiles.push(outputFile);
                            } else {
                                outputFiles.push(outputFile);
                            }

                            processedCount += 1;
                            updateProgressSmoothly(processedCount / imgPositionList.length * 90);
                        })
                    );

                    await Promise.all(tasks);
                    await new Promise((resolve) => setTimeout(resolve, 100));
                }

                if (oversizedFiles.length > 0) {
                    setLoading(false);
                    const largestOversizedFile = oversizedFiles.reduce(
                        (largest, current) =>
                            current.size > largest.size ? current : largest,
                        oversizedFiles[0]
                    );
                    const decision = confirmOversizedFiles
                        ? await confirmOversizedFiles({
                              files: oversizedFiles,
                              thresholdBytes: oversizeThresholdBytes,
                              largestFileSizeBytes:
                                  largestOversizedFile.size,
                          })
                        : "download";

                    if (decision === "cancel") {
                        return;
                    }
                    if (decision === "download") {
                        outputFiles.push(...oversizedFiles);
                    } else if (onOversizedFiles) {
                        await onOversizedFiles(oversizedFiles);
                    }
                }

                if (outputFiles.length) {
                    setLoading(true);
                    await downloadWatermarkOutputs(outputFiles, requestedDownloadMode ?? downloadMode, triggerDownload,
                        percent => updateProgressSmoothly(90 + percent * 0.1));
                    updateProgressSmoothly(100);
                }

                if (downloadedCount > 0) {
                    setDownloadFinalizing(true);
                    const finalizeDelay = Math.min(
                        10000,
                        Math.max(1200, imgPositionList.length * 25)
                    );
                    await new Promise((resolve) =>
                        setTimeout(resolve, finalizeDelay)
                    );
                }
                completed = true;
            } finally {
                setDownloadFinalizing(false);
                if (downloadLink.parentNode) {
                    downloadLink.parentNode.removeChild(downloadLink);
                }
                const urlsToRevoke = [...generatedDownloadUrls];
                generatedDownloadUrls.length = 0;
                if (urlsToRevoke.length > 0) {
                    // Keep blob URLs alive long enough for browser Save-As dialogs and slow disk writes.
                    window.setTimeout(() => {
                        urlsToRevoke.forEach((url) => URL.revokeObjectURL(url));
                    }, 60_000);
                }
                watermarkImageCache.clear();
                setLoading(false);
                window.setTimeout(() => {
                    resetProgress();
                }, 500);
            }

            if (completed) {
                confetti({
                    particleCount: 600,
                    spread: 360,
                });
            }
        },
        [
            downloadMode,
            quality,
            resetProgress,
            confirmOversizedFiles,
            onOversizedFiles,
            oversizeThresholdBytes,
            updateProgressSmoothly,
            watermarkBlur,
            transparentWatermark,
            copyrightStatement,
            watermarkColorUrls,
            watermarkOpacity,
            watermarkUrl,
            resolveWatermark,
        ]
    );

    return {
        loading,
        downloadFinalizing,
        smoothProgress,
        downloadImagesWithWatermarkBatch,
    };
}
