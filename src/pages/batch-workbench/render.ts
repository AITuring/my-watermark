import { disposeImageSource, loadImageSource } from '@/utils/image-loading';
import { getLargeImageAsset } from '@/utils/large-image';
import { getGeometry, outputName, rotatedSize, type Recipe, type WorkbenchItem } from './model';

type Source = CanvasImageSource & { width: number; height: number };

const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('图片预览加载失败'));
  image.src = url;
});

const blobFromCanvas = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('图片编码失败')), type, quality,
  ));

function canvas(width: number, height: number) {
  const result = document.createElement('canvas');
  result.width = Math.max(1, Math.round(width));
  result.height = Math.max(1, Math.round(height));
  return result;
}

function sourceSize(source: CanvasImageSource): { width: number; height: number } {
  if (source instanceof HTMLImageElement) return { width: source.naturalWidth, height: source.naturalHeight };
  return { width: (source as Source).width, height: (source as Source).height };
}

function drawRotated(context: CanvasRenderingContext2D, source: CanvasImageSource,
  sourceWidth: number, sourceHeight: number, rotatedWidth: number, rotatedHeight: number, degrees: number) {
  context.translate(rotatedWidth / 2, rotatedHeight / 2);
  context.rotate(degrees * Math.PI / 180);
  context.drawImage(source, -sourceWidth / 2, -sourceHeight / 2, sourceWidth, sourceHeight);
}

function drawPhoto(context: CanvasRenderingContext2D, source: CanvasImageSource,
  sourceWidth: number, sourceHeight: number, recipe: Recipe, outputWidth: number, outputHeight: number) {
  const rotated = rotatedSize(sourceWidth, sourceHeight, recipe.rotation);
  const logical = getGeometry(sourceWidth, sourceHeight, recipe);
  const crop = logical.crop;
  const cropWidth = rotated.width * crop.w;
  const cropHeight = rotated.height * crop.h;
  context.save();
  if (recipe.format === 'jpeg') {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, outputWidth, outputHeight);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.setTransform(outputWidth / cropWidth, 0, 0, outputHeight / cropHeight,
    -crop.x * rotated.width * outputWidth / cropWidth,
    -crop.y * rotated.height * outputHeight / cropHeight);
  drawRotated(context, source, sourceWidth, sourceHeight, rotated.width, rotated.height, recipe.rotation);
  context.restore();
}

async function watermarkOverlay(width: number, height: number, recipe: Recipe): Promise<{
  canvas: HTMLCanvasElement; x: number; y: number;
} | null> {
  if (!recipe.watermarkEnabled) return null;
  if (recipe.watermarkMode === 'image' && !recipe.watermarkImageUrl) return null;
  const shortSide = Math.min(width, height);
  const opacity = Math.max(0, Math.min(1, recipe.watermarkOpacity));
  if (opacity <= 0) return null;
  const xCenter = Math.max(0, Math.min(width, recipe.watermarkX * width));
  const yCenter = Math.max(0, Math.min(height, recipe.watermarkY * height));

  let contentWidth = 0;
  let contentHeight = 0;
  let logo: HTMLImageElement | null = null;
  let lines: string[] = [];
  let fontSize = Math.max(8, Math.round(shortSide * recipe.watermarkSize));

  if (recipe.watermarkMode === 'image' && recipe.watermarkImageUrl) {
    logo = await loadImage(recipe.watermarkImageUrl);
    contentWidth = Math.max(1, Math.min(width * 0.8, shortSide * recipe.watermarkSize * 4));
    contentHeight = contentWidth * logo.naturalHeight / logo.naturalWidth;
    if (contentHeight > height * 0.8) {
      contentWidth *= height * 0.8 / contentHeight;
      contentHeight = height * 0.8;
    }
  } else {
    lines = recipe.watermarkText.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 4);
    if (!lines.length) return null;
    const measure = canvas(1, 1).getContext('2d');
    if (!measure) throw new Error('无法创建水印画布');
    measure.font = `${fontSize}px sans-serif`;
    const widest = Math.max(...lines.map(line => measure.measureText(line).width));
    if (widest > width * 0.85) fontSize = Math.max(8, Math.floor(fontSize * width * 0.85 / widest));
    measure.font = `${fontSize}px sans-serif`;
    contentWidth = Math.max(...lines.map(line => measure.measureText(line).width));
    contentHeight = fontSize * 1.35 * lines.length;
  }

  const pad = Math.max(3, Math.ceil(shortSide * 0.004));
  const boxWidth = Math.min(width, Math.ceil(contentWidth + pad * 2));
  const boxHeight = Math.min(height, Math.ceil(contentHeight + pad * 2));
  const left = Math.round(Math.max(0, Math.min(width - boxWidth, xCenter - boxWidth / 2)));
  const top = Math.round(Math.max(0, Math.min(height - boxHeight, yCenter - boxHeight / 2)));
  const overlay = canvas(boxWidth, boxHeight);
  const context = overlay.getContext('2d');
  if (!context) throw new Error('无法绘制水印');
  context.globalAlpha = opacity;
  if (logo) {
    context.drawImage(logo, (boxWidth - contentWidth) / 2, (boxHeight - contentHeight) / 2,
      contentWidth, contentHeight);
  } else {
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `${fontSize}px sans-serif`;
    context.fillStyle = recipe.watermarkColor;
    const color = recipe.watermarkColor.replace('#', '');
    const rgb = color.length === 6 ? [0, 2, 4].map(index => parseInt(color.slice(index, index + 2), 16)) : [255, 255, 255];
    const lightness = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000;
    context.strokeStyle = lightness > 145 ? 'rgba(0,0,0,.8)' : 'rgba(255,255,255,.9)';
    context.lineWidth = Math.max(1.5, fontSize * 0.09);
    context.lineJoin = 'round';
    context.shadowColor = 'rgba(0,0,0,.55)';
    context.shadowBlur = Math.max(2, fontSize * 0.1);
    lines.forEach((line, index) => {
      const baseline = (boxHeight - contentHeight) / 2 + fontSize * 1.35 * (index + 0.5);
      context.strokeText(line, boxWidth / 2, baseline, boxWidth - pad * 2);
      context.fillText(line, boxWidth / 2, baseline, boxWidth - pad * 2);
    });
  }
  return { canvas: overlay, x: left, y: top };
}

async function drawWatermark(context: CanvasRenderingContext2D, width: number, height: number, recipe: Recipe) {
  const overlay = await watermarkOverlay(width, height, recipe);
  if (!overlay) return;
  context.drawImage(overlay.canvas, overlay.x, overlay.y);
  overlay.canvas.width = 0;
  overlay.canvas.height = 0;
}

export async function renderPreview(item: WorkbenchItem, recipe: Recipe) {
  const image = await loadImage(item.previewUrl);
  const imageWidth = image.naturalWidth;
  const imageHeight = image.naturalHeight;
  const sourceScale = Math.min(1, 1300 / Math.max(imageWidth, imageHeight));
  const sourceCanvas = canvas(imageWidth * sourceScale, imageHeight * sourceScale);
  const sourceContext = sourceCanvas.getContext('2d');
  if (!sourceContext) throw new Error('无法创建预览画布');
  sourceContext.drawImage(image, 0, 0, sourceCanvas.width, sourceCanvas.height);
  const rotated = rotatedSize(sourceCanvas.width, sourceCanvas.height, recipe.rotation);
  const rotatedCanvas = canvas(rotated.width, rotated.height);
  const rotatedContext = rotatedCanvas.getContext('2d');
  if (!rotatedContext) throw new Error('无法创建旋转预览');
  drawRotated(rotatedContext, sourceCanvas, sourceCanvas.width, sourceCanvas.height,
    rotated.width, rotated.height, recipe.rotation);
  sourceCanvas.width = 0;
  sourceCanvas.height = 0;

  const geometry = getGeometry(item.width, item.height, recipe);
  const finalScale = Math.min(1, 1100 / Math.max(geometry.outputWidth, geometry.outputHeight));
  const finalCanvas = canvas(geometry.outputWidth * finalScale, geometry.outputHeight * finalScale);
  const finalContext = finalCanvas.getContext('2d');
  if (!finalContext) throw new Error('无法创建成片预览');
  drawPhoto(finalContext, image, imageWidth, imageHeight, recipe, finalCanvas.width, finalCanvas.height);
  await drawWatermark(finalContext, finalCanvas.width, finalCanvas.height, recipe);
  const [rotatedBlob, finalBlob] = await Promise.all([
    blobFromCanvas(rotatedCanvas, 'image/png'),
    blobFromCanvas(finalCanvas, recipe.format === 'png' ? 'image/png' : 'image/jpeg', 0.86),
  ]);
  rotatedCanvas.width = 0;
  rotatedCanvas.height = 0;
  finalCanvas.width = 0;
  finalCanvas.height = 0;
  return {
    rotatedUrl: URL.createObjectURL(rotatedBlob),
    finalUrl: URL.createObjectURL(finalBlob),
    outputWidth: geometry.outputWidth,
    outputHeight: geometry.outputHeight,
  };
}

async function renderLarge(item: WorkbenchItem, recipe: Recipe, assetId: string): Promise<Blob> {
  if (recipe.rotation % 90 !== 0) throw new Error('超大图目前仅支持 90° 步进旋转');
  const geometry = getGeometry(item.width, item.height, recipe);
  const query = new URLSearchParams({
    rotate: String(recipe.rotation),
    x: String(Math.round(geometry.crop.x * geometry.rotatedWidth)),
    y: String(Math.round(geometry.crop.y * geometry.rotatedHeight)),
    w: String(Math.max(1, Math.round(geometry.crop.w * geometry.rotatedWidth))),
    h: String(Math.max(1, Math.round(geometry.crop.h * geometry.rotatedHeight))),
    width: String(geometry.outputWidth), height: String(geometry.outputHeight),
    format: recipe.format, quality: String(Math.round(recipe.quality * 100)),
  });
  const overlay = await watermarkOverlay(geometry.outputWidth, geometry.outputHeight, recipe);
  const body = overlay ? await blobFromCanvas(overlay.canvas, 'image/png') : new Blob();
  if (overlay) {
    query.set('overlayX', String(overlay.x));
    query.set('overlayY', String(overlay.y));
    overlay.canvas.width = 0;
    overlay.canvas.height = 0;
  }
  const response = await fetch(`/__local_split/workbench/${assetId}?${query}`, {
    method: 'POST', headers: { 'Content-Type': 'image/png' }, body,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({})) as { error?: string };
    throw new Error(detail.error || '超大图导出失败');
  }
  return response.blob();
}

export async function renderFull(item: WorkbenchItem, recipe: Recipe) {
  if (recipe.watermarkEnabled && recipe.watermarkMode === 'text' && !recipe.watermarkText.trim()) {
    throw new Error('请先填写水印文字，或关闭水印');
  }
  if (recipe.watermarkEnabled && recipe.watermarkMode === 'image' && !recipe.watermarkImageUrl) {
    throw new Error('请先上传水印图片，或关闭水印');
  }
  const largeAsset = await getLargeImageAsset(item.file);
  let blob: Blob;
  if (largeAsset) {
    blob = await renderLarge(item, recipe, largeAsset.id);
  } else {
    const source = await loadImageSource(item.file);
    const dimensions = sourceSize(source);
    const geometry = getGeometry(dimensions.width, dimensions.height, recipe);
    if (geometry.outputWidth * geometry.outputHeight > 80_000_000 ||
      Math.max(geometry.outputWidth, geometry.outputHeight) > 16_384) {
      disposeImageSource(source);
      throw new Error('输出尺寸超过浏览器画布上限，请在本机服务中处理');
    }
    const output = canvas(geometry.outputWidth, geometry.outputHeight);
    try {
      const context = output.getContext('2d');
      if (!context) throw new Error('无法创建导出画布');
      drawPhoto(context, source, dimensions.width, dimensions.height,
        recipe, output.width, output.height);
      await drawWatermark(context, output.width, output.height, recipe);
      blob = await blobFromCanvas(output, `image/${recipe.format}`,
        recipe.format === 'png' ? undefined : recipe.quality);
    } finally {
      output.width = 0;
      output.height = 0;
      disposeImageSource(source);
    }
  }
  return { data: blob, name: outputName(item.file.name, recipe.format, item.version) };
}
