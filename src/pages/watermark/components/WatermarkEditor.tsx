import WatermarkBlurPreview from "./WatermarkBlurPreview";
import WatermarkGuideLines from "./WatermarkGuideLines";
import PreviewMinimap from "@/components/image-workbench/PreviewMinimap";
import PreviewZoomControl from "@/components/image-workbench/PreviewZoomControl";
import {fitPreviewImage, previewPositionForCenter, previewCenterForPosition} from "@/components/image-workbench/preview-zoom";
import { useStableWatermarkImage } from "../hooks/useStableWatermarkImage";
import React, { useState, useEffect, useLayoutEffect, useRef } from "react";

import type Konva from "konva";
import { Stage, Layer, Image as KonvaImage, Transformer } from "react-konva";
import useImage from "use-image";
import { WatermarkPosition, MixedWatermarkConfig } from "@/types";
import { getAdaptiveWatermarkRenderMetrics } from "@/utils/watermark-editor";
import { TRANSPARENT_WATERMARK_CONTRAST_OPACITY, TRANSPARENT_WATERMARK_OPACITY, TRANSPARENT_WATERMARK_SCALE } from "@/utils/transparent-watermark";
import ImageWithFixedWidth from "@/pages/watermark/components/ImageWithFixedWidth";
import "../watermark.css";

interface WatermarkEditorProps {
    watermarkUrl: string;
    textConfig?: MixedWatermarkConfig;
    onTextChange?: (patch: Partial<MixedWatermarkConfig>) => void;
    previewZoom?: number;
    onPreviewZoomChange?: (value: number) => void;
    batchEditing?: boolean;
    backgroundPreviewUrl: string;
    backgroundOriginalWidth?: number;
    currentWatermarkPosition?: WatermarkPosition;
    onTransform: (position: WatermarkPosition) => void;
    onAllTransform: (position: WatermarkPosition) => void;
    watermarkColor?: string;
    watermarkBlur?: boolean;
    watermarkOpacity?: number;
    transparentWatermarkEnabled?: boolean;
    transparentWatermarkUrl?: string;
    transparentWatermarkBaseUrl?: string;
    transparentWatermarkPosition?: {x: number; y: number};
    onTransparentWatermarkTransform?: (position: {x: number; y: number}) => void;
    transparentWatermarkOpacity?: number;
    transparentWatermarkScale?: number;
}

const WatermarkEditor: React.FC<WatermarkEditorProps> = ({
    watermarkUrl,
    batchEditing = true, previewZoom, onPreviewZoomChange,
    backgroundPreviewUrl,
    backgroundOriginalWidth,
    currentWatermarkPosition,
    onTransform,
    onAllTransform,
    watermarkColor,
    watermarkBlur = false,
    watermarkOpacity = 1,
    transparentWatermarkEnabled = false,
    transparentWatermarkUrl = "",
    transparentWatermarkBaseUrl = transparentWatermarkUrl,
    transparentWatermarkPosition = {x: 0.5, y: 0.5},
    onTransparentWatermarkTransform,
    transparentWatermarkOpacity = TRANSPARENT_WATERMARK_OPACITY,
    transparentWatermarkScale = TRANSPARENT_WATERMARK_SCALE,
}) => {
    // 背景图片相关设置
    const [previewBounds,setPreviewBounds] = useState({width:600,height:400});
    const [backgroundImageUrl, setBackgroundImageUrl] = useState("");
    const [backgroundImage, backgroundImageStatus] =
        useImage(backgroundImageUrl);
    // 预览时背景图片尺寸
    const [backgroundImageSize, setBackgroundImageSize] = useState({
        width: 0,
        height: 0,
    });
    // 背景图片的缩放比例（预览/原图）
    const [backgroundScale, setBackgroundScale] = useState(0.2);
    // 当前设置的比例（这是水印的比例，不是背景的比例）
    const [currentScale, setCurrentScale] = useState(1);
    const isBatch = batchEditing;

    // 水印相关设置
    const [coloredWatermarkUrl, setColoredWatermarkUrl] =
        useState(watermarkUrl);
    const watermarkImage = useStableWatermarkImage(coloredWatermarkUrl);
    const transparentWatermarkImage = useStableWatermarkImage(transparentWatermarkUrl);
    const [position, setPosition] = useState<WatermarkPosition>(
        currentWatermarkPosition || {
            id: "default",
            x: 0.5,
            y: 0.5,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
        }
    );

    const watermarkRef = useRef<Konva.Image>(null);
    const transformerRef = useRef<Konva.Transformer>(null);
    const stageRef = useRef<Konva.Stage>(null);

    // 预览缩放状态
    const [localPreviewScale, setLocalPreviewScale] = useState(1);
    const previewScale = previewZoom ?? localPreviewScale;
    const setPreviewScale = (next: number | ((previous: number) => number)) => {
        const value = typeof next === 'function' ? next(previewScale) : next;
        setLocalPreviewScale(value);
        onPreviewZoomChange?.(value);
    };
    const [previewCenter, setPreviewCenter] = useState({ x: .5, y: .5 });
    const previewPos = previewPositionForCenter(previewCenter, previewScale,
        previewBounds.width, previewBounds.height, backgroundImageSize.width, backgroundImageSize.height);
    useEffect(() => {
        if (previewScale === 1) setPreviewCenter({x: .5, y: .5});
    }, [previewScale]);

    const containerRef = useRef<HTMLDivElement>(null);

    // 当水印URL改变时，重置彩色水印URL
    useEffect(() => {
        setColoredWatermarkUrl(watermarkUrl);
    }, [watermarkUrl]);

    // 父组件保存的是已着色的水印图片 URL，直接用于预览。
    useEffect(() => {
        setColoredWatermarkUrl(watermarkColor || watermarkUrl);
    }, [watermarkColor, watermarkUrl]);

    useLayoutEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const measure = () => setPreviewBounds({width:Math.max(1,container.clientWidth),height:Math.max(1,container.clientHeight)});
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(container);
        return () => observer.disconnect();
    }, []);

    // 当背景图片预览地址改变时，更新背景图片的 URL
    useEffect(() => {
        setBackgroundImageUrl(backgroundPreviewUrl);
        setPreviewCenter({x: .5, y: .5});
        if (previewScale !== 1) setPreviewScale(1);
    }, [backgroundPreviewUrl]);

    // 当背景图片加载完成时，更新背景图片的尺寸
    useEffect(() => {
        if (backgroundImage && backgroundImageStatus === "loaded") {
            const {width, height, scale} = fitPreviewImage(backgroundImage.naturalWidth,
                backgroundImage.naturalHeight, previewBounds.width, previewBounds.height);
            setBackgroundImageSize({ width, height });
            setBackgroundScale(scale);
            // setCurrentScale(1); // 重置为1，因为我们现在使用标准化比例

            // 计算水印的标准化比例 - 基于原图较短边的10%
            // if (watermarkImage) {
            //     const minDimension = Math.min(
            //         backgroundImage.naturalWidth,
            //         backgroundImage.naturalHeight
            //     );
            //     const standardWatermarkSize = minDimension * 0.1; // 水印大小为较短边的10%
            //     const standardScale =
            //         standardWatermarkSize / watermarkImage.naturalWidth;
            //     setWatermarkStandardScale(standardScale);
            // }

        }
    }, [
        backgroundImage,
        backgroundImageStatus,
        previewBounds,
        watermarkImage,
    ]);

    useEffect(() => {
        if (currentWatermarkPosition) {
            setPosition(currentWatermarkPosition);
            setCurrentScale(currentWatermarkPosition.scaleX);
        }
    }, [currentWatermarkPosition]);

    const onWatermarkSelect = () => {
        if (watermarkRef.current && transformerRef.current) {
            transformerRef.current.nodes([watermarkRef.current]);
            transformerRef.current.getLayer()?.batchDraw();
        }
    };

    const handleDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
        const node = e.target;
        let newX = node.x();
        let newY = node.y();

        // 统一渲染尺寸：标准10% * currentScale * backgroundScale
        if (!watermarkImage || !backgroundImage) return;

        const renderMetrics = getAdaptiveWatermarkRenderMetrics(
            backgroundImage.naturalWidth,
            backgroundImage.naturalHeight,
            watermarkImage,
            currentScale
        );
        const renderWidth = renderMetrics.width * backgroundScale;
        const renderHeight = renderMetrics.height * backgroundScale;

        // 4 像素偏移的预览值（不参与生成，仅用于保持操作体验）
        const pixelOffset = 4;
        const previewOffsetX = backgroundImage
            ? (pixelOffset / backgroundImage.naturalWidth) *
              backgroundImageSize.width
            : 0;
        const previewOffsetY = backgroundImage
            ? (pixelOffset / backgroundImage.naturalHeight) *
              backgroundImageSize.height
            : 0;

        // 边界检查（舞台像素坐标）
        const maxX = backgroundImageSize.width - renderWidth - previewOffsetX;
        const maxY = backgroundImageSize.height - renderHeight - previewOffsetY;

        if (newX < previewOffsetX) newX = previewOffsetX;
        if (newY < previewOffsetY) newY = previewOffsetY;
        if (newX > maxX) newX = maxX;
        if (newY > maxY) newY = maxY;

        node.position({ x: newX, y: newY });

        // 转换为百分比坐标（左上角百分比）
        const actualX = newX / backgroundImageSize.width;
        const actualY = newY / backgroundImageSize.height;
        const actualRotation = node.rotation();

        const newPosition = {
            id: position.id || "default",
            x: actualX,
            y: actualY,
            scaleX: currentScale,
            scaleY: currentScale,
            rotation: actualRotation,
        };

        setPosition(newPosition);

        if (isBatch) {
            onAllTransform(newPosition);
        } else {
            onTransform(newPosition);
        }

        node.getLayer()?.batchDraw();
    };

    const handleTransform = (e: Konva.KonvaEventObject<Event>) => {
        const node = e.target as Konva.Image;
        let newX = node.x();
        let newY = node.y();

        // 本次变换带来的临时缩放因子（保持等比，取 X 即可）
        const scaleFactor = node.scaleX();
        // 合并到全局缩放
        const nextScale = currentScale * scaleFactor;

        // 立即把节点缩放还原成 1，避免与 fixedWidth 叠加产生“弹一下”
        node.scaleX(1);
        node.scaleY(1);

        // 用 nextScale 计算预览尺寸做边界限制
        const previewMetrics =
            watermarkImage && backgroundImage
                ? getAdaptiveWatermarkRenderMetrics(
                      backgroundImage.naturalWidth,
                      backgroundImage.naturalHeight,
                      watermarkImage,
                      nextScale
                  )
                : { width: 0, height: 0 };
        const previewWatermarkWidth = previewMetrics.width * backgroundScale;
        const previewWatermarkHeight = previewMetrics.height * backgroundScale;

        const pixelOffset = 4;
        const previewOffsetX = backgroundImage
            ? (pixelOffset / backgroundImage.naturalWidth) *
              backgroundImageSize.width
            : 0;
        const previewOffsetY = backgroundImage
            ? (pixelOffset / backgroundImage.naturalHeight) *
              backgroundImageSize.height
            : 0;

        if (newX < previewOffsetX) newX = previewOffsetX;
        if (newY < previewOffsetY) newY = previewOffsetY;
        if (
            newX + previewWatermarkWidth >
            backgroundImageSize.width - previewOffsetX
        ) {
            newX =
                backgroundImageSize.width -
                previewWatermarkWidth -
                previewOffsetX;
        }
        if (
            newY + previewWatermarkHeight >
            backgroundImageSize.height - previewOffsetY
        ) {
            newY =
                backgroundImageSize.height -
                previewWatermarkHeight -
                previewOffsetY;
        }

        const actualX = newX / backgroundImageSize.width;
        const actualY = newY / backgroundImageSize.height;
        const actualRotation = node.rotation();

        setCurrentScale(nextScale);

        const newPosition = {
            id: position.id || "default",
            x: actualX,
            y: actualY,
            scaleX: nextScale,
            scaleY: nextScale,
            rotation: actualRotation,
        };

        setPosition(newPosition);

        if (isBatch) {
            onAllTransform(newPosition);
        } else {
            onTransform(newPosition);
        }
    };

    return (
        <div className="wm-preview-workspace flex min-h-0 min-w-0 flex-1 flex-col relative group">
            <div
                ref={containerRef}
                className="wm-preview-viewport relative min-h-0 flex-1 rounded-2xl overflow-hidden bg-stone-200/50 dark:bg-slate-900/70 border border-slate-200/50 shadow-inner"
            >
                <Stage
                    style={{position: 'absolute', inset: 0}}
                    width={previewBounds.width}
                    height={previewBounds.height}
                    scale={{ x: previewScale, y: previewScale }}
                    x={previewPos.x}
                    y={previewPos.y}
                    draggable={previewScale > 1}
                    dragBoundFunc={nextPosition => previewPositionForCenter(
                        previewCenterForPosition(nextPosition, previewScale, previewBounds.width,
                            previewBounds.height, backgroundImageSize.width, backgroundImageSize.height),
                        previewScale, previewBounds.width, previewBounds.height,
                        backgroundImageSize.width, backgroundImageSize.height)}
                    onDragMove={event => {
                        if (event.target === event.target.getStage()) setPreviewCenter(previewCenterForPosition(
                            event.target.position(), previewScale, previewBounds.width, previewBounds.height,
                            backgroundImageSize.width, backgroundImageSize.height));
                    }}
                    onDragEnd={(e) => {
                        if (e.target === e.target.getStage()) {
                            const center = previewCenterForPosition(e.target.position(), previewScale,
                                previewBounds.width, previewBounds.height, backgroundImageSize.width, backgroundImageSize.height);
                            e.target.position(previewPositionForCenter(center, previewScale, previewBounds.width,
                                previewBounds.height, backgroundImageSize.width, backgroundImageSize.height));
                            setPreviewCenter(center);
                        }
                    }}
                    ref={stageRef}
                    className={`${
                        previewScale > 1
                            ? "cursor-grab active:cursor-grabbing"
                            : ""
                    }`}
                >
                    <Layer x={(previewBounds.width - backgroundImageSize.width) / 2}
                        y={(previewBounds.height - backgroundImageSize.height) / 2}>
                        {backgroundImage && (
                            <KonvaImage
                                image={backgroundImage}
                                width={backgroundImageSize.width} // 统一，不使用 backgroundSliderValue
                                height={backgroundImageSize.height} // 统一，不使用 backgroundSliderValue
                            />
                        )}
                        {watermarkBlur && backgroundImage && watermarkImage && (
                            <WatermarkBlurPreview photo={backgroundImage} watermark={watermarkImage}
                                width={backgroundImageSize.width} height={backgroundImageSize.height}
                                position={{...position, scaleX: currentScale}}
                                originalWidth={backgroundOriginalWidth || backgroundImage.naturalWidth} />
                        )}
                        {watermarkImage && (
                            <>
                                <ImageWithFixedWidth
                                    src={coloredWatermarkUrl}
                                    fixedWidth={(() => {
                                        if (!backgroundImage || !watermarkImage)
                                            return 0;
                                        const renderMetrics =
                                            getAdaptiveWatermarkRenderMetrics(
                                                backgroundImage.naturalWidth,
                                                backgroundImage.naturalHeight,
                                                watermarkImage,
                                                currentScale
                                            );

                                        // 预览尺寸：原图→舞台的 backgroundScale，不再使用 backgroundSliderValue
                                        return (
                                            renderMetrics.width *
                                            backgroundScale
                                        );
                                    })()}
                                    x={position.x * backgroundImageSize.width}
                                    y={position.y * backgroundImageSize.height}
                                    rotation={position.rotation}
                                    scaleX={1}
                                    scaleY={1}
                                    draggable
                                    ref={watermarkRef}
                                    onClick={onWatermarkSelect}
                                    onTap={onWatermarkSelect}
                                    onDragMove={event => setPosition(prev => ({...prev,
                                    x: event.target.x() / backgroundImageSize.width,
                                    y: event.target.y() / backgroundImageSize.height}))}
                                onDragEnd={handleDragEnd}
                                    onTransformEnd={handleTransform}
                                    opacity={watermarkOpacity}
                                />
                                <Transformer
                                    ref={transformerRef}
                                    enabledAnchors={[
                                        "top-left",
                                        "top-right",
                                        "bottom-left",
                                        "bottom-right",
                                    ]}
                                    keepRatio
                                    centeredScaling={false}
                                    boundBoxFunc={(oldBox, newBox) => {
                                        if (
                                            newBox.width < 5 ||
                                            newBox.height < 5
                                        ) {
                                            return oldBox;
                                        }
                                        return newBox;
                                    }}
                                />
                            </>
                        )}
                        {transparentWatermarkEnabled && transparentWatermarkImage && backgroundImage && (
                            (() => {
                                const protectionMetrics = getAdaptiveWatermarkRenderMetrics(
                                    backgroundImage.naturalWidth,
                                    backgroundImage.naturalHeight,
                                    transparentWatermarkImage,
                                    transparentWatermarkScale
                                );
                                const protectionWidth = protectionMetrics.width * backgroundScale;
                                const protectionHeight = protectionMetrics.height * backgroundScale;
                                const maxX = Math.max(0, backgroundImageSize.width - protectionWidth);
                                const maxY = Math.max(0, backgroundImageSize.height - protectionHeight);
                                const protectionX = transparentWatermarkPosition.x * maxX;
                                const protectionY = transparentWatermarkPosition.y * maxY;
                                return <>
                                    <ImageWithFixedWidth
                                        src={transparentWatermarkBaseUrl}
                                        fixedWidth={protectionWidth}
                                        x={protectionX}
                                        y={protectionY}
                                        listening={false}
                                        opacity={TRANSPARENT_WATERMARK_CONTRAST_OPACITY}
                                        globalCompositeOperation="difference"
                                    />
                                    <ImageWithFixedWidth
                                        src={transparentWatermarkUrl}
                                        fixedWidth={protectionWidth}
                                        x={protectionX}
                                        y={protectionY}
                                        draggable={Boolean(onTransparentWatermarkTransform)}
                                        onDragEnd={event => {
                                            const node = event.target;
                                            const nextX = Math.max(0, Math.min(maxX, node.x()));
                                            const nextY = Math.max(0, Math.min(maxY, node.y()));
                                            node.position({x: nextX, y: nextY});
                                            onTransparentWatermarkTransform?.({
                                                x: maxX ? nextX / maxX : 0.5,
                                                y: maxY ? nextY / maxY : 0.5,
                                            });
                                        }}
                                        opacity={transparentWatermarkOpacity}
                                    />
                                </>;
                            })()
                        )}
                        <WatermarkGuideLines {...backgroundImageSize} />
                    </Layer>
                </Stage>
                {previewScale > 1 && backgroundImage && backgroundImageStatus === 'loaded' && (
                    <PreviewMinimap image={backgroundImage} imageWidth={backgroundImageSize.width} imageHeight={backgroundImageSize.height}
                        viewportWidth={previewBounds.width} viewportHeight={previewBounds.height} zoom={previewScale}
                        center={previewCenter} onCenterChange={setPreviewCenter}/>
                )}

                <div className="wm-preview-zoom-bar" role="region" aria-label="预览缩放">
                    <PreviewZoomControl value={previewScale} onChange={setPreviewScale}/>
                </div>
            </div>
        </div>
    );
};

export default WatermarkEditor;
