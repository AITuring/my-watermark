export interface JpegNativeRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface JpegNativeCropResult {
  blob: Blob;
  previewBlob: Blob | null;
}

const renderBitmapToBlob = async (
  bitmap: ImageBitmap,
  width: number,
  height: number,
  quality: number
): Promise<Blob> => {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('浏览器无法创建 JPEG 切片画布');
      context.drawImage(bitmap, 0, 0, width, height);
      return await canvas.convertToBlob({ type: 'image/jpeg', quality });
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器无法创建 JPEG 切片画布');
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('浏览器无法编码 JPEG 切片'))),
        'image/jpeg',
        quality
      );
    });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
};

const encodeBitmap = async (bitmap: ImageBitmap, quality = 0.9): Promise<Blob> => {
  try {
    return await renderBitmapToBlob(bitmap, bitmap.width, bitmap.height, quality);
  } finally {
    bitmap.close();
  }
};

export const createJpegNativePreview = async (
  file: File,
  width: number,
  height: number,
  maxDimension = 2400
): Promise<Blob> => {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  const bitmap = await createImageBitmap(file, 0, 0, width, height, {
    resizeWidth: Math.max(1, Math.round(width * scale)),
    resizeHeight: Math.max(1, Math.round(height * scale)),
    imageOrientation: 'none',
  });
  return encodeBitmap(bitmap);
};

export const cropJpegNatively = async (file: File, region: JpegNativeRegion, quality = 0.95): Promise<Blob> => {
  const bitmap = await createImageBitmap(file, region.x, region.y, region.width, region.height, {
    imageOrientation: 'none',
  });
  return encodeBitmap(bitmap, quality);
};

export const cropJpegNativelyWithPreview = async (
  file: File,
  region: JpegNativeRegion,
  quality = 0.95,
  previewMaxDimension = 960
): Promise<JpegNativeCropResult> => {
  const bitmap = await createImageBitmap(file, region.x, region.y, region.width, region.height, {
    imageOrientation: 'none',
  });
  try {
    const blob = await renderBitmapToBlob(bitmap, bitmap.width, bitmap.height, quality);
    const maxSide = Math.max(bitmap.width, bitmap.height);
    let previewBlob: Blob | null = null;
    if (maxSide > previewMaxDimension) {
      const scale = previewMaxDimension / maxSide;
      const previewWidth = Math.max(1, Math.round(bitmap.width * scale));
      const previewHeight = Math.max(1, Math.round(bitmap.height * scale));
      previewBlob = await renderBitmapToBlob(bitmap, previewWidth, previewHeight, 0.8);
    }
    return { blob, previewBlob };
  } finally {
    bitmap.close();
  }
};
