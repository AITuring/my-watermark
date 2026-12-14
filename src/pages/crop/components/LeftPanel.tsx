import { Button, buttonVariants } from "@/components/ui/button";
import PanelCard from "@/components/PanelCard";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowUpDown, Check, Crop, ImagePlus, Images, RotateCcw, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { ratioOptions, type CropImage, type CropMode } from "../types";
import type { CropBatchFailure } from "../hooks/useCropExports";
import { formatExportBytes } from "@/utils/use-export-size-estimate";

type LeftPanelProps = {
    className?: string;
    images: CropImage[];
    activeId: string | null;
    mode: CropMode;
    targetWidth: number;
    targetHeight: number;
    exportQuality: number;
    onExportQualityChange: (value: number) => void;
    outputSize: { outputW: number; outputH: number } | null;
    estimatedBytes: number | null;
    ratioPreset: string;
    customRatioW: number;
    customRatioH: number;
    onModeChange: (value: CropMode) => void;
    onTargetWidthChange: (value: number) => void;
    onTargetHeightChange: (value: number) => void;
    onRatioPresetChange: (value: string) => void;
    onCustomRatioWChange: (value: number) => void;
    onCustomRatioHChange: (value: number) => void;
    onUpload: (event: ChangeEvent<HTMLInputElement>) => void;
    onResetAllCrop: () => void;
    onClearAllImages: () => void;
    onRemoveSelectedImages: () => void;
    onSelectImage: (id: string) => void;
    onRemoveImage: (id: string) => void;
    onSwapAspect: () => void;
    selectedImageIds: string[];
    onToggleImage: (id: string) => void;
    onToggleAllImages: (ids: string[]) => void;
    onBatchCrop: () => void;
    onApplyRuleToSelected: () => void;
    batchProgress: { completed: number; total: number; currentName: string; failed: number } | null;
    batchFailures: CropBatchFailure[];
    onCancelBatch: () => void;
    onRetryFailed: () => void;
};

export default function LeftPanel({
    className = "",
    images,
    activeId,
    mode,
    targetWidth,
    targetHeight,
    exportQuality,
    onExportQualityChange,
    outputSize,
    estimatedBytes,
    ratioPreset,
    customRatioW,
    customRatioH,
    onModeChange,
    onTargetWidthChange,
    onTargetHeightChange,
    onRatioPresetChange,
    onCustomRatioWChange,
    onCustomRatioHChange,
    onUpload,
    onResetAllCrop,
    onClearAllImages,
    onRemoveSelectedImages,
    onSelectImage,
    onRemoveImage,
    onSwapAspect,
    selectedImageIds,
    onToggleImage,
    onToggleAllImages,
    onBatchCrop,
    onApplyRuleToSelected,
    batchProgress,
    batchFailures,
    onCancelBatch,
    onRetryFailed,
}: LeftPanelProps) {
    const [imageQuery, setImageQuery] = useState("");
    const filteredImages = useMemo(() => {
        const query = imageQuery.trim().toLowerCase();
        if (!query) return images;
        return images.filter((item) => item.name.toLowerCase().includes(query));
    }, [imageQuery, images]);
    const allVisibleImagesSelected =
        filteredImages.length > 0 && filteredImages.every((item) => selectedImageIds.includes(item.id));

    useEffect(() => {
        if (!images.length && imageQuery) setImageQuery("");
    }, [imageQuery, images.length]);

    return (
        <PanelCard
            title="素材"
            icon={<Images className="h-4 w-4" />}
            count={`${images.length} 张`}
            className={`flex h-full min-h-0 flex-col rounded-lg border-border/60 bg-background/90 shadow-sm ${className}`}
            headerClassName="px-4 py-3"
            titleClassName="text-base"
            contentClassName="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-0"
        >
            <div className="space-y-2">
                <label className={buttonVariants({ className: "w-full cursor-pointer" })}>
                    <ImagePlus className="h-4 w-4" />
                    添加图片
                    <input className="hidden" type="file" accept="image/*" multiple onChange={onUpload} />
                </label>
                <p className="m-0 text-center text-[11px] text-muted-foreground">也可以拖入或粘贴图片</p>
                <div className="flex items-center gap-1">
                    <Button type="button" variant="ghost" size="sm" className="h-8 flex-1 px-2" onClick={onResetAllCrop} disabled={!images.length}>
                        <RotateCcw className="mr-1.5 h-3.5 w-3.5" />重置取景
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="h-8 flex-1 px-2" onClick={onClearAllImages} disabled={!images.length}>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />清空
                    </Button>
                </div>
            </div>

            <div className="space-y-2 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5">
                <label htmlFor="crop-export-quality" className="flex justify-between text-xs font-medium">
                    <span>导出质量 · JPEG</span><output>{Math.round(exportQuality * 100)}%</output>
                </label>
                <input id="crop-export-quality" className="w-full accent-primary" type="range" min="0.1" max="1" step="0.01"
                    value={exportQuality} onChange={event => onExportQualityChange(Number(event.target.value))} />
                {outputSize && <p className="text-xs text-muted-foreground" role="status">
                    导出 {outputSize.outputW} × {outputSize.outputH} px · 约 {formatExportBytes(estimatedBytes)}
                </p>}
                <p className="text-[11px] text-muted-foreground">大小为当前图片估算；画质仅作用于此后导出或暂存的图片。</p>
            </div>
            <details className="group rounded-md border border-border/60 bg-muted/20" open={mode !== "ratio"}>
                <summary className="cursor-pointer list-none px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2"><Crop className="h-4 w-4" />裁切方式</span>
                        <span className="text-xs font-normal text-muted-foreground">{mode === "fixed" ? "固定尺寸" : mode === "free" ? "自由" : ratioPreset}</span>
                    </span>
                </summary>
                <div className="space-y-2 border-t border-border/60 px-3 pb-3 pt-2.5">
                    <Select value={mode} onValueChange={(value) => onModeChange(value as CropMode)}>
                        <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="fixed">固定像素导出</SelectItem>
                            <SelectItem value="ratio">按比例选区导出</SelectItem>
                            <SelectItem value="free">自由裁切导出</SelectItem>
                        </SelectContent>
                    </Select>
                    {mode === "fixed" ? (
                        <div className="flex items-center gap-2">
                            <div className="grid flex-1 grid-cols-2 gap-2">
                                <Input aria-label="输出宽度" type="number" value={targetWidth} min={1} onChange={(e) => onTargetWidthChange(Number(e.target.value || 1))} />
                                <Input aria-label="输出高度" type="number" value={targetHeight} min={1} onChange={(e) => onTargetHeightChange(Number(e.target.value || 1))} />
                            </div>
                            <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={onSwapAspect} title="切换宽高比例"><ArrowUpDown className="h-4 w-4" /></Button>
                        </div>
                    ) : mode === "ratio" ? (
                        <div className="space-y-2">
                            <div className="flex items-center gap-2">
                                <Select value={ratioPreset} onValueChange={onRatioPresetChange}>
                                    <SelectTrigger className="h-9 flex-1"><SelectValue /></SelectTrigger>
                                    <SelectContent>{ratioOptions.map((item) => <SelectItem key={item.label} value={item.label}>{item.label}</SelectItem>)}</SelectContent>
                                </Select>
                                <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={onSwapAspect} title="切换宽高比例"><ArrowUpDown className="h-4 w-4" /></Button>
                            </div>
                            {ratioPreset === "自定义" && <div className="grid grid-cols-2 gap-2"><Input aria-label="自定义比例宽" type="number" value={customRatioW} min={1} onChange={(e) => onCustomRatioWChange(Number(e.target.value || 1))} /><Input aria-label="自定义比例高" type="number" value={customRatioH} min={1} onChange={(e) => onCustomRatioHChange(Number(e.target.value || 1))} /></div>}
                        </div>
                    ) : <p className="m-0 rounded bg-background px-3 py-2 text-xs text-muted-foreground">按当前选区的原始像素导出。</p>}
                    <Button type="button" variant="outline" className="h-9 w-full" onClick={onApplyRuleToSelected} disabled={!selectedImageIds.length}>应用到选中图片{selectedImageIds.length ? ` · ${selectedImageIds.length}` : ""}</Button>
                </div>
            </details>

            <div className="flex min-h-0 flex-1 flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-medium"><Images className="h-4 w-4" />原图</div>
                    <div className="flex items-center gap-1">
                        <span className="text-[11px] text-muted-foreground">已选 {selectedImageIds.length}</span>
                        <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => onToggleAllImages(filteredImages.map((item) => item.id))} disabled={!filteredImages.length}>{allVisibleImagesSelected ? "取消全选" : "全选"}</Button>
                    </div>
                </div>
                {images.length > 5 && <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><Input value={imageQuery} onChange={(event) => setImageQuery(event.target.value)} placeholder="搜索文件名" aria-label="搜索原图名称" className="h-8 pl-8 text-xs" /></div>}
                <div className="min-h-0 flex-1 space-y-1.5 overflow-auto pr-1">
                    {filteredImages.length ? filteredImages.map((item) => {
                        const selected = selectedImageIds.includes(item.id);
                        return <div key={item.id} className={`flex items-center gap-2 rounded-md border px-1.5 py-1.5 transition ${activeId === item.id ? "border-primary bg-primary/5" : "border-transparent hover:border-border/60 hover:bg-muted/30"}`}>
                            <button type="button" role="checkbox" aria-checked={selected} aria-label={`选择 ${item.name}`} className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`} onClick={() => onToggleImage(item.id)}>{selected && <Check className="h-3 w-3" />}</button>
                            <button type="button" onClick={() => onSelectImage(item.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                                <img src={item.previewUrl} alt={item.name} className="h-10 w-10 shrink-0 rounded bg-black/5 object-cover" />
                                <span className="min-w-0"><span className="block truncate text-xs">{item.name}</span><span className="block text-[10px] text-muted-foreground">{item.width} × {item.height}</span></span>
                            </button>
                            <Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-muted-foreground" onClick={() => onRemoveImage(item.id)} aria-label={`删除 ${item.name}`} title="删除"><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>;
                    }) : images.length ? <div className="rounded-md border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">没有匹配的原图</div> : <div className="rounded-md border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">先添加图片，再从这里选择要裁切的图片。</div>}
                </div>
                {selectedImageIds.length > 0 && <Button type="button" variant="ghost" size="sm" className="h-8 w-full text-destructive hover:text-destructive" onClick={onRemoveSelectedImages}><Trash2 className="mr-1.5 h-3.5 w-3.5" />删除选中 · {selectedImageIds.length}</Button>}
                {batchProgress && <div className="space-y-1.5 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground"><div className="flex items-center justify-between gap-2"><span className="min-w-0 truncate">正在裁切：{batchProgress.currentName}</span><span className="tabular-nums">{batchProgress.completed}/{batchProgress.total} · 失败 {batchProgress.failed}</span></div><Progress value={batchProgress.total ? (batchProgress.completed / batchProgress.total) * 100 : 0} className="h-1.5" /><Button type="button" variant="outline" size="sm" className="mt-1.5 h-7 w-full" onClick={onCancelBatch}>取消批量裁切</Button></div>}
                {batchFailures.length > 0 && !batchProgress && <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs"><div className="flex items-center justify-between gap-2"><span>失败 {batchFailures.length} 项</span><Button type="button" variant="outline" size="sm" className="h-7" onClick={onRetryFailed}>重试</Button></div><div className="space-y-1 text-muted-foreground">{batchFailures.map((item) => <div key={item.image.id} className="truncate">{item.image.name}：{item.message}</div>)}</div></div>}
                <Button type="button" className="h-9" onClick={onBatchCrop} disabled={!selectedImageIds.length || Boolean(batchProgress)}>{batchProgress ? `正在裁切 ${batchProgress.completed}/${batchProgress.total}...` : `批量暂存${selectedImageIds.length ? ` · ${selectedImageIds.length} 张` : ""}`}</Button>
            </div>
        </PanelCard>
    );
}
