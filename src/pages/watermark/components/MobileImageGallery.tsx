import type React from "react";

import ImageAssetPicker from "@/components/ImageAssetPicker";
import type { ImageType } from "@/types";

interface MobileImageGalleryProps {
    images: ImageType[];
    currentImageId: string | undefined;
    selectedIds: ReadonlySet<string>;
    onSelectImage: (image: ImageType, event?: React.MouseEvent) => void;
    onToggleSelect: (image: ImageType, options: { shiftKey?: boolean }) => void;
    onSelectAll: () => void;
    onSelectOnlyCurrent: () => void;
    onDeleteImage: (id: string) => void;
    onClearImages: () => void;
    onImageSelect: () => void;
    onUpload: (files: File[]) => Promise<void>;
}

const MobileImageGallery: React.FC<MobileImageGalleryProps> = ({
    images,
    currentImageId,
    selectedIds,
    onSelectImage,
    onToggleSelect,
    onSelectAll,
    onSelectOnlyCurrent,
    onDeleteImage,
    onClearImages,
    onImageSelect,
    onUpload,
}) => {
    const handleImagesUpload = async (files: File[]) => {
        const batchSize = 5;

        for (let index = 0; index < files.length; index += batchSize) {
            const batch = files.slice(index, index + batchSize);
            await onUpload(batch);

            if (index + batchSize < files.length) {
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
        }
    };

    return (
        <div className="flex h-full flex-col dark:bg-slate-950">
            {images.length > 1 && (
                <div className="flex items-center justify-between border-b px-3 py-2 text-xs dark:border-slate-800">
                    <span className="text-muted-foreground">
                        已选 <strong className="text-foreground">{selectedIds.size}</strong> / {images.length} 张（编辑将同步到已选图片）
                    </span>
                    <div className="flex items-center gap-1.5">
                        <button type="button" className="rounded border px-2 py-0.5 text-xs hover:bg-accent" onClick={onSelectAll}>全选</button>
                        <button type="button" className="rounded border px-2 py-0.5 text-xs text-muted-foreground hover:bg-accent" onClick={onSelectOnlyCurrent}>仅当前</button>
                    </div>
                </div>
            )}
            <ImageAssetPicker
                images={images}
                selectedId={currentImageId}
                selectedIds={selectedIds}
                layout="grid"
                title="背景图片"
                className="min-h-0 flex-1 dark:bg-slate-950"
                onSelect={(image, event) => {
                    onSelectImage(image, event);
                    onImageSelect();
                }}
                onToggleSelect={onToggleSelect}
                onDelete={onDeleteImage}
                onClear={onClearImages}
                onUpload={handleImagesUpload}
            />
        </div>
    );
};

export default MobileImageGallery;
