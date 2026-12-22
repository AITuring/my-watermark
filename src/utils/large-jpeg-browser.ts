import { toast } from 'sonner';
import { createJpegNativePreview } from '@/utils/jpeg-native';
import { createJpegWasmPreview } from '@/utils/jpeg-wasm';
import { getJpegDimensions, isLargeImageDimensions } from '@/utils/large-image';

const LARGE_PREVIEW_MAX_DIMENSION = 3200;

export type LargeJpegBrowserPreview = {
  width: number;
  height: number;
  previewUrl: string;
};

export async function createLargeJpegBrowserPreview(
  file: File,
  maxDimension = LARGE_PREVIEW_MAX_DIMENSION
): Promise<LargeJpegBrowserPreview | null> {
  const size = await getJpegDimensions(file);
  if (!size || !isLargeImageDimensions(size.width, size.height)) return null;

  const toastId = `large-jpeg-preview-${Date.now()}-${Math.random()}`;
  toast.loading(`正在解析大图预览：${file.name}`, { id: toastId });
  try {
    let wasmError: unknown = null;
    if (typeof window !== 'undefined' && window.crossOriginIsolated) {
      try {
        const preview = await createJpegWasmPreview(file, maxDimension);
        return {
          width: size.width,
          height: size.height,
          previewUrl: URL.createObjectURL(preview.blob),
        };
      } catch (error) {
        wasmError = error;
        console.warn('WASM JPEG preview failed; falling back to native preview.', error);
      }
    }

    if (typeof createImageBitmap === 'function') {
      try {
        const previewBlob = await createJpegNativePreview(file, size.width, size.height, maxDimension);
        return {
          width: size.width,
          height: size.height,
          previewUrl: URL.createObjectURL(previewBlob),
        };
      } catch (nativeError) {
        console.warn('Native JPEG preview failed.', nativeError);
        if (!wasmError) wasmError = nativeError;
      }
    }

    const reason = wasmError instanceof Error ? wasmError.message : '浏览器解码失败';
    const isolationHint = typeof window !== 'undefined' && !window.crossOriginIsolated
      ? '当前页面未启用跨源隔离，请刷新页面后重试。'
      : '';
    throw new Error(`超大 JPEG（${size.width}×${size.height}）解析失败：${reason}。${isolationHint}`.trim());
  } finally {
    toast.dismiss(toastId);
  }
}
