import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';
import { Copy, Download, ImagePlus, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import { ImageWorkbenchHeader, ImageWorkbenchPanels, type WorkbenchPanel } from '@/components/image-workbench/ImageWorkbench';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { createThumbnailPreview, getImageDimensions } from '@/pages/compress/services';
import { downloadExportFiles, type ImageExportFile } from '@/utils/image-export';
import { releaseLargeImage } from '@/utils/large-image';
import { formatExportBytes, useExportSizeEstimate } from '@/utils/use-export-size-estimate';
import {
  clamp, DEFAULT_RECIPE, getGeometry, normalizeCrop, resolveRecipe,
  transformCropForRotation, type CropRect, type Recipe, type WorkbenchItem,
} from './model';
import { renderFull, renderPreview } from './render';
import { restoreWorkbenchSession, saveWorkbenchFiles, saveWorkbenchMetadata,
  type LogoResource, type SourceResource } from './session';

type Preview = Awaited<ReturnType<typeof renderPreview>>;
type Scope = 'all' | 'current' | 'selected';
type DragState = { mode: 'move' | 'new' | 'nw' | 'ne' | 'sw' | 'se'; x: number; y: number; box: CropRect };

const fieldClass = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const labelClass = 'space-y-1 text-xs font-medium text-foreground';
const releasePreview = (preview: Preview | null) => {
  if (!preview) return;
  URL.revokeObjectURL(preview.rotatedUrl);
  URL.revokeObjectURL(preview.finalUrl);
};

export default function BatchWorkbenchPage() {
  const [items, setItems] = useState<WorkbenchItem[]>([]);
  const [defaults, setDefaults] = useState<Recipe>(DEFAULT_RECIPE);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [scope, setScope] = useState<Scope>('all');
  const [panel, setPanel] = useState<WorkbenchPanel>('editor');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewSourceId, setPreviewSourceId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [hydrated, setHydrated] = useState(false);
  const [fileRevision, setFileRevision] = useState(0);
  const sourceResources = useRef<SourceResource[]>([]);
  const watermarkUrls = useRef<LogoResource[]>([]);
  const previewRef = useRef<Preview | null>(null);
  const sessionSaveRef = useRef<Promise<void>>(Promise.resolve());
  const savedFileRevision = useRef(0);
  const cropDrag = useRef<DragState | null>(null);
  const watermarkDrag = useRef(false);

  const active = items.find(item => item.id === activeId) ?? items[0] ?? null;
  const activeRecipe = useMemo(() => resolveRecipe(defaults, active?.overrides ?? {}), [defaults, active]);
  const editRecipe = scope === 'all' ? defaults : activeRecipe;
  const visiblePreview = previewSourceId === active?.id ? preview : null;
  const geometry = active ? getGeometry(active.width, active.height, activeRecipe) : null;
  const estimatedBytes = useExportSizeEstimate(visiblePreview?.finalUrl, geometry?.outputWidth ?? 0,
    geometry?.outputHeight ?? 0, null, geometry?.outputWidth ?? 0, geometry?.outputHeight ?? 0,
    activeRecipe.quality, `image/${activeRecipe.format}`);

  useEffect(() => {
    if (scope === 'current' && !active) setScope('all');
    if (scope === 'selected' && !selectedIds.length) setScope(active ? 'current' : 'all');
  }, [scope, active, selectedIds.length]);

  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);
  useEffect(() => () => {
    releasePreview(previewRef.current);
    sourceResources.current.forEach(({ file, url }) => {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url);
      void releaseLargeImage(file);
    });
    watermarkUrls.current.forEach(logo => URL.revokeObjectURL(logo.url));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void restoreWorkbenchSession().then(restored => {
      if (!restored) return;
      if (cancelled) {
        restored.sources.forEach(source => { if (source.url.startsWith('blob:')) URL.revokeObjectURL(source.url); });
        restored.logos.forEach(logo => URL.revokeObjectURL(logo.url));
        return;
      }
      sourceResources.current = restored.sources;
      watermarkUrls.current = restored.logos;
      setItems(restored.items);
      setDefaults(restored.defaults);
      setActiveId(restored.activeId);
      setSelectedIds(restored.selectedIds);
      setScope(restored.items.length ? restored.scope : 'all');
    }).catch(error => console.warn('恢复工作台会话失败', error))
      .finally(() => { if (!cancelled) setHydrated(true); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      const sources = [...sourceResources.current];
      const logos = [...watermarkUrls.current];
      sessionSaveRef.current = sessionSaveRef.current.then(async () => {
        if (fileRevision !== savedFileRevision.current) {
          await saveWorkbenchFiles(sources, logos);
          savedFileRevision.current = fileRevision;
        }
        saveWorkbenchMetadata({ items, defaults, activeId, selectedIds, scope, sources, logos });
      }).catch(error => console.warn('保存工作台会话失败', error));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [hydrated, items, defaults, activeId, selectedIds, scope, fileRevision]);

  useEffect(() => {
    if (!active) { setPreview(previous => { releasePreview(previous); return null; }); return; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderPreview(active, activeRecipe).then(result => {
        if (cancelled) { releasePreview(result); return; }
        setPreview(previous => { releasePreview(previous); return result; });
        setPreviewSourceId(active.id);
        setPreviewError('');
      }).catch(error => { if (!cancelled) setPreviewError(error instanceof Error ? error.message : '预览失败'); });
    }, 130);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [active, activeRecipe]);

  const appendFiles = useCallback(async (files: File[]) => {
    if (!hydrated) return;
    const added: WorkbenchItem[] = [];
    for (const file of files) {
      try {
        const dimensions = await getImageDimensions(file);
        const previewUrl = await createThumbnailPreview(file);
        sourceResources.current.push({ file, url: previewUrl });
        added.push({ id: crypto.randomUUID(), version: 1, file, previewUrl,
          width: dimensions.width, height: dimensions.height, overrides: {}, status: 'ready' });
      } catch (error) {
        toast.error(`${file.name}：${error instanceof Error ? error.message : '无法读取图片'}`);
      }
    }
    if (added.length) {
      setItems(previous => [...previous, ...added]);
      setActiveId(previous => previous ?? added[0].id);
      setFileRevision(previous => previous + 1);
      toast.success(`已添加 ${added.length} 张图片`);
    }
  }, [hydrated]);

  const onDrop = useCallback((files: File[]) => { void appendFiles(files); }, [appendFiles]);
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop, noClick: true, multiple: true,
    accept: { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'],
      'image/webp': ['.webp'], 'image/tiff': ['.tif', '.tiff'] },
  });

  const targets = scope === 'selected' ? selectedIds : scope === 'current' ? active ? [active.id] : [] : [];
  const patchRecipe = <K extends keyof Recipe>(key: K, value: Recipe[K]) => {
    if (scope === 'all') {
      setDefaults(previous => ({ ...previous, [key]: value }));
    } else {
      const targetSet = new Set(targets);
      setItems(previous => previous.map(item => targetSet.has(item.id)
        ? { ...item, overrides: { ...item.overrides, [key]: value } } : item));
    }
  };
  const restoreField = (key: keyof Recipe) => {
    const targetSet = new Set(targets);
    setItems(previous => previous.map(item => {
      if (!targetSet.has(item.id)) return item;
      const overrides = { ...item.overrides };
      delete overrides[key];
      return { ...item, overrides };
    }));
  };
  const changeRotation = (degrees: number) => {
    const angle = clamp(Math.round(degrees), -180, 180);
    if (scope === 'all') {
      setItems(previous => previous.map(item => {
        if (item.overrides.rotation !== undefined || !item.overrides.cropRect) return item;
        return { ...item, overrides: { ...item.overrides, cropRect: transformCropForRotation(
          item.overrides.cropRect, item.width, item.height, defaults.rotation, angle) } };
      }));
      setDefaults(previous => ({ ...previous, rotation: angle }));
      return;
    }
    const targetSet = new Set(targets);
    setItems(previous => previous.map(item => {
      if (!targetSet.has(item.id)) return item;
      const current = resolveRecipe(defaults, item.overrides);
      return { ...item, overrides: { ...item.overrides, rotation: angle,
        ...(item.overrides.cropRect ? { cropRect: transformCropForRotation(item.overrides.cropRect,
          item.width, item.height, current.rotation, angle) } : {}) } };
    }));
  };

  const setActiveCrop = (rect: CropRect) => {
    if (!active) return;
    setItems(previous => previous.map(item => item.id === active.id
      ? { ...item, overrides: { ...item.overrides, cropRect: normalizeCrop(rect) } } : item));
  };
  const resetActiveCrop = () => {
    if (!active) return;
    setItems(previous => previous.map(item => {
      if (item.id !== active.id) return item;
      const overrides = { ...item.overrides };
      delete overrides.cropRect;
      return { ...item, overrides };
    }));
  };

  const pointIn = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1) };
  };
  const beginCrop = (event: PointerEvent<HTMLDivElement>) => {
    if (!active || !geometry) return;
    const point = pointIn(event);
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>('[data-crop-handle]')?.dataset.cropHandle as DragState['mode'] | undefined;
    const mode = handle ?? (target.closest('[data-crop-box]') ? 'move' : 'new');
    cropDrag.current = { mode, x: point.x, y: point.y, box: geometry.crop };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const moveCrop = (event: PointerEvent<HTMLDivElement>) => {
    const drag = cropDrag.current;
    if (!drag) return;
    const point = pointIn(event);
    const dx = point.x - drag.x;
    const dy = point.y - drag.y;
    if (drag.mode === 'move') {
      setActiveCrop({ ...drag.box, x: clamp(drag.box.x + dx, 0, 1 - drag.box.w),
        y: clamp(drag.box.y + dy, 0, 1 - drag.box.h) });
      return;
    }
    const anchorX = drag.mode === 'new' ? drag.x : drag.mode.includes('w')
      ? drag.box.x + drag.box.w : drag.box.x;
    const anchorY = drag.mode === 'new' ? drag.y : drag.mode.startsWith('n')
      ? drag.box.y + drag.box.h : drag.box.y;
    let width = Math.max(0.01, Math.abs(point.x - anchorX));
    let height = Math.max(0.01, Math.abs(point.y - anchorY));
    if (activeRecipe.cropMode !== 'original' && geometry) {
      const aspect = activeRecipe.cropMode === 'fixed'
        ? activeRecipe.fixedWidth / Math.max(1, activeRecipe.fixedHeight)
        : activeRecipe.ratio;
      const normalizedAspect = aspect * geometry.rotatedHeight / geometry.rotatedWidth;
      if (width / height > normalizedAspect) height = width / normalizedAspect;
      else width = height * normalizedAspect;
    }
    const signX = point.x >= anchorX ? 1 : -1;
    const signY = point.y >= anchorY ? 1 : -1;
    const maxWidth = signX > 0 ? 1 - anchorX : anchorX;
    const maxHeight = signY > 0 ? 1 - anchorY : anchorY;
    const fit = Math.min(1, maxWidth / width, maxHeight / height);
    width *= fit;
    height *= fit;
    setActiveCrop({ x: signX > 0 ? anchorX : anchorX - width,
      y: signY > 0 ? anchorY : anchorY - height, w: width, h: height });
  };

  const removeItem = (id: string) => {
    const target = items.find(item => item.id === id);
    if (!target) return;
    const remaining = items.filter(item => item.id !== id);
    setItems(remaining);
    setSelectedIds(previous => previous.filter(value => value !== id));
    if (activeId === id) setActiveId(remaining[0]?.id ?? null);
    if (!remaining.some(item => item.file === target.file)) {
      sourceResources.current = sourceResources.current.filter(resource => resource.file !== target.file);
      if (target.previewUrl.startsWith('blob:')) URL.revokeObjectURL(target.previewUrl);
      void releaseLargeImage(target.file);
      setFileRevision(previous => previous + 1);
    }
  };
  const duplicateActive = () => {
    if (!active) return;
    const version = Math.max(...items.filter(item => item.file === active.file).map(item => item.version)) + 1;
    const copy = { ...active, id: crypto.randomUUID(), version,
      overrides: { ...activeRecipe }, actualBytes: undefined, status: 'ready' as const, error: undefined };
    setItems(previous => [...previous, copy]);
    setActiveId(copy.id);
  };

  const exportItems = async (requested: WorkbenchItem[], mode: 'zip' | 'files') => {
    if (!requested.length || exporting) return;
    setExporting(true);
    setProgress({ done: 0, total: requested.length });
    const snapshots = requested.map(item => ({ item, recipe: resolveRecipe(defaults, item.overrides) }));
    const results: ImageExportFile[] = [];
    const failed: string[] = [];
    try {
      for (const [index, { item, recipe }] of snapshots.entries()) {
        try {
          const result = await renderFull(item, recipe);
          results.push(result);
          setItems(previous => previous.map(candidate => candidate.id === item.id
            ? { ...candidate, actualBytes: result.data.size, status: 'ready', error: undefined } : candidate));
        } catch (error) {
          const message = error instanceof Error ? error.message : '处理失败';
          failed.push(`${item.file.name}: ${message}`);
          setItems(previous => previous.map(candidate => candidate.id === item.id
            ? { ...candidate, status: 'error', error: message } : candidate));
        }
        setProgress({ done: index + 1, total: snapshots.length });
      }
      if (results.length) await downloadExportFiles(results, { mode,
        archiveName: `photo-workbench-${Date.now()}.zip`, singleFileAsFile: true });
      if (failed.length) toast.warning(`已导出 ${results.length} 张，失败 ${failed.length} 张`,
        { description: failed.slice(0, 3).join('；') });
      else toast.success(`已导出 ${results.length} 张图片`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : '下载失败');
    } finally {
      setExporting(false);
    }
  };

  const uploadLogo = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    watermarkUrls.current.push({ file, url });
    setFileRevision(previous => previous + 1);
    patchRecipe('watermarkImageUrl', url);
    patchRecipe('watermarkMode', 'image');
  };

  const scopeControl = <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 text-xs" role="group" aria-label="设置范围">
    {([['all', '批量默认'], ['current', '当前图片'], ['selected', `已选 ${selectedIds.length}`]] as const).map(([value, label]) =>
      <button key={value} type="button" aria-pressed={scope === value} onClick={() => setScope(value)}
        disabled={value === 'current' && !active || value === 'selected' && !selectedIds.length}
        className={`rounded-md px-1 py-2 ${scope === value ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground'}`}>{label}</button>)}
  </div>;

  const fieldSource = (key: keyof Recipe) => scope !== 'all' && items.some(item =>
    targets.includes(item.id) && item.overrides[key] !== undefined);
  const fieldReset = (key: keyof Recipe) => scope !== 'all' && fieldSource(key)
    ? <button type="button" className="text-[11px] text-primary underline" onClick={() => restoreField(key)}>恢复批量</button> : null;

  return <div {...getRootProps()} className={`flex h-screen flex-col gap-3 overflow-hidden bg-muted/20 p-3 ${isDragActive ? 'ring-4 ring-inset ring-primary/40' : ''}`}>
    <input {...getInputProps()} />
    <ImageWorkbenchHeader title="图片工作台" description="批量设置，逐张修正；从原图一次完成旋转、裁切和水印。"
      actions={<><Button variant="outline" size="sm" onClick={open} disabled={!hydrated}><ImagePlus className="mr-1 h-4 w-4"/>添加图片</Button>
        <Button size="sm" disabled={!items.length || exporting} onClick={() => void exportItems(items, 'zip')}>
          <Download className="mr-1 h-4 w-4"/>{exporting ? `${progress.done}/${progress.total}` : '导出全部 ZIP'}</Button></>} />
    {isDragActive && <div className="rounded-lg border-2 border-dashed border-primary bg-primary/10 p-3 text-center text-sm">松开以添加图片</div>}
    <ImageWorkbenchPanels activePanel={panel} onPanelChange={setPanel} imageCount={items.length}
      images={<Card className="flex min-h-0 flex-1 flex-col"><CardHeader className="pb-2"><CardTitle className="text-base">图片与版本</CardTitle></CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          {!items.length && <button type="button" onClick={open} disabled={!hydrated} className="rounded-lg border border-dashed p-7 text-center text-sm text-muted-foreground">{hydrated ? '拖入图片，或点击添加图片' : '正在恢复工作台…'}</button>}
          {items.map(item => <div key={item.id} className={`flex items-center gap-2 rounded-lg border p-1.5 ${item.id === active?.id ? 'border-primary bg-primary/5' : 'border-border'}`}>
            <input type="checkbox" aria-label={`选择 ${item.file.name} 版本 ${item.version}`} checked={selectedIds.includes(item.id)}
              onChange={event => setSelectedIds(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id))}/>
            <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => { setActiveId(item.id); setPanel('editor'); }}>
              <img src={item.previewUrl} alt="" className="h-12 w-12 shrink-0 rounded object-contain"/>
              <span className="min-w-0 text-xs"><span className="block truncate font-medium" title={item.file.name}>{item.file.name}{item.version > 1 ? ` · v${item.version}` : ''}</span>
                <span className="text-muted-foreground">{item.width} × {item.height} · {Object.keys(item.overrides).length ? '单独调整' : '沿用批量'}</span>
                {item.error && <span className="block truncate text-destructive" title={item.error}>{item.error}</span>}</span>
            </button>
            <button type="button" aria-label={`移除 ${item.file.name} 版本 ${item.version}`} onClick={() => removeItem(item.id)}><Trash2 className="h-4 w-4"/></button>
          </div>)}
          {active && <Button variant="outline" size="sm" onClick={duplicateActive}><Copy className="mr-1 h-4 w-4"/>复制当前版本</Button>}
        </CardContent></Card>}
      editor={<Card className="flex min-h-0 flex-1 flex-col"><CardHeader className="flex flex-row items-center justify-between gap-2 pb-2"><CardTitle className="truncate text-base">{active ? `${active.file.name}${active.version > 1 ? ` · v${active.version}` : ''}` : '预览'}</CardTitle>
        <div className="flex gap-1"><Button variant="outline" size="sm" disabled={!active || exporting} onClick={() => active && void exportItems([active], 'files')}>导出当前</Button>
          <Button variant="outline" size="sm" disabled={!selectedIds.length || exporting} onClick={() => void exportItems(items.filter(item => selectedIds.includes(item.id)), 'files')}>导出已选</Button></div></CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
          {!active && <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">先添加图片</div>}
          {active && geometry && <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>左侧拖动裁切框，右侧查看成片并拖动水印点</span>
              <button type="button" className="text-primary underline" onClick={resetActiveCrop}>恢复默认裁切</button></div>
            <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-2">
              <div className="flex min-h-[240px] flex-col rounded-lg border bg-black/80 p-2"><div className="mb-1 text-xs text-white/80">旋转后原图 · 拖动或新建裁切框</div>
                <div className="flex flex-1 items-center justify-center overflow-hidden">
                  {visiblePreview?.rotatedUrl && <div className="relative inline-block max-h-full max-w-full touch-none select-none" onPointerDown={beginCrop} onPointerMove={moveCrop}
                    onPointerUp={() => { cropDrag.current = null; }} onPointerCancel={() => { cropDrag.current = null; }}>
                    <img src={visiblePreview.rotatedUrl} alt="旋转后原图" draggable={false} className="block max-h-[55vh] max-w-full object-contain"/>
                    <div data-crop-box className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.42)]"
                      style={{ left: `${geometry.crop.x * 100}%`, top: `${geometry.crop.y * 100}%`,
                        width: `${geometry.crop.w * 100}%`, height: `${geometry.crop.h * 100}%` }}>
                      {(['nw', 'ne', 'sw', 'se'] as const).map(handle => <span key={handle} data-crop-handle={handle}
                        className={`absolute h-3 w-3 rounded-full border border-primary bg-white ${handle.includes('w') ? '-left-1.5' : '-right-1.5'} ${handle.startsWith('n') ? '-top-1.5' : '-bottom-1.5'}`}/>)}
                    </div>
                  </div>}
                </div>
              </div>
              <div className="flex min-h-[240px] flex-col rounded-lg border bg-black/80 p-2"><div className="mb-1 text-xs text-white/80">最终成片</div>
                <div className="flex flex-1 items-center justify-center overflow-hidden">
                  {visiblePreview?.finalUrl && <div className="relative inline-block max-h-full max-w-full touch-none" onPointerDown={event => {
                    if (!(event.target as HTMLElement).closest('[data-watermark-point]')) return;
                    watermarkDrag.current = true; event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault();
                  }} onPointerMove={event => { if (!watermarkDrag.current) return; const point = pointIn(event);
                    if (activeRecipe.watermarkEnabled) {
                      setItems(previous => previous.map(item => item.id === active.id ? { ...item,
                        overrides: { ...item.overrides, watermarkX: point.x, watermarkY: point.y } } : item));
                    }
                  }} onPointerUp={() => { watermarkDrag.current = false; }} onPointerCancel={() => { watermarkDrag.current = false; }}>
                    <img src={visiblePreview.finalUrl} alt="最终成片预览" draggable={false} className="block max-h-[55vh] max-w-full object-contain"/>
                    {activeRecipe.watermarkEnabled && <span data-watermark-point className="absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-move items-center justify-center rounded-full border-2 border-white bg-primary text-[9px] text-white shadow" style={{ left: `${activeRecipe.watermarkX * 100}%`, top: `${activeRecipe.watermarkY * 100}%` }}>移</span>}
                  </div>}
                </div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground" role="status">输出 {geometry.outputWidth} × {geometry.outputHeight} px · 预计 {formatExportBytes(estimatedBytes)}{active.actualBytes ? ` · 上次实际 ${formatExportBytes(active.actualBytes)}` : ''}</p>
            {previewError && <p className="text-xs text-destructive">{previewError}</p>}
          </>}
        </CardContent></Card>}
      settings={<Card className="flex min-h-0 flex-1 flex-col"><CardHeader className="pb-2"><CardTitle className="text-base">规则与导出</CardTitle></CardHeader>
        <CardContent className="min-h-0 space-y-4 overflow-y-auto pb-6">
          {scopeControl}
          <p className="text-xs text-muted-foreground">批量默认只更新未单独调整的字段；当前与已选设置写入逐张覆盖。</p>
          <section className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">旋转</h3>
            <div className="grid grid-cols-4 gap-1">{([0, 90, -90, 180] as const).map(angle => <Button key={angle} size="sm" variant={editRecipe.rotation === angle ? 'default' : 'outline'}
              onClick={() => changeRotation(angle)} disabled={scope !== 'all' && !targets.length} title={`${angle}°`}>
              {angle === 90 ? <RotateCw className="h-3 w-3"/> : angle === -90 ? <RotateCcw className="h-3 w-3"/> : `${angle}°`}</Button>)}</div>
            <label className={labelClass}>自定义角度
              <Input type="number" min={-180} max={180} value={editRecipe.rotation} onChange={event => changeRotation(Number(event.target.value))} disabled={scope !== 'all' && !targets.length}/></label>
            {fieldReset('rotation')}
          </section>
          <section className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">裁切</h3>
            <label className={labelClass}>裁切模式
              <select className={fieldClass} value={editRecipe.cropMode} onChange={event => patchRecipe('cropMode', event.target.value as Recipe['cropMode'])}>
                <option value="original">保留完整画面／自由裁切</option><option value="ratio">按比例居中</option><option value="fixed">固定输出像素</option>
              </select></label>{fieldReset('cropMode')}
            {editRecipe.cropMode === 'ratio' && <label className={labelClass}>比例
              <select className={fieldClass} value={String(editRecipe.ratio)} onChange={event => patchRecipe('ratio', Number(event.target.value))}>
                {[['1:1', 1], ['4:3', 4 / 3], ['3:4', 3 / 4], ['16:9', 16 / 9], ['9:16', 9 / 16]].map(([label, value]) => <option key={label} value={value}>{label}</option>)}
              </select></label>}{editRecipe.cropMode === 'ratio' && fieldReset('ratio')}
            {editRecipe.cropMode === 'fixed' && <div className="grid grid-cols-2 gap-2">
              <div><label className={labelClass}>宽度<Input type="number" min={1} value={editRecipe.fixedWidth} onChange={event => patchRecipe('fixedWidth', Number(event.target.value))}/></label>{fieldReset('fixedWidth')}</div>
              <div><label className={labelClass}>高度<Input type="number" min={1} value={editRecipe.fixedHeight} onChange={event => patchRecipe('fixedHeight', Number(event.target.value))}/></label>{fieldReset('fixedHeight')}</div>
            </div>}
          </section>
          <section className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">水印</h3>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={editRecipe.watermarkEnabled} onChange={event => patchRecipe('watermarkEnabled', event.target.checked)}/>启用水印</label>{fieldReset('watermarkEnabled')}
            {editRecipe.watermarkEnabled && <>
              <label className={labelClass}>类型<select className={fieldClass} value={editRecipe.watermarkMode} onChange={event => patchRecipe('watermarkMode', event.target.value as Recipe['watermarkMode'])}>
                <option value="text">文字</option><option value="image">图片</option></select></label>{fieldReset('watermarkMode')}
              {editRecipe.watermarkMode === 'text'
                ? <div><label className={labelClass}>文字<textarea className={`${fieldClass} min-h-16 py-2`} value={editRecipe.watermarkText} onChange={event => patchRecipe('watermarkText', event.target.value)} placeholder="填写署名或作品信息"/></label>{fieldReset('watermarkText')}</div>
                : <div><label className={labelClass}>水印图片<input type="file" accept="image/png,image/webp,image/jpeg" className="block w-full text-xs" onChange={event => uploadLogo(event.target.files)}/></label>{fieldReset('watermarkImageUrl')}</div>}
              {editRecipe.watermarkMode === 'text' && <div><label className={labelClass}>颜色<Input type="color" value={editRecipe.watermarkColor} onChange={event => patchRecipe('watermarkColor', event.target.value)}/></label>{fieldReset('watermarkColor')}</div>}
              <div><label className={labelClass}>透明度 {Math.round(editRecipe.watermarkOpacity * 100)}%<input className="w-full" type="range" min={0} max={1} step={0.01} value={editRecipe.watermarkOpacity} onChange={event => patchRecipe('watermarkOpacity', Number(event.target.value))}/></label>{fieldReset('watermarkOpacity')}</div>
              <div><label className={labelClass}>大小 {Math.round(editRecipe.watermarkSize * 100)}%<input className="w-full" type="range" min={0.01} max={0.15} step={0.005} value={editRecipe.watermarkSize} onChange={event => patchRecipe('watermarkSize', Number(event.target.value))}/></label>{fieldReset('watermarkSize')}</div>
            </>}
          </section>
          <section className="space-y-2 border-t pt-3"><h3 className="text-sm font-semibold">输出</h3>
            <label className={labelClass}>格式<select className={fieldClass} value={editRecipe.format} onChange={event => patchRecipe('format', event.target.value as Recipe['format'])}>
              <option value="jpeg">JPEG</option><option value="webp">WebP</option><option value="png">PNG 无损</option></select></label>{fieldReset('format')}
            {editRecipe.format !== 'png' && <div><label className={labelClass}>图片质量 {Math.round(editRecipe.quality * 100)}%<input className="w-full" type="range" min={0.1} max={1} step={0.01} value={editRecipe.quality} onChange={event => patchRecipe('quality', Number(event.target.value))}/></label>{fieldReset('quality')}</div>}
            {geometry && <p className="text-xs text-muted-foreground">当前图片：{geometry.outputWidth} × {geometry.outputHeight} px · 约 {formatExportBytes(estimatedBytes)}</p>}
            <p className="text-[11px] text-muted-foreground">大小为估算；导出后显示实际值。输出不覆盖原文件。</p>
          </section>
          <div className="flex gap-2"><Button className="flex-1" disabled={!items.length || exporting} onClick={() => void exportItems(items, 'zip')}>导出全部 ZIP</Button>
            <Button variant="outline" disabled={!selectedIds.length || exporting} onClick={() => void exportItems(items.filter(item => selectedIds.includes(item.id)), 'zip')}>已选 ZIP</Button></div>
        </CardContent></Card>}
    />
  </div>;
}
