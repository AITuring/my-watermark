import React, { useState, useMemo } from "react";
import { Icon } from "@iconify/react";
import { RowsPhotoAlbum, type RenderImageContext, type RenderImageProps } from "react-photo-album";
import "react-photo-album/rows.css";
import photosData from "@/photos.json";
import ImagePreview from "@/components/ImagePreview";

interface PhotoSrcSetItem {
    src: string;
    width: number;
    height: number;
}

interface PhotoType {
    src: string;
    width: number;
    height: number;
    srcSet?: PhotoSrcSetItem[];
}

const GooglePhoto = () => {
    const [images] = useState<PhotoType[]>(
        (photosData as PhotoType[]) || []
    );

    const [previewOpen, setPreviewOpen] = useState(false);
    const [previewIndex, setPreviewIndex] = useState(0);

    const margin = 8;
    const radius = 4;

    const getLargestSrc = (photo: PhotoType) => {
        let fullSrc = photo?.src;
        if (photo?.srcSet && Array.isArray(photo.srcSet) && photo.srcSet.length > 0) {
            const largest = photo.srcSet.reduce((prev: PhotoSrcSetItem, current: PhotoSrcSetItem) => {
                return prev.width > current.width ? prev : current;
            });
            if (largest && largest.src) {
                fullSrc = largest.src;
            }
        }
        return fullSrc;
    };

    const renderImage = (props: RenderImageProps, ctx: RenderImageContext) => {
        const { alt = "", style, ...restImageProps } = props;
        return (
            <div className="relative group">
                <img
                    alt={alt}
                    style={{
                        ...style,
                        width: "100%",
                        height: "auto",
                        padding: 0,
                        margin: 0,
                        borderRadius: radius || 0,
                        cursor: "zoom-in",
                    }}
                    {...restImageProps}
                    onClick={() => {
                        setPreviewIndex(ctx?.index ?? 0);
                        setPreviewOpen(true);
                    }}
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none">
                    <div className="flex items-center text-white">
                        <Icon icon="ph:eye-bold" className="w-6 h-6" />
                        <span className="hidden sm:inline ml-2">预览</span>
                    </div>
                </div>
            </div>
        );
    };

    const renderContainer = (
        containerProps: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement> }
    ) => (
        <div id="container">
            <div
                {...containerProps}
                id="gallery"
                style={{
                    ...(containerProps?.style ?? {}),
                    padding: `${margin}px`,
                    boxSizing: "border-box",
                }}
            >
                {containerProps?.children}
            </div>
        </div>
    );

    // 使用 useMemo 优化渲染的图片列表
    const memoizedPhotoAlbum = useMemo(
        () => (
            <>
                <RowsPhotoAlbum
                    photos={images}
                    padding={0}
                    spacing={margin}
                    render={{
                        container: renderContainer,
                        image: renderImage,
                    }}
                />
                <ImagePreview
                    images={images.map((p) => getLargestSrc(p))}
                    currentIndex={previewIndex}
                    open={previewOpen}
                    onOpenChange={setPreviewOpen}
                />
            </>
        ),
        [images, margin, previewIndex, previewOpen]
    );



    return (
        <div className="h-[calc(100vh-56px)]">
            <div className="w-full flex items-center justify-center gap-2 my-4">
                <Icon
                    icon="logos:google-photos"
                    className=" w-5 h-5"
                />
                <span className="ml-2 text-lg font-bold"> 笑谈间气吐霓虹</span>
            </div>
            {
                <div className="album">
                     {/* <div style={{ display: 'flex', justifyContent: 'flex-end', margin: '8px 30px 0' }}>
                        <button onClick={pickLocalDirectory} style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #ddd', background: '#fff', cursor: 'pointer' }}>
                            选择本地文件夹
                        </button>
                    </div> */}
                    <div style={{ margin: 30 }}>{memoizedPhotoAlbum}</div>
                </div>
            }
        </div>
    );
};

export default GooglePhoto;
