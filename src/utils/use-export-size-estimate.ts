import { useEffect, useState } from 'react';

export type ExportRegion = { x: number; y: number; width: number; height: number };

/** Estimate JPEG/WebP size from a bounded sample of the current output area. */
export function useExportSizeEstimate(
  imageUrl: string | null | undefined,
  sourceWidth: number,
  sourceHeight: number,
  region: ExportRegion | null,
  outputWidth: number,
  outputHeight: number,
  quality: number,
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png' = 'image/jpeg',
): number | null {
  const [bytes, setBytes] = useState<number | null>(null);
  const x = region?.x ?? 0;
  const y = region?.y ?? 0;
  const width = region?.width ?? sourceWidth;
  const height = region?.height ?? sourceHeight;

  useEffect(() => {
    setBytes(null);
    if (!imageUrl || !sourceWidth || !sourceHeight || !width || !height || !outputWidth || !outputHeight) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const image = new Image();
      image.onload = () => {
        if (cancelled) return;
        const scale = Math.min(1, 900 / Math.max(outputWidth, outputHeight));
        const sampleWidth = Math.max(1, Math.round(outputWidth * scale));
        const sampleHeight = Math.max(1, Math.round(outputHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = sampleWidth;
        canvas.height = sampleHeight;
        const context = canvas.getContext('2d');
        if (!context) return;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image,
          x * image.naturalWidth / sourceWidth, y * image.naturalHeight / sourceHeight,
          width * image.naturalWidth / sourceWidth, height * image.naturalHeight / sourceHeight,
          0, 0, sampleWidth, sampleHeight);
        canvas.toBlob(blob => {
          if (!cancelled && blob) {
            const pixelRatio = outputWidth * outputHeight / (sampleWidth * sampleHeight);
            setBytes(Math.round(blob.size * pixelRatio));
          }
          canvas.width = 0;
          canvas.height = 0;
        }, mimeType, quality);
      };
      image.onerror = () => { if (!cancelled) setBytes(null); };
      image.src = imageUrl;
    }, 180);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [imageUrl, sourceWidth, sourceHeight, x, y, width, height, outputWidth, outputHeight, quality, mimeType]);
  return bytes;
}

export function formatExportBytes(bytes: number | null): string {
  if (bytes === null) return '计算中…';
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
