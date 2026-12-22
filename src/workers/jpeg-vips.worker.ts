type VipsImage = {
  width: number;
  height: number;
  crop: (left: number, top: number, width: number, height: number) => VipsImage;
  rot90: () => VipsImage;
  rot180: () => VipsImage;
  rot270: () => VipsImage;
  gaussblur: (sigma: number) => VipsImage;
  insert: (sub: VipsImage, x: number, y: number, options?: Record<string, unknown>) => VipsImage;
  composite2: (overlay: VipsImage, mode: unknown, options?: Record<string, unknown>) => VipsImage;
  writeToBuffer: (format: string, options?: Record<string, unknown>) => Uint8Array;
  delete: () => void;
};

type VipsSource = {
  onRead: (length: number) => Uint8Array | undefined;
  onSeek: (offset: number, whence: number) => number;
  delete: () => void;
};

type VipsApi = {
  BlendMode?: { over?: unknown };
  SourceCustom: new () => VipsSource;
  Image: {
    newFromSource: (
      source: VipsSource,
      options?: string,
      loadOptions?: Record<string, unknown>
    ) => VipsImage;
    newFromBuffer: (
      buffer: Uint8Array | ArrayBuffer,
      options?: string,
      loadOptions?: Record<string, unknown>
    ) => VipsImage;
    thumbnailSource: (
      source: VipsSource,
      width: number,
      options?: Record<string, unknown>
    ) => VipsImage;
  };
};

type CompositeLayer = {
  buffer: ArrayBuffer;
  x: number;
  y: number;
  blur?: boolean;
};

type RequestMessage = {
  id: number;
  type: 'preview' | 'tile' | 'composite';
  file: File;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  maxDimension?: number;
  quality?: number;
  rotate?: 0 | 90 | 180 | 270;
  layers?: CompositeLayer[];
};

type ResponseMessage =
  | { id: number; type: 'result'; buffer: ArrayBuffer; width: number; height: number }
  | { id: number; type: 'error'; message: string };

declare class FileReaderSync {
  readAsArrayBuffer(blob: Blob): ArrayBuffer;
}

let vipsPromise: Promise<VipsApi> | null = null;
const WASM_ASSET_QUERY = '?coep=1';

// Keep browser-side reads bounded. libvips may ask for a very large read from
// a custom source; slicing the File in smaller chunks avoids a transient
// ArrayBuffer allocation proportional to the compressed JPEG size.
const MAX_SOURCE_READ_BYTES = 8 * 1024 * 1024;

const getVips = async (): Promise<VipsApi> => {
  if (!vipsPromise) {
    vipsPromise = (async () => {
      const moduleUrl = new URL(`/wasm-vips/vips-es6.js${WASM_ASSET_QUERY}`, self.location.origin).href;
      const module = await import(/* @vite-ignore */ moduleUrl) as { default: (options?: Record<string, unknown>) => Promise<VipsApi> };
      return module.default({
        // The ES module starts pthread workers from this URL. Keep the query
        // string so those workers receive the same CORP-safe response instead
        // of falling back to a stale no-query edge-cache entry.
        mainScriptUrlOrBlob: moduleUrl,
        // JPEG support is built into the core module. Avoid fetching optional
        // HEIF/JXL plugins on first use; they are not needed by /split.
        dynamicLibraries: [],
        locateFile: (path: string) => new URL(`/wasm-vips/${path}${WASM_ASSET_QUERY}`, self.location.origin).href,
      });
    })().catch((error) => {
      vipsPromise = null;
      throw error;
    });
  }
  return vipsPromise;
};

const createSource = (vips: VipsApi, file: File): VipsSource => {
  let position = 0;
  const reader = new FileReaderSync();
  const source = new vips.SourceCustom();
  source.onRead = (length) => {
    if (position >= file.size) return undefined;
    const requested = Math.max(1, Math.min(MAX_SOURCE_READ_BYTES, length));
    const chunk = file.slice(position, Math.min(file.size, position + requested));
    position += chunk.size;
    return new Uint8Array(reader.readAsArrayBuffer(chunk));
  };
  source.onSeek = (offset, whence) => {
    const base = whence === 1 ? position : whence === 2 ? file.size : 0;
    const next = base + offset;
    if (!Number.isFinite(next) || next < 0 || next > file.size) return -1;
    position = next;
    return position;
  };
  return source;
};

const writeJpeg = (image: VipsImage, quality = 90) => {
  const Q = Math.max(1, Math.min(100, Math.round(quality)));
  const bytes = image.writeToBuffer('.jpg', { Q, strip: true });
  return new Uint8Array(bytes).slice().buffer as ArrayBuffer;
};

self.onmessage = async (event: MessageEvent<RequestMessage>) => {
  const request = event.data;
  let stage = '参数检查';
  try {
    if (!request?.file || !Number.isFinite(request.id)) throw new Error('WASM 请求参数无效');
    stage = '初始化 libvips';
    const vips = await getVips();
    stage = '创建 JPEG 数据源';
    const source = createSource(vips, request.file);
    const disposables: Array<{ delete: () => void }> = [source];
    const track = <T extends { delete: () => void }>(item: T): T => {
      disposables.push(item);
      return item;
    };
    let image: VipsImage | null = null;
    try {
      if (request.type === 'preview') {
        stage = '生成预览';
        image = track(vips.Image.thumbnailSource(source, Math.max(320, request.maxDimension ?? 2400), {
          size: 'down',
          // Keep the JPEG's stored coordinate system aligned with the header
          // dimensions used by the split plan. EXIF autorotation would swap
          // crop axes without changing the plan coordinates.
          no_rotate: true,
        }));
      } else if (request.type === 'composite') {
        stage = '读取原图';
        const layers = request.layers ?? [];
        const rotate = request.rotate ?? 0;
        const overMode = vips.BlendMode?.over ?? 'over';
        const applyRotate = (img: VipsImage) => {
          if (rotate === 90) return track(img.rot90());
          if (rotate === 180) return track(img.rot180());
          if (rotate === 270) return track(img.rot270());
          return img;
        };
        let current = track(vips.Image.newFromSource(source, '', rotate ? { access: 'random' } : { access: 'sequential' }));
        if (rotate) {
          stage = '旋转原图';
          current = applyRotate(current);
        }
        const baseWidth = current.width;
        const baseHeight = current.height;
        stage = '合成水印';
        for (const layer of layers) {
          let overlay = track(vips.Image.newFromBuffer(new Uint8Array(layer.buffer)));
          const x = Math.max(0, Math.min(baseWidth - 1, Math.round(layer.x)));
          const y = Math.max(0, Math.min(baseHeight - 1, Math.round(layer.y)));
          const maxWidth = Math.max(1, baseWidth - x);
          const maxHeight = Math.max(1, baseHeight - y);
          if (overlay.width > maxWidth || overlay.height > maxHeight) {
            overlay = track(overlay.crop(0, 0, Math.min(overlay.width, maxWidth), Math.min(overlay.height, maxHeight)));
          }
          if (layer.blur) {
            // Read the small blur patch from an independent source so
            // the main image keeps a clean pass.
            const blurSource = createSource(vips, request.file);
            let blurBase: VipsImage | null = null;
            let blurRotated: VipsImage | null = null;
            let blurCrop: VipsImage | null = null;
            let blurred: VipsImage | null = null;
            let patchBytes: Uint8Array;
            try {
              blurBase = vips.Image.newFromSource(blurSource, '', rotate ? { access: 'random' } : { access: 'sequential' });
              if (rotate === 90) blurRotated = blurBase.rot90();
              else if (rotate === 180) blurRotated = blurBase.rot180();
              else if (rotate === 270) blurRotated = blurBase.rot270();
              const blurTarget = blurRotated ?? blurBase;
              blurCrop = blurTarget.crop(x, y, overlay.width, overlay.height);
              blurred = blurCrop.gaussblur(20);
              patchBytes = new Uint8Array(blurred.writeToBuffer('.png'));
            } finally {
              blurred?.delete();
              blurCrop?.delete();
              blurRotated?.delete();
              blurBase?.delete();
              blurSource.delete();
            }
            const patchImage = track(vips.Image.newFromBuffer(patchBytes));
            current = track(current.insert(patchImage, x, y));
          }
          current = track(current.composite2(overlay, overMode, { x, y }));
        }
        image = current;
      } else {
        stage = '读取原图';
        const width = Math.max(1, Math.floor(request.width ?? 0));
        const height = Math.max(1, Math.floor(request.height ?? 0));
        const x = Math.max(0, Math.floor(request.x ?? 0));
        const y = Math.max(0, Math.floor(request.y ?? 0));
        // JPEG is decoded top-to-bottom. Sequential access lets libvips keep
        // a bounded scanline cache instead of materialising a random-access
        // image for every tile, which is critical for 300–800MB files.
        const fullImage = track(vips.Image.newFromSource(source, '', { access: 'sequential' }));
        stage = '裁切原图';
        image = track(fullImage.crop(x, y, width, height));
      }
      stage = '写出 JPEG';
      const buffer = writeJpeg(image, request.quality ?? 90);
      const response: ResponseMessage = {
        id: request.id,
        type: 'result',
        buffer,
        width: image.width,
        height: image.height,
      };
      (self as unknown as { postMessage: (message: ResponseMessage, transfer?: Transferable[]) => void })
        .postMessage(response, [buffer]);
    } finally {
      for (let index = disposables.length - 1; index >= 0; index -= 1) {
        try {
          disposables[index].delete();
        } catch {
          // Ignore double-delete or teardown errors during cleanup.
        }
      }
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message || error.stack || error.name : String(error);
    const response: ResponseMessage = {
      id: request.id,
      type: 'error',
      message: `${stage}失败：${detail}`,
    };
    self.postMessage(response);
  }
};

