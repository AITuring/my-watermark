export const MAX_FILE_BYTES = 256 * 1024 * 1024;
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'heic', 'heif', 'tif', 'tiff', 'webp', 'bmp', 'gif', 'avif', 'arw', 'nef', 'nrw', 'cr2', 'cr3', 'dng', 'raf', 'orf', 'rw2', 'pef', 'srw', 'raw', 'rwl', '3fr', 'iiq', 'kdc', 'mos', 'mrw', 'erf', 'sr2', 'srf', 'x3f'];
export const FILE_ACCEPT = IMAGE_EXTENSIONS.map(extension => `.${extension}`).join(',');
export type Line = { text: string; confidence: number; box: { x: number; y: number; width: number; height: number } };
export type OcrItem = { id: string; file: File; status: 'pending' | 'running' | 'done' | 'error'; text: string; lines: Line[]; error?: string; preview?: string; layout?: string; progress?: string; elapsedMs?: number; engine?: string };
export function validateFile(file: Pick<File, 'name' | 'size'>): string | null {
    if (!IMAGE_EXTENSIONS.includes(file.name.split('.').pop()?.toLowerCase() || '')) return '不支持此文件类型';
    if (file.size === 0) return '文件为空';
    if (file.size > MAX_FILE_BYTES) return '超过 256 MB';
    return null;
}
export function textBundle(items: Pick<OcrItem, 'file' | 'status' | 'text' | 'error'>[]): string {
    return items.map(item => `【${item.file.name}】\n${item.status === 'done' ? item.text || '（未识别到文字）' : item.status === 'error' ? `识别失败：${item.error}` : '尚未识别'}`).join('\n\n');
}
