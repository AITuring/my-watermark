import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import ImagePreview from "@/components/ImagePreview";
import ImageUploader from "@/components/ImageUploader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { ImageType } from "@/types";
import { Check, Maximize2, Plus, X } from "lucide-react";

type ImageAssetPickerProps = {
    images: ImageType[];
    selectedId?: string | null;
    selectedIds?: ReadonlySet<string>;
    layout?: "grid" | "list" | "rows";
    renderDetails?: (image: ImageType) => ReactNode;
    title?: ReactNode;
    className?: string;
    headerClassName?: string;
    showHeader?: boolean;
    scrollAreaClassName?: string;
    itemsClassName?: string;
    itemClassName?: string;
    imageClassName?: string;
    addLabel?: string;
    clearLabel?: string;
    emptyState?: ReactNode;
    onSelect: (image: ImageType, event?: React.MouseEvent) => void;
    onToggleSelect?: (image: ImageType, options: { shiftKey?: boolean }) => void;
    onDelete: (id: string) => void;
    onClear: () => void;
    onUpload: (files: File[]) => Promise<void> | void;
};

export default function ImageAssetPicker({
    images,
    selectedId,
    selectedIds,
    layout = "grid",
    renderDetails,
    title = "背景图片",
    className,
    headerClassName,
    showHeader = true,
    scrollAreaClassName,
    itemsClassName,
    itemClassName,
    imageClassName,
    addLabel = "添加",
    clearLabel = "清空",
    emptyState,
    onSelect,
    onToggleSelect,
    onDelete,
    onClear,
    onUpload,
}: ImageAssetPickerProps) {
    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewIndex, setPreviewIndex] = useState(0);
    const [isUploading, setIsUploading] = useState(false);

    const imageUrls = useMemo(
        () => images.map((image) => image.previewUrl || ""),
        [images]
    );

    const handleUpload = async (files: File[]) => {
        try {
            setIsUploading(true);
            await Promise.resolve(onUpload(files));
        } catch (error) {
            console.error("上传图片失败", error);
        } finally {
            setIsUploading(false);
        }
    };

    return (
        <div className={cn("flex h-full flex-col bg-background", className)}>
            {showHeader && <div
                className={cn(
                    "flex items-center justify-between border-b p-3 dark:border-slate-800",
                    headerClassName
                )}
            >
                <Badge variant="outline" className={cn("shrink-0 whitespace-nowrap text-sm dark:text-slate-200", layout === "rows" && "border-0 px-0 text-xs")}>
                    {title} ({images.length})
                </Badge>
                <div className="flex gap-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 dark:text-slate-200 dark:hover:bg-slate-800"
                        onClick={onClear}
                        aria-label={clearLabel}
                        title={clearLabel}
                        disabled={images.length === 0}
                    >
                        <X className="mr-1 h-4 w-4" />
                        {layout !== "rows" && clearLabel}
                    </Button>
                    <ImageUploader
                        onUpload={handleUpload}
                        fileType={String(title)}
                        className="inline-block"
                    >
                        <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 dark:text-slate-200 dark:hover:bg-slate-800"
                            disabled={isUploading}
                            aria-label={isUploading ? "上传中" : addLabel}
                            title={addLabel}
                        >
                            <Plus className="mr-1 h-4 w-4" />
                            {layout !== "rows" && (isUploading ? "上传中" : addLabel)}
                        </Button>
                    </ImageUploader>
                </div>
            </div>}

            <ScrollArea className={cn("flex-1", scrollAreaClassName)}>
                {images.length > 0 ? (
                    <div
                        className={cn(
                            layout === "grid"
                                ? "grid grid-cols-2 gap-2 p-2"
                                : "space-y-2 p-2",
                            itemsClassName
                        )}
                    >
                        {images.map((image, index) => {
                            const isChecked = Boolean(selectedIds?.has(image.id));
                            const showCheckControls = Boolean(selectedIds && onToggleSelect && images.length > 1);
                            const multiActive = Boolean(selectedIds && selectedIds.size > 1);
                            return (
                            <div
                                key={image.id}
                                style={layout === "list" && image.width > 0 && image.height > 0
                                    ? {aspectRatio: `${image.width} / ${image.height}`}
                                    : undefined}
                                className={cn(
                                    "group relative cursor-pointer overflow-hidden rounded-md transition-all duration-200",
                                    layout === "rows" && "flex min-h-16 items-center gap-2 border border-border/60 p-2 pr-16",
                                    selectedId === image.id
                                        ? "ring-2 ring-primary"
                                        : isChecked
                                            ? "ring-1 ring-primary/60"
                                            : "hover:ring-1 hover:ring-primary/50",
                                    itemClassName
                                )}
                                data-selected={selectedId === image.id}
                                data-checked={isChecked}
                                title={image.file.name}
                            >
                                <button type="button" className="absolute inset-0 z-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={`编辑 ${image.file.name}`} aria-pressed={selectedId === image.id} onClick={(event) => onSelect(image, event)} />
                                {showCheckControls && (
                                    <button
                                        type="button"
                                        aria-label={isChecked ? `取消选中 ${image.file.name}` : `选中 ${image.file.name}`}
                                        aria-pressed={isChecked}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onToggleSelect?.(image, { shiftKey: event.shiftKey });
                                        }}
                                        className={cn(
                                            "absolute left-1.5 top-1.5 z-20 flex h-5 w-5 items-center justify-center rounded border transition-all",
                                            isChecked
                                                ? "border-primary bg-primary text-primary-foreground shadow-sm opacity-100"
                                                : cn(
                                                    "border-white/80 bg-black/45 text-transparent hover:bg-black/65",
                                                    multiActive ? "opacity-85" : "opacity-0 group-hover:opacity-100"
                                                )
                                        )}
                                    >
                                        <Check className="h-3 w-3 stroke-[3]" />
                                    </button>
                                )}
                                {Boolean(image.imageRotation) && layout !== "rows" && (
                                    <span className="pointer-events-none absolute bottom-1 left-1 z-10 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-medium leading-none text-white">
                                        {image.imageRotation}°
                                    </span>
                                )}
                                <img
                                    src={image.previewUrl}
                                    alt={image.file.name}
                                    className={cn(
                                        layout === "rows" ? "h-12 w-12 shrink-0 object-cover" : layout === "grid"
                                            ? "aspect-square w-full object-cover"
                                            : "h-auto w-full object-cover",
                                        imageClassName
                                    )}
                                />
                                {layout === "rows" && <div className="min-w-0"><div className="truncate text-xs font-medium">{image.file.name}</div><div className="mt-1 text-[11px] text-muted-foreground">{renderDetails?.(image) ?? `${image.width} × ${image.height}`}</div></div>}
                                <div className={cn("pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100", layout === "rows" && "hidden")} >
                                    <p className="max-w-[90%] truncate px-2 text-xs text-white">
                                        {image.file.name}
                                    </p>
                                </div>
                                <div className="absolute right-1 top-1 z-10 flex gap-1">
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="h-6 w-6 border-none bg-white/80 opacity-70 transition-opacity hover:opacity-100 dark:bg-slate-800/80 dark:text-slate-200"
                                        aria-label={`预览 ${image.file.name}`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            setPreviewIndex(index);
                                            setPreviewOpen(true);
                                        }}
                                    >
                                        <Maximize2 className="h-3 w-3" />
                                    </Button>
                                    <Button
                                        variant="destructive"
                                        size="icon"
                                        className="h-6 w-6 opacity-70 transition-opacity hover:opacity-100"
                                        aria-label={`移除 ${image.file.name}`}
                                        onClick={(event) => {
                                            event.stopPropagation();
                                            onDelete(image.id);
                                        }}
                                    >
                                        <X className="h-3 w-3" />
                                    </Button>
                                </div>
                            </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="flex min-h-[180px] items-center justify-center p-4 text-center text-sm text-muted-foreground">
                        {emptyState ?? "还没有图片。"}
                    </div>
                )}
            </ScrollArea>

            <ImagePreview
                images={imageUrls}
                currentIndex={previewIndex}
                open={previewOpen}
                onOpenChange={setPreviewOpen}
            />
        </div>
    );
}
