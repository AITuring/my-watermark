import { createThumbnailPreview } from '@/pages/compress/services';
import { loadFileSession, saveFileSession } from '@/utils/file-storage';
import type { Recipe, WorkbenchItem } from './model';

const FILE_KEY = 'integrated-workbench-files-v1';
const META_KEY = 'integrated-workbench-session-v1';

export type LogoResource = { file: File; url: string };
export type SourceResource = { file: File; url: string };

type StoredItem = {
  id: string;
  version: number;
  sourceIndex: number;
  width: number;
  height: number;
  name: string;
  size: number;
  lastModified: number;
  overrides: Partial<Recipe>;
};

type StoredSession = {
  version: 1;
  sourceCount: number;
  items: StoredItem[];
  defaults: Recipe;
  activeId: string | null;
  selectedIds: string[];
  scope?: 'all' | 'current' | 'selected';
};

const encodeLogo = (url: string, logos: LogoResource[]) => {
  const index = logos.findIndex(logo => logo.url === url);
  return index < 0 ? '' : `logo:${index}`;
};

function encodeRecipe<T extends Partial<Recipe>>(recipe: T, logos: LogoResource[]): T {
  if (recipe.watermarkImageUrl === undefined) return recipe;
  return { ...recipe, watermarkImageUrl: encodeLogo(recipe.watermarkImageUrl, logos) };
}

function decodeRecipe<T extends Partial<Recipe>>(recipe: T, logos: LogoResource[]): T {
  if (recipe.watermarkImageUrl === undefined) return recipe;
  const match = /^logo:(\d+)$/.exec(recipe.watermarkImageUrl);
  return { ...recipe, watermarkImageUrl: match ? logos[Number(match[1])]?.url ?? '' : '' };
}

export async function saveWorkbenchFiles(sources: SourceResource[], logos: LogoResource[]) {
  await saveFileSession(FILE_KEY, [...sources.map(item => item.file), ...logos.map(item => item.file)]);
}

export function saveWorkbenchMetadata(input: {
  items: WorkbenchItem[]; defaults: Recipe; activeId: string | null; selectedIds: string[];
  scope: 'all' | 'current' | 'selected';
  sources: SourceResource[]; logos: LogoResource[];
}) {
  const { items, defaults, activeId, selectedIds, scope, sources, logos } = input;
  const stored: StoredSession = {
    version: 1,
    sourceCount: sources.length,
    defaults: encodeRecipe(defaults, logos),
    activeId,
    selectedIds,
    scope,
    items: items.map(item => ({
      id: item.id, version: item.version, sourceIndex: sources.findIndex(source => source.file === item.file),
      width: item.width, height: item.height, name: item.file.name, size: item.file.size,
      lastModified: item.file.lastModified, overrides: encodeRecipe(item.overrides, logos),
    })).filter(item => item.sourceIndex >= 0),
  };
  window.localStorage.setItem(META_KEY, JSON.stringify(stored));
}

export async function restoreWorkbenchSession(): Promise<{
  items: WorkbenchItem[]; defaults: Recipe; activeId: string | null; selectedIds: string[];
  scope: 'all' | 'current' | 'selected';
  sources: SourceResource[]; logos: LogoResource[];
} | null> {
  const raw = window.localStorage.getItem(META_KEY);
  if (!raw) return null;
  const metadata = JSON.parse(raw) as StoredSession;
  if (metadata.version !== 1 || !Array.isArray(metadata.items) ||
    !Number.isInteger(metadata.sourceCount) || metadata.sourceCount < 0) return null;
  const files = await loadFileSession(FILE_KEY);
  if (files.length < metadata.sourceCount) return null;
  const sourceFiles = files.slice(0, metadata.sourceCount);
  const logoFiles = files.slice(metadata.sourceCount);
  const logos = logoFiles.map(file => ({ file, url: URL.createObjectURL(file) }));
  const sources: SourceResource[] = [];
  try {
    for (const file of sourceFiles) {
      sources.push({ file, url: await createThumbnailPreview(file) });
    }
    const items = metadata.items.flatMap(stored => {
      const source = sources[stored.sourceIndex];
      if (!source || source.file.name !== stored.name || source.file.size !== stored.size ||
        source.file.lastModified !== stored.lastModified) return [];
      return [{ id: stored.id, version: stored.version, file: source.file,
        previewUrl: source.url, width: stored.width, height: stored.height,
        overrides: decodeRecipe(stored.overrides ?? {}, logos), status: 'ready' as const }];
    });
    return { items, defaults: decodeRecipe(metadata.defaults, logos),
      activeId: items.some(item => item.id === metadata.activeId) ? metadata.activeId : items[0]?.id ?? null,
      selectedIds: metadata.selectedIds.filter(id => items.some(item => item.id === id)),
      scope: metadata.scope === 'current' || metadata.scope === 'selected' ? metadata.scope : 'all',
      sources, logos };
  } catch (error) {
    sources.forEach(source => { if (source.url.startsWith('blob:')) URL.revokeObjectURL(source.url); });
    logos.forEach(logo => URL.revokeObjectURL(logo.url));
    throw error;
  }
}
