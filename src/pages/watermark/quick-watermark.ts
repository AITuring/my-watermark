import type { ImageType, WatermarkPosition } from '@/types';
import { getAdaptiveWatermarkRenderMetrics, getWatermarkMaximumScale } from '@/utils/watermark-editor';

export type QuickWatermarkSettings = {
    anchor: { x: number; y: number };
    scale: number;
    opacity: number;
    showGuides: boolean;
};

export const DEFAULT_QUICK_WATERMARK_SETTINGS: QuickWatermarkSettings = {
    anchor: { x: 0.97, y: 0.97 },
    scale: 1,
    opacity: 1,
    showGuides: true,
};

export function getQuickWatermarkPlacement(photo: ImageType, material: HTMLImageElement, settings: QuickWatermarkSettings) {
    const scale = Math.min(settings.scale, getWatermarkMaximumScale(photo.width, photo.height, material));
    const metrics = getAdaptiveWatermarkRenderMetrics(photo.width, photo.height, material, scale);
    const width = metrics.width / photo.width;
    const height = metrics.height / photo.height;
    // Store the anchor relative to the space the mark can travel on each photo.
    const position: WatermarkPosition = {
        id: photo.id,
        x: settings.anchor.x * (1 - width),
        y: settings.anchor.y * (1 - height),
        scaleX: scale,
        scaleY: scale,
        rotation: 0,
    };
    return { position, width, height };
}
