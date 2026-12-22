import { useEffect, useState } from "react";
import type React from "react";

import ImageAssetPicker from "@/components/ImageAssetPicker";
import ImageUploader from "@/components/ImageUploader";
import {ChevronLeft, ChevronRight, Plus, Trash2} from 'lucide-react';
import type { ImageType } from "@/types";

interface VerticalCarouselProps {
    images: ImageType[];
    setImages: React.Dispatch<React.SetStateAction<ImageType[]>>;
    setImageUploaderVisible: React.Dispatch<React.SetStateAction<boolean>>;
    setCurrentImg: React.Dispatch<React.SetStateAction<ImageType | null>>;
    height?: number;
    currentImageId?: string;
    selectedIds: ReadonlySet<string>;
    onSelectImage: (image: ImageType, event?: React.MouseEvent) => void;
    onToggleSelect: (image: ImageType, options: { shiftKey?: boolean }) => void;
    onSelectAll: () => void;
    onSelectOnlyCurrent: () => void;
    onDeleteImage: (id: string) => void;
    onClearImages: () => void;
    /** The page-level loader also creates each image's watermark position. */
    onUpload: (files: File[]) => Promise<void>;
}

const VerticalCarousel: React.FC<VerticalCarouselProps> = ({
    images,
    currentImageId,
    selectedIds,
    onSelectImage,
    onToggleSelect,
    onSelectAll,
    onSelectOnlyCurrent,
    onDeleteImage,
    onClearImages,
    onUpload,
}) => {
    const [collapsed, setCollapsed] = useState(false);
    const [selectedImageId, setSelectedImageId] = useState<string | null>(
        images[0]?.id ?? null
    );
    const selectedId = currentImageId ?? selectedImageId;

    useEffect(() => {
        if (!images.length) {
            setSelectedImageId(null);
            return;
        }

        if (!selectedImageId || !images.some((image) => image.id === selectedImageId)) {
            setSelectedImageId(images[0].id);
        }
    }, [images, selectedImageId]);

    const allSelected = images.length > 0 && selectedIds.size >= images.length;
    const multiSelectable = images.length > 1;

    return (
        <aside className={`wm-source-rail ${collapsed ? 'is-collapsed' : ''}`} aria-label="背景图片列表">
            <header className="wm-source-header">
                {!collapsed && (
                    <span className="wm-source-count">
                        图片 <span>{multiSelectable ? `${selectedIds.size}/${images.length}` : images.length}</span>
                    </span>
                )}
                <button type="button" className="wm-source-icon" aria-label={collapsed ? '展开图片列表' : '收起图片列表'} aria-expanded={!collapsed} title={collapsed ? '展开图片列表' : '收起图片列表'} onClick={()=>setCollapsed(previous=>!previous)}>
                    {collapsed ? <ChevronRight size={15}/> : <ChevronLeft size={15}/>}
                </button>
            </header>
            <div className="wm-source-actions">
                <ImageUploader onUpload={files=>void onUpload(files)} fileType="背景图片" className="wm-source-add">
                    <button type="button" className="wm-source-add-button" aria-label="添加背景图片" title="添加背景图片"><Plus size={15}/>{!collapsed && <span>添加</span>}</button>
                </ImageUploader>
                {!collapsed && <button type="button" className="wm-source-add-button wm-source-clear" aria-label="清空图片列表" title="清空图片列表" onClick={onClearImages}><Trash2 size={14}/><span>清空</span></button>}
            </div>
            {!collapsed && multiSelectable && (
                <div className="wm-source-select-bar" role="group" aria-label="多选控制">
                    <button type="button" className={allSelected ? 'is-active' : ''} onClick={onSelectAll}>全选</button>
                    <button type="button" className={selectedIds.size <= 1 ? 'is-active' : ''} onClick={onSelectOnlyCurrent}>仅当前</button>
                </div>
            )}
            {collapsed && <span className="wm-source-mini-count" title={`已选 ${selectedIds.size} / ${images.length} 张`}>{selectedIds.size}/{images.length}</span>}
            <ImageAssetPicker
                images={images}
                selectedId={selectedId}
                selectedIds={selectedIds}
                layout="list"
                title="背景图片"
                showHeader={false}
                className="wm-source-picker"
                scrollAreaClassName="flex-1"
                itemsClassName="wm-source-items"
                itemClassName="wm-source-thumb"
                imageClassName="wm-source-image"
                onSelect={(image, event) => {
                    setSelectedImageId(image.id);
                    onSelectImage(image, event);
                }}
                onToggleSelect={onToggleSelect}
                onDelete={onDeleteImage}
                onClear={onClearImages}
                onUpload={onUpload}
            />
        </aside>
    );
};

export default VerticalCarousel;
