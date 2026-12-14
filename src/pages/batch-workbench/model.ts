export type CropRect = { x: number; y: number; w: number; h: number };
export type CropMode = 'original' | 'ratio' | 'fixed';
export type ExportFormat = 'jpeg' | 'webp' | 'png';

export type Recipe = {
  rotation: number;
  cropMode: CropMode;
  ratio: number;
  fixedWidth: number;
  fixedHeight: number;
  cropRect: CropRect | null;
  watermarkEnabled: boolean;
  watermarkMode: 'text' | 'image';
  watermarkText: string;
  watermarkImageUrl: string;
  watermarkColor: string;
  watermarkOpacity: number;
  watermarkSize: number;
  watermarkX: number;
  watermarkY: number;
  format: ExportFormat;
  quality: number;
};

export type WorkbenchItem = {
  id: string;
  version: number;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  overrides: Partial<Recipe>;
  status: 'ready' | 'error';
  error?: string;
  actualBytes?: number;
};

export const DEFAULT_RECIPE: Recipe = {
  rotation: 0,
  cropMode: 'original',
  ratio: 4 / 3,
  fixedWidth: 1600,
  fixedHeight: 1200,
  cropRect: null,
  watermarkEnabled: false,
  watermarkMode: 'text',
  watermarkText: '',
  watermarkImageUrl: '',
  watermarkColor: '#ffffff',
  watermarkOpacity: 0.65,
  watermarkSize: 0.045,
  watermarkX: 0.5,
  watermarkY: 0.91,
  format: 'jpeg',
  quality: 0.9,
};

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function resolveRecipe(defaults: Recipe, overrides: Partial<Recipe>): Recipe {
  return { ...defaults, ...overrides };
}

export function rotatedSize(width: number, height: number, degrees: number) {
  const radians = degrees * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    width: Math.max(1, Math.round(width * cos + height * sin)),
    height: Math.max(1, Math.round(width * sin + height * cos)),
  };
}

function centeredCrop(width: number, height: number, ratio: number): CropRect {
  const sourceRatio = width / height;
  if (sourceRatio > ratio) {
    const w = ratio / sourceRatio;
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  }
  const h = sourceRatio / ratio;
  return { x: 0, y: (1 - h) / 2, w: 1, h };
}

export function normalizeCrop(rect: CropRect): CropRect {
  const w = clamp(Math.abs(rect.w), 0.01, 1);
  const h = clamp(Math.abs(rect.h), 0.01, 1);
  return { x: clamp(rect.x, 0, 1 - w), y: clamp(rect.y, 0, 1 - h), w, h };
}

export function getGeometry(width: number, height: number, recipe: Recipe) {
  const rotated = rotatedSize(width, height, recipe.rotation);
  const targetRatio = recipe.cropMode === 'fixed'
    ? Math.max(1, recipe.fixedWidth) / Math.max(1, recipe.fixedHeight)
    : Math.max(0.01, recipe.ratio);
  const crop = recipe.cropRect
    ? normalizeCrop(recipe.cropRect)
    : recipe.cropMode === 'original'
      ? { x: 0, y: 0, w: 1, h: 1 }
      : centeredCrop(rotated.width, rotated.height, targetRatio);
  return {
    rotatedWidth: rotated.width,
    rotatedHeight: rotated.height,
    crop,
    outputWidth: recipe.cropMode === 'fixed'
      ? Math.max(1, Math.round(recipe.fixedWidth))
      : Math.max(1, Math.round(rotated.width * crop.w)),
    outputHeight: recipe.cropMode === 'fixed'
      ? Math.max(1, Math.round(recipe.fixedHeight))
      : Math.max(1, Math.round(rotated.height * crop.h)),
  };
}

/** Preserve an existing crop when rotating the original image. */
export function transformCropForRotation(
  rect: CropRect, width: number, height: number, fromDegrees: number, toDegrees: number,
): CropRect {
  const from = rotatedSize(width, height, fromDegrees);
  const to = rotatedSize(width, height, toDegrees);
  const fromAngle = fromDegrees * Math.PI / 180;
  const toAngle = toDegrees * Math.PI / 180;
  const corners = [
    [rect.x, rect.y], [rect.x + rect.w, rect.y],
    [rect.x, rect.y + rect.h], [rect.x + rect.w, rect.y + rect.h],
  ].map(([nx, ny]) => {
    const fx = nx * from.width - from.width / 2;
    const fy = ny * from.height - from.height / 2;
    const sourceX = fx * Math.cos(fromAngle) + fy * Math.sin(fromAngle);
    const sourceY = -fx * Math.sin(fromAngle) + fy * Math.cos(fromAngle);
    const tx = sourceX * Math.cos(toAngle) - sourceY * Math.sin(toAngle);
    const ty = sourceX * Math.sin(toAngle) + sourceY * Math.cos(toAngle);
    return [(tx + to.width / 2) / to.width, (ty + to.height / 2) / to.height];
  });
  const xs = corners.map(point => point[0]);
  const ys = corners.map(point => point[1]);
  const left = clamp(Math.min(...xs), 0, 1);
  const top = clamp(Math.min(...ys), 0, 1);
  const right = clamp(Math.max(...xs), left + 0.01, 1);
  const bottom = clamp(Math.max(...ys), top + 0.01, 1);
  return normalizeCrop({ x: left, y: top, w: right - left, h: bottom - top });
}

export function outputName(fileName: string, format: ExportFormat, version = 1) {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-');
  return `${base || 'image'}-edited${version > 1 ? `-v${version}` : ''}.${format === 'jpeg' ? 'jpg' : format}`;
}
