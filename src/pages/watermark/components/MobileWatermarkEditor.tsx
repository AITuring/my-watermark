import WatermarkFontPicker from "./WatermarkFontPicker";
import WatermarkLayoutControl from "./WatermarkLayoutControl";
import WatermarkBlurPreview from "./WatermarkBlurPreview";
import WatermarkGuideLines from "./WatermarkGuideLines";
import WatermarkColorControl from "./WatermarkColorControl";
import ScopeToggle, { type WatermarkEditScope, type WatermarkEditScopes } from "./ScopeToggle";
import WatermarkTextInput from "./WatermarkTextInput";
import { useStableWatermarkImage } from "../hooks/useStableWatermarkImage";
import React, { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
    Stage,
    Layer,
    Image as KonvaImage,
    Transformer,
} from "react-konva";
import useImage from "use-image";
import { ImageRotation, WatermarkPosition, MixedWatermarkConfig } from "@/types";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import ImageUploader from "@/components/ImageUploader";
import {
    ChevronLeft,
    ChevronRight,
    Upload,
    Move,
    Images,
    RotateCcw,
    RotateCw,
} from "lucide-react";
import type Konva from "konva";
import ImageWithFixedWidth from "@/pages/watermark/components/ImageWithFixedWidth";
import {
    getAdaptiveWatermarkRenderMetrics,
} from "@/utils/watermark-editor";
import { TRANSPARENT_WATERMARK_CONTRAST_OPACITY } from "@/utils/transparent-watermark";
import { applyWatermarkLines, getWatermarkLineModel } from "../watermark-lines";

interface MobileWatermarkEditorProps {
    watermarkUrl: string;
    activeTab: 'transform' | 'watermark';
    onTabChange: (tab: 'transform' | 'watermark') => void;
    showGuideLines: boolean;
    onShowGuideLinesChange: (value: boolean) => void;
    scopes: WatermarkEditScopes;
    onScopeChange: (key: keyof WatermarkEditScopes, scope: WatermarkEditScope) => void;
    imageRotation: ImageRotation;
    onRotateImage: (delta: -90 | 90 | 180 | 0) => void;
    rotatingImage?: boolean;
    batchEditing?: boolean;
    onBatchEditingChange?: (value:boolean) => void;
    backgroundPreviewUrl: string;
    backgroundOriginalWidth?: number;
    currentWatermarkPosition?: WatermarkPosition;
    stackPreviews?: { id: string; url: string }[];
    onTransform: (position: {
        x: number;
        y: number;
        scaleX: number;
        scaleY: number;
        rotation: number;
    }) => void;
    onAllTransform: (position: {
        x: number;
        y: number;
        scaleX: number;
        scaleY: number;
        rotation: number;
    }) => void;
    onSmartPosition: (batch: boolean, scale: number) => Promise<void>;
    currentIndex?: number;
    totalImages?: number;
    onPrevImage?: () => void;
    onNextImage?: () => void;

    // Navigation and Action Props
    onBack: () => void;
    exportControl: React.ReactNode;

    // New Props for enhanced functionality
    watermarkOpacity: number;
    setWatermarkOpacity: (val: number) => void;
    transparentWatermarkEnabled: boolean;
    setTransparentWatermarkEnabled: (val: boolean) => void;
    transparentWatermarkUrl: string;
    transparentWatermarkBaseUrl: string;
    transparentWatermarkPosition: {x: number; y: number};
    onTransparentWatermarkTransform: (position: {x: number; y: number}) => void;
    transparentWatermarkOpacity: number;
    setTransparentWatermarkOpacity: (val: number) => void;
    transparentWatermarkScale: number;
    setTransparentWatermarkScale: (val: number) => void;
    transparentWatermarkColor: string;
    onTransparentWatermarkColorChange: (color: string) => void;
    copyrightStatement: string;
    setCopyrightStatement: (value: string) => void;
    watermarkBlur: boolean;
    setWatermarkBlur: (val: boolean) => void;
    quality: number;
    setQuality: (val: number) => void;
    onAutoColor?: () => void;
    onAutoLogoColor?: () => void;
    onConfigPatch?: (patch:Partial<MixedWatermarkConfig>) => void;
    watermarkMode: "image" | "mixed" | "text";
    setWatermarkMode: (mode: "image" | "mixed" | "text") => void;
    mixedWatermarkConfig: MixedWatermarkConfig;
    setMixedWatermarkConfig: React.Dispatch<React.SetStateAction<MixedWatermarkConfig>>;
    onWatermarkUpload: (files: File[]) => void;
}

const MobileWatermarkEditor: React.FC<MobileWatermarkEditorProps> = ({
    watermarkUrl,
    activeTab,
    onTabChange,
    showGuideLines,
    onShowGuideLinesChange,
    scopes, onScopeChange, imageRotation, onRotateImage, rotatingImage,
    batchEditing, onBatchEditingChange,
    backgroundPreviewUrl,
    backgroundOriginalWidth,
    currentWatermarkPosition,
    onTransform,
    onAllTransform,
    onSmartPosition,
    currentIndex = 0,
    totalImages = 0,
    onPrevImage,
    onNextImage,

    onBack,
    exportControl,

    watermarkOpacity,
    setWatermarkOpacity,
    transparentWatermarkEnabled,
    setTransparentWatermarkEnabled,
    transparentWatermarkUrl,
    transparentWatermarkBaseUrl,
    transparentWatermarkPosition,
    onTransparentWatermarkTransform,
    transparentWatermarkOpacity,
    setTransparentWatermarkOpacity,
    transparentWatermarkScale,
    setTransparentWatermarkScale,
    transparentWatermarkColor,
    onTransparentWatermarkColorChange,
    copyrightStatement,
    setCopyrightStatement,
    watermarkBlur,
    setWatermarkBlur,
    quality,
    setQuality,
    onAutoColor, onAutoLogoColor, onConfigPatch,
    watermarkMode,
    setWatermarkMode,
    mixedWatermarkConfig,
    setMixedWatermarkConfig,
    onWatermarkUpload,
    stackPreviews = [],
}) => {
    // 背景图片相关设置
    const [backgroundImageUrl, setBackgroundImageUrl] = useState("");
    const [backgroundImage, backgroundImageStatus] =
        useImage(backgroundImageUrl);
    const [backgroundImageSize, setBackgroundImageSize] = useState({
        width: 0,
        height: 0,
    });

    // 水印相关设置
    const watermarkImage = useStableWatermarkImage(watermarkUrl);
    const transparentWatermarkImage = useStableWatermarkImage(transparentWatermarkUrl);
    const [position, setPosition] = useState<WatermarkPosition>(() => {
        if (currentWatermarkPosition) {
            return currentWatermarkPosition;
        }
        // 默认设置为中心位置而不是左上角
        return {
            id: "default",
            x: 0.5,
            y: 0.5,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
        };
    });

    // 批量or单独
    const updateConfig = (patch:Partial<MixedWatermarkConfig>) => {
        if(onConfigPatch) onConfigPatch(patch);
        else setMixedWatermarkConfig(prev=>({...prev,...patch}));
    };
    // One field per line, exactly as the watermark draws it (shared with 水印校对).
    const lineModel = getWatermarkLineModel(mixedWatermarkConfig, watermarkMode === 'text');
    const editLine = (index: number, value: string) => {
        const values = lineModel.fields.map(field => field.value);
        values[index] = value;
        updateConfig(applyWatermarkLines(lineModel, values));
    };
    const [localBatch, setLocalBatch] = useState<boolean>(false);
    const isBatch = batchEditing ?? localBatch;
    const setIsBatch = (value:boolean) => {setLocalBatch(value);onBatchEditingChange?.(value);};

    const [backgroundScale, setBackgroundScale] = useState(0.2);

    // 添加：当前设置的比例，为了方便按钮操作
    const [currentScale, setCurrentScale] = useState(1);

    const [selectedPosition, setSelectedPosition] = useState<string>("");
    const [isFindingPosition, setIsFindingPosition] = useState(false);

    // Active Tab State

    // 添加加载状态
    const [isLoading, setIsLoading] = useState(true);

    const [isInteracting, setIsInteracting] = useState(false);

    const watermarkRef = useRef<Konva.Image>(null);
    const transformerRef = useRef<Konva.Transformer>(null);
    const stageRef = useRef<Konva.Stage>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const previewAreaRef = useRef<HTMLDivElement>(null);

    // 添加触摸相关状态
    const [touchStartDistance, setTouchStartDistance] = useState<number | null>(
        null
    );
    const [touchStartRotation, setTouchStartRotation] = useState<number | null>(
        null
    );
    const [initialScale, setInitialScale] = useState<number>(1);
    const [initialRotation, setInitialRotation] = useState<number>(0);

    // 计算两个触摸点之间的距离
    const getDistance = (touch1: Touch, touch2: Touch) => {
        return Math.sqrt(
            Math.pow(touch2.clientX - touch1.clientX, 2) +
                Math.pow(touch2.clientY - touch1.clientY, 2)
        );
    };

    // 计算两个触摸点形成的角度
    const getRotation = (touch1: Touch, touch2: Touch) => {
        return Math.atan2(
            touch2.clientY - touch1.clientY,
            touch2.clientX - touch1.clientX
        );
    };

    // 统一应用当前位置的辅助函数（与桌面端一致的策略）
    const applySelectedPosition = React.useCallback(
        (value?: string, forceApply = false) => {
            // 只有在强制应用或者没有外部位置时才应用
            if (!forceApply && currentWatermarkPosition) {
                return;
            }

            const pos = value ?? selectedPosition;
            switch (pos) {
                case "topLeft":
                    updateWatermarkPosition(0, 0);
                    break;
                case "topCenter":
                    updateWatermarkPosition(0.5, 0);
                    break;
                case "topRight":
                    updateWatermarkPosition(1, 0);
                    break;
                case "middleLeft":
                    updateWatermarkPosition(0, 0.5);
                    break;
                case "middleCenter":
                    updateWatermarkPosition(0.5, 0.5);
                    break;
                case "middleRight":
                    updateWatermarkPosition(1, 0.5);
                    break;
                case "bottomLeft":
                    updateWatermarkPosition(0, 1);
                    break;
                case "bottomCenter":
                    updateWatermarkPosition(0.5, 1);
                    break;
                case "bottomRight":
                    updateWatermarkPosition(1, 1);
                    break;
                default:
                    break;
            }
        },
        [selectedPosition, currentWatermarkPosition]
    );

    // Touch Event Handlers
    const handleTouchStart = (e: Konva.KonvaEventObject<TouchEvent>) => {
        const touches = e.evt.touches;
        if (touches.length === 2) {
            e.evt.preventDefault();
            const distance = getDistance(touches[0], touches[1]);
            const rotation = getRotation(touches[0], touches[1]);
            setTouchStartDistance(distance);
            setTouchStartRotation(rotation);
            setInitialScale(position.scaleX);
            setInitialRotation(position.rotation);
        }
    };

    const handleTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
        const touches = e.evt.touches;
        if (
            touches.length === 2 &&
            touchStartDistance &&
            touchStartRotation !== null
        ) {
            e.evt.preventDefault();
            const distance = getDistance(touches[0], touches[1]);
            const rotation = getRotation(touches[0], touches[1]);

            // 计算缩放比例
            const clampedScale = Math.max(
                0.1,
                Math.min(5, (distance / touchStartDistance) * initialScale)
            );
            // 计算旋转角度
            const newRotation =
                initialRotation +
                ((rotation - touchStartRotation) * 180) / Math.PI;

            // 更新位置（遵循当前/全部编辑范围）
            const newPosition = {
                ...position,
                scaleX: clampedScale,
                scaleY: clampedScale,
                rotation: newRotation,
            };
            setCurrentScale(clampedScale);
            setPosition(newPosition);
            if (isBatch) {
                onAllTransform(newPosition);
            } else {
                onTransform(newPosition);
            }
        }
    };

    const handleTouchEnd = () => {
        setTouchStartDistance(null);
        setTouchStartRotation(null);
    };

    // 当背景图片预览地址改变时，更新背景图片的 URL
    useEffect(() => {
        if (!backgroundPreviewUrl) {
            setBackgroundImageUrl("");
            return;
        }
        setIsLoading(true);
        setBackgroundImageUrl(backgroundPreviewUrl);
    }, [backgroundPreviewUrl]);

    // 当背景图片加载完成时结束加载状态
    useEffect(() => {
        if (backgroundImage && backgroundImageStatus === "loaded") {
            setIsLoading(false);
        }
    }, [backgroundImage, backgroundImageStatus]);

    useEffect(() => {
        const preview = previewAreaRef.current;
        if (!preview || !backgroundImage || backgroundImageStatus !== 'loaded') return;
        const fitPreview = () => {
            const scale = Math.min(preview.clientWidth / backgroundImage.naturalWidth, preview.clientHeight / backgroundImage.naturalHeight);
            if (scale <= 0) return;
            setBackgroundImageSize({ width: backgroundImage.naturalWidth * scale, height: backgroundImage.naturalHeight * scale });
            setBackgroundScale(scale);
        };
        fitPreview();
        const observer = new ResizeObserver(fitPreview);
        observer.observe(preview);
        return () => observer.disconnect();
    }, [backgroundImage, backgroundImageStatus]);

    // 当水印图片加载完成且无外部位置时，设置归一化的居中默认位置
    useEffect(() => {
        if (
            watermarkImage &&
            backgroundImage &&
            backgroundImageSize.width > 0 &&
            backgroundImageSize.height > 0 &&
            !currentWatermarkPosition
        ) {
            const metrics = getAdaptiveWatermarkRenderMetrics(
                backgroundImage.naturalWidth,
                backgroundImage.naturalHeight,
                watermarkImage,
                1
            );
            const normalizedW = metrics.width / backgroundImage.naturalWidth;
            const normalizedH = metrics.height / backgroundImage.naturalHeight;
            setPosition((prev) => ({
                id: prev.id,
                x: Math.max(0, Math.min(1 - normalizedW, (1 - normalizedW) / 2)),
                y: Math.max(0, Math.min(1 - normalizedH, (1 - normalizedH) / 2)),
                scaleX: 1,
                scaleY: 1,
                rotation: 0,
            }));
        }
    }, [watermarkImage, backgroundImage, backgroundImageSize, currentWatermarkPosition]);

    // 绘制辅助线
    // 修复：改进位置同步逻辑，避免冲突
    useEffect(() => {
        if (currentWatermarkPosition) {
            setPosition(currentWatermarkPosition);
            setCurrentScale(currentWatermarkPosition.scaleX);
            // 同步更新 selectedPosition 以保持一致性
            const pos = currentWatermarkPosition;
            if (pos.x === 0 && pos.y === 0) setSelectedPosition("topLeft");
            else if (pos.x === 0.5 && pos.y === 0) setSelectedPosition("topCenter");
            else if (pos.x === 1 && pos.y === 0) setSelectedPosition("topRight");
            else if (pos.x === 0 && pos.y === 0.5) setSelectedPosition("middleLeft");
            else if (pos.x === 0.5 && pos.y === 0.5) setSelectedPosition("middleCenter");
            else if (pos.x === 1 && pos.y === 0.5) setSelectedPosition("middleRight");
            else if (pos.x === 0 && pos.y === 1) setSelectedPosition("bottomLeft");
            else if (pos.x === 0.5 && pos.y === 1) setSelectedPosition("bottomCenter");
            else if (pos.x === 1 && pos.y === 1) setSelectedPosition("bottomRight");
        }
    }, [currentWatermarkPosition]);

    const updateWatermarkPosition = (percentX: number, percentY: number) => {
        if (!backgroundImage || !watermarkImage) return;

        // 计算水印图片中心的坐标（百分比）
        const centerX = Math.max(0, Math.min(1, percentX));
        const centerY = Math.max(0, Math.min(1, percentY));

        // 计算实际渲染的水印尺寸 - 与 ImageWithFixedWidth 保持一致
        const renderMetrics = getAdaptiveWatermarkRenderMetrics(
            backgroundImage.naturalWidth,
            backgroundImage.naturalHeight,
            watermarkImage,
            currentScale
        );
        const renderWidth = renderMetrics.width * backgroundScale;
        const renderHeight = renderMetrics.height * backgroundScale;

        // 计算4像素偏移在预览中的对应值
        const pixelOffset = 4;
        const previewOffsetX = backgroundImage
            ? (pixelOffset / backgroundImage.naturalWidth) * backgroundImageSize.width
            : 0;
        const previewOffsetY = backgroundImage
            ? (pixelOffset / backgroundImage.naturalHeight) * backgroundImageSize.height
            : 0;

        // 计算水印图片左上角的坐标（百分比）
        const leftTopX = centerX - renderWidth / 2 / backgroundImageSize.width;
        const leftTopY = centerY - renderHeight / 2 / backgroundImageSize.height;

        // 调整坐标以确保水印不会超出背景图片的范围（添加4像素偏移）
        const adjustedLeftTopX = Math.max(
            previewOffsetX / backgroundImageSize.width,
            Math.min(
                (backgroundImageSize.width - renderWidth - previewOffsetX) /
                    backgroundImageSize.width,
                leftTopX
            )
        );
        const adjustedLeftTopY = Math.max(
            previewOffsetY / backgroundImageSize.height,
            Math.min(
                (backgroundImageSize.height - renderHeight - previewOffsetY) /
                    backgroundImageSize.height,
                leftTopY
            )
        );

        // 设置水印图片的新位置
        const newPosition = {
            id: position.id,
            x: adjustedLeftTopX,
            y: adjustedLeftTopY,
            scaleX: currentScale,
            scaleY: currentScale,
            rotation: 0,
        };

        setPosition(newPosition);

        if (isBatch) {
            onAllTransform(newPosition);
        } else {
            onTransform(newPosition);
        }
    };

    // 处理水印拖动结束事件
    const handleDragEnd = (e: Konva.KonvaEventObject<DragEvent>) => {
        const node = e.target;
        let newX = node.x();
        let newY = node.y();

        if (!backgroundImage || !watermarkImage) return;

        // 计算实际渲染的水印尺寸 - 与 ImageWithFixedWidth 保持一致
        const renderMetrics = getAdaptiveWatermarkRenderMetrics(
            backgroundImage.naturalWidth,
            backgroundImage.naturalHeight,
            watermarkImage,
            currentScale
        );
        const renderWidth = renderMetrics.width * backgroundScale;
        const renderHeight = renderMetrics.height * backgroundScale;

        // 计算4像素偏移在预览中的对应值
        const pixelOffset = 4;
        const previewOffsetX = backgroundImage
            ? (pixelOffset / backgroundImage.naturalWidth) * backgroundImageSize.width
            : 0;
        const previewOffsetY = backgroundImage
            ? (pixelOffset / backgroundImage.naturalHeight) * backgroundImageSize.height
            : 0;

        // 边界检测
        if (newX < previewOffsetX) newX = previewOffsetX;
        if (newY < previewOffsetY) newY = previewOffsetY;
        if (newX + renderWidth > backgroundImageSize.width - previewOffsetX) {
            newX = backgroundImageSize.width - renderWidth - previewOffsetX;
        }
        if (newY + renderHeight > backgroundImageSize.height - previewOffsetY) {
            newY = backgroundImageSize.height - renderHeight - previewOffsetY;
        }

        node.position({ x: newX, y: newY });

        // 计算百分比位置
        const actualX = newX / backgroundImageSize.width;
        const actualY = newY / backgroundImageSize.height;
        const actualRotation = node.rotation();

        const newPosition = {
            id: position.id,
            x: actualX,
            y: actualY,
            scaleX: currentScale,
            scaleY: currentScale,
            rotation: actualRotation,
        };

        setPosition(newPosition);
        setSelectedPosition("");

        if (isBatch) {
            onAllTransform(newPosition);
        } else {
            onTransform(newPosition);
        }

        node.getLayer()?.batchDraw();
    };

    // 处理水印变换结束事件
    const handleTransform = (e: Konva.KonvaEventObject<Event>) => {
        const node = e.target as Konva.Image;
        let newX = node.x();
        let newY = node.y();

        // 采用“累加”缩放逻辑
        const scaleFactor = node.scaleX();
        const nextScale = currentScale * scaleFactor;

        // 立即把节点缩放还原为 1，避免与 fixedWidth 叠加
        node.scaleX(1);
        node.scaleY(1);

        // 用 nextScale 计算预览尺寸做边界限制（与桌面端一致的公式）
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

        // 计算4像素偏移在预览中的对应值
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
        if (newX + previewWatermarkWidth > backgroundImageSize.width - previewOffsetX) {
            newX =
                backgroundImageSize.width - previewWatermarkWidth - previewOffsetX;
        }
        if (newY + previewWatermarkHeight > backgroundImageSize.height - previewOffsetY) {
            newY =
                backgroundImageSize.height - previewWatermarkHeight - previewOffsetY;
        }

        const actualX = newX / backgroundImageSize.width;
        const actualY = newY / backgroundImageSize.height;
        const actualRotation = node.rotation();

        setCurrentScale(nextScale);

    const newPosition = {
        id: position.id,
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
    setSelectedPosition("");
    };

    const handleCenter = () => {
        if (!backgroundImage || !watermarkImage) return;
        const centerX = 0.5;
        const centerY = 0.5;
        const renderMetrics = getAdaptiveWatermarkRenderMetrics(
            backgroundImage.naturalWidth,
            backgroundImage.naturalHeight,
            watermarkImage,
            currentScale
        );
        const renderWidth = renderMetrics.width * backgroundScale;
        const renderHeight = renderMetrics.height * backgroundScale;
        const pixelOffset = 4;
        const previewOffsetX = (pixelOffset / backgroundImage.naturalWidth) * backgroundImageSize.width;
        const previewOffsetY = (pixelOffset / backgroundImage.naturalHeight) * backgroundImageSize.height;
        const leftTopX = centerX - renderWidth / 2 / backgroundImageSize.width;
        const leftTopY = centerY - renderHeight / 2 / backgroundImageSize.height;
        const adjustedLeftTopX = Math.max(
            previewOffsetX / backgroundImageSize.width,
            Math.min(
                (backgroundImageSize.width - renderWidth - previewOffsetX) / backgroundImageSize.width,
                leftTopX
            )
        );
        const adjustedLeftTopY = Math.max(
            previewOffsetY / backgroundImageSize.height,
            Math.min(
                (backgroundImageSize.height - renderHeight - previewOffsetY) / backgroundImageSize.height,
                leftTopY
            )
        );
        const newPos = {
            id: position.id,
            x: adjustedLeftTopX,
            y: adjustedLeftTopY,
            scaleX: currentScale,
            scaleY: currentScale,
            rotation: position.rotation,
        };
        setPosition(newPos);
        if (isBatch) {
            onAllTransform(newPos);
        } else {
            onTransform(newPos);
        }
    };

    // 处理水印点击事件
    const onWatermarkSelect = () => {
        if (watermarkRef.current && transformerRef.current) {
            transformerRef.current.nodes([watermarkRef.current]);
            transformerRef.current.getLayer()?.batchDraw();
        }
    };

    // 修复：处理位置选择变化
    const handlePositionChange = (value: string) => {
        setSelectedPosition(value);
        if (value === "smart") {
            setIsFindingPosition(true);
            void onSmartPosition(isBatch, currentScale)
                .catch((error) => {
                    console.error("智能定位失败:", error);
                    toast.error(error instanceof Error ? error.message : "智能定位失败，请重试");
                })
                .finally(() => {
                    setIsFindingPosition(false);
                    setSelectedPosition("");
                });
            return;
        }
        // 强制应用新选择的位置
        applySelectedPosition(value, true);
    };

    // 处理批量/单独模式切换
    const handleModeChange = (value: string) => {
        setIsBatch(value === "batch");
    };

    // 处理切换图片
    const handlePrevImage = () => {
        if (onPrevImage) {
            onPrevImage();
        }
    };

    const handleNextImage = () => {
        if (onNextImage) {
            onNextImage();
        }
    };

    return (
        <div ref={containerRef} className="relative flex flex-col h-full bg-gray-50 dark:bg-slate-950">
            {/* Header */}
            <header className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900 shadow-sm z-20 dark:border-b dark:border-slate-800">
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={onBack}
                    onPointerDown={() => setIsInteracting(true)}
                    onPointerUp={() => setIsInteracting(false)}
                    onPointerCancel={() => setIsInteracting(false)}
                    onPointerLeave={() => setIsInteracting(false)}
                    className={`-ml-2 group relative w-10 h-10 p-0 overflow-visible hover:bg-transparent ${isInteracting ? 'is-press' : ''}`}
                >
                    {stackPreviews.length > 0 ? (
                        <div className="relative w-full h-full flex items-center justify-center">
                            {stackPreviews.map((preview, index) => (
                                <div
                                    key={preview.id}
                                    className={`absolute w-7 h-7 rounded-sm overflow-hidden border border-white dark:border-slate-700 shadow-sm transition-all duration-300 ease-out origin-bottom
                                        ${index === 0 ? 'z-30' : index === 1 ? 'z-20' : 'z-10'}
                                        ${index === 0 ? 'group-hover:-rotate-[20deg] group-hover:-translate-x-4 group-[.is-press]:-rotate-[20deg] group-[.is-press]:-translate-x-4' : ''}
                                        ${index === 1 ? 'rotate-3 translate-x-[2px] group-hover:rotate-0 group-hover:translate-x-0 group-hover:-translate-y-3 group-[.is-press]:rotate-0 group-[.is-press]:translate-x-0 group-[.is-press]:-translate-y-3' : ''}
                                        ${index === 2 ? 'rotate-6 translate-x-[4px] group-hover:rotate-[20deg] group-hover:translate-x-4 group-[.is-press]:rotate-[20deg] group-[.is-press]:translate-x-4' : ''}
                                    `}
                                >
                                    <img
                                        src={preview.url}
                                        alt="stack"
                                        className="w-full h-full object-cover"
                                    />
                                </div>
                            ))}
                        </div>
                    ) : (
                        <Images className="h-6 w-6 transition-all duration-300 group-hover:scale-110 group-hover:text-blue-600 dark:text-slate-200 dark:group-hover:text-blue-400" />
                    )}
                </Button>
                <div className="font-medium text-lg dark:text-slate-200">
                    {totalImages > 0 ? `第${currentIndex + 1} / ${totalImages}张` : "编辑水印"}
                </div>
                {exportControl}
            </header>

            {isLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-gray-100/80 dark:bg-slate-900/80 z-50">
                    <div className="flex flex-col items-center">
                        <div className="w-10 h-10 border-4 border-t-blue-500 border-r-transparent border-b-transparent border-l-transparent rounded-full animate-spin"></div>
                        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                            加载图片中...
                        </p>
                    </div>
                </div>
            )}
            <div ref={previewAreaRef} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-gray-100 dark:bg-slate-950">
                {/* 左右切换按钮 - Increased Z-Index */}
                {totalImages > 1 && (
                    <>
                        <Button
                            variant="secondary"
                            size="icon"
                            className="absolute left-4 top-1/2 -translate-y-1/2 z-30 bg-white/80 dark:bg-slate-800/80 dark:text-slate-200 backdrop-blur-sm shadow-md rounded-full w-10 h-10"
                            onClick={handlePrevImage}
                            disabled={currentIndex === 0}
                        >
                            <ChevronLeft className="h-6 w-6" />
                        </Button>
                        <Button
                            variant="secondary"
                            size="icon"
                            className="absolute right-4 top-1/2 -translate-y-1/2 z-30 bg-white/80 dark:bg-slate-800/80 dark:text-slate-200 backdrop-blur-sm shadow-md rounded-full w-10 h-10"
                            onClick={handleNextImage}
                            disabled={currentIndex === totalImages - 1}
                        >
                            <ChevronRight className="h-6 w-6" />
                        </Button>
                    </>
                )}

                <Stage
                    ref={stageRef}
                    width={backgroundImageSize.width}
                    height={backgroundImageSize.height}
                    className="bg-gray-100 dark:bg-slate-950"
                    style={{
                        position: 'relative',
                        margin: "0 auto",
                        maxWidth: "100%",
                        maxHeight: "100%",
                    }}
                >
                    <Layer>
                        {backgroundImage && (
                            <KonvaImage
                                image={backgroundImage}
                                width={backgroundImageSize.width}
                                height={backgroundImageSize.height}
                                x={0}
                                y={0}
                            />
                        )}
                        {watermarkBlur && backgroundImage && watermarkImage && (
                            <WatermarkBlurPreview photo={backgroundImage} watermark={watermarkImage}
                                width={backgroundImageSize.width} height={backgroundImageSize.height}
                                position={{...position, scaleX: currentScale}}
                                originalWidth={backgroundOriginalWidth || backgroundImage.naturalWidth} />
                        )}
                        {watermarkImage && (
                            <ImageWithFixedWidth
                                src={watermarkUrl}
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

                                    // 预览尺寸
                                    return (
                                        renderMetrics.width *
                                        backgroundScale
                                    );
                                })()}
                                x={position.x * backgroundImageSize.width}
                                y={position.y * backgroundImageSize.height}
                                // 固定为 1，避免与 fixedWidth 叠加缩放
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
                                onTouchStart={handleTouchStart}
                                onTouchMove={handleTouchMove}
                                onTouchEnd={handleTouchEnd}
                                onDblClick={handleCenter}
                                onDblTap={handleCenter}
                                opacity={watermarkOpacity} // 应用透明度
                                rotation={position.rotation} // 确保旋转属性被传递
                            />
                        )}
                        {transparentWatermarkEnabled && transparentWatermarkImage && backgroundImage && (() => {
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
                                    draggable
                                    onDragEnd={event => {
                                        const node = event.target;
                                        const nextX = Math.max(0, Math.min(maxX, node.x()));
                                        const nextY = Math.max(0, Math.min(maxY, node.y()));
                                        node.position({x: nextX, y: nextY});
                                        onTransparentWatermarkTransform({
                                            x: maxX ? nextX / maxX : 0.5,
                                            y: maxY ? nextY / maxY : 0.5,
                                        });
                                    }}
                                    opacity={transparentWatermarkOpacity}
                                />
                            </>;
                        })()}
                        <Transformer
                            ref={transformerRef}
                            boundBoxFunc={(oldBox, newBox) => {
                                // 限制变换的最小尺寸
                                if (newBox.width < 5 || newBox.height < 5) {
                                    return oldBox;
                                }
                                return newBox;
                            }}
                            enabledAnchors={[
                                "top-left",
                                "top-right",
                                "bottom-left",
                                "bottom-right",
                            ]}
                            rotationSnaps={[0, 90, 180, 270]}
                        />
                        {showGuideLines && <WatermarkGuideLines {...backgroundImageSize} />}
                    </Layer>
                </Stage>
            </div>

            {/* 移动端控制面板 - Tabbed Layout */}
            <div className="bg-white dark:bg-slate-900 border-t dark:border-slate-800 z-20 pb-safe shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
                {/* Contextual Controls Area */}
                <div className="flex max-h-[44dvh] min-h-[60px] items-start justify-center overflow-y-auto px-2 py-2">
                    {activeTab === "transform" && (
                        <div className="w-full max-w-[560px] px-2">
                            <div className="flex flex-col gap-2">
                                {/* 顶部控制组：位置和范围 - 紧凑行 */}
                                <div className="grid grid-cols-2 gap-2">
                                    <div className="bg-gray-50 dark:bg-slate-800/50 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-medium text-gray-500 dark:text-gray-400">水印位置</span>
                                        <Select value={selectedPosition} onValueChange={handlePositionChange}>
                                            <SelectTrigger className="h-6 w-[80px] bg-transparent border-0 shadow-none p-0 text-xs justify-end focus:ring-0">
                                                <SelectValue placeholder="位置" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="smart" disabled={isFindingPosition}>
                                                    {isFindingPosition ? "正在分析图片…" : "智能位置 · 避开复杂区域"}
                                                </SelectItem>
                                                <SelectItem value="topLeft">左上</SelectItem>
                                                <SelectItem value="topCenter">上中</SelectItem>
                                                <SelectItem value="topRight">右上</SelectItem>
                                                <SelectItem value="middleLeft">左中</SelectItem>
                                                <SelectItem value="middleCenter">居中</SelectItem>
                                                <SelectItem value="middleRight">右中</SelectItem>
                                                <SelectItem value="bottomLeft">左下</SelectItem>
                                                <SelectItem value="bottomCenter">下中</SelectItem>
                                                <SelectItem value="bottomRight">右下</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="bg-gray-50 dark:bg-slate-800/50 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-medium text-gray-500 dark:text-gray-400">位置范围</span>
                                        <Select value={isBatch ? 'batch' : 'single'} onValueChange={handleModeChange}>
                                            <SelectTrigger className="h-6 w-[80px] bg-transparent border-0 shadow-none p-0 text-xs justify-end focus:ring-0">
                                                <SelectValue placeholder="范围" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="batch">全部</SelectItem>
                                                <SelectItem value="single">当前</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                {/* 图片旋转 */}
                                <div className="bg-gray-50 dark:bg-slate-800/50 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-[11px] font-medium text-gray-600 dark:text-gray-300">图片旋转{imageRotation ? ` ${imageRotation}°` : ""}</span>
                                        <ScopeToggle label="图片旋转" value={scopes.rotate} onChange={scope => onScopeChange('rotate', scope)} />
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={rotatingImage} onClick={() => onRotateImage(-90)} aria-label="向左旋转 90°"><RotateCcw className="h-3.5 w-3.5" /></Button>
                                        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={rotatingImage} onClick={() => onRotateImage(90)} aria-label="向右旋转 90°"><RotateCw className="h-3.5 w-3.5" /></Button>
                                        <Button type="button" variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={rotatingImage} onClick={() => onRotateImage(180)}>180°</Button>
                                        {imageRotation !== 0 && <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={rotatingImage} onClick={() => onRotateImage(0)}>复原</Button>}
                                    </div>
                                </div>

                                {/* 滑块控制组 - 极简布局 */}
                                <div className="bg-gray-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-3">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">水印透明度<span className="wm-scope-all">全部</span></span>
                                        <Slider value={[watermarkOpacity]} max={1} step={0.01} onValueChange={(v) => setWatermarkOpacity(v[0])} className="w-24 flex-shrink-0" />
                                        <span className="text-xs font-mono text-gray-500 w-7 text-right">{Math.round(watermarkOpacity * 100)}%</span>
                                        {/* <div className="w-px h-3 bg-gray-200 dark:bg-slate-700 mx-1"></div> */}

                                    </div>
                                    {transparentWatermarkEnabled && <div className="flex items-center gap-2">
                                        <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">透明水印</span>
                                        <Slider aria-label="透明水印透明度" value={[transparentWatermarkOpacity]} max={1} step={0.01} onValueChange={(v) => setTransparentWatermarkOpacity(v[0])} className="w-24 flex-shrink-0" />
                                        <span className="text-xs font-mono text-gray-500 w-7 text-right">{Math.round(transparentWatermarkOpacity * 100)}%</span>
                                    </div>}

                                    <div className="flex items-center gap-2">
                                        <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">导出质量<span className="wm-scope-all">全部</span></span>
                                        <Slider value={[quality]} max={1} step={0.01} onValueChange={(v) => setQuality(v[0])} className="w-24 flex-shrink-0" />
                                        <span className="text-xs font-mono text-gray-500 w-7 text-right">{Math.round(quality * 100)}%</span>
                                        {/* <div className="w-px h-3 bg-gray-200 dark:bg-slate-700 mx-1"></div> */}
                                        <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
                                            <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">辅助线</span>
                                            <Switch aria-label="辅助线" checked={showGuideLines} onCheckedChange={onShowGuideLinesChange} />
                                        </label>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="wm-mobile-copyright">版权声明 · EXIF<span className="wm-scope-all">所有图片</span></Label>
                                        <input id="wm-mobile-copyright" className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={copyrightStatement} maxLength={120} onChange={event => setCopyrightStatement(event.target.value)} placeholder="作者或版权信息" />
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === "watermark" && (
                        <div className="w-full flex flex-col gap-4">
                            <div className="space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <Label>水印模式</Label>
                                    <ScopeToggle label="水印类型与素材" value={scopes.mode} onChange={scope => onScopeChange('mode', scope)} />
                                </div>
                                <Select value={watermarkMode} onValueChange={(val: "image" | "mixed" | "text") => setWatermarkMode(val)}>
                                    <SelectTrigger aria-label="水印类型">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="image">图片水印</SelectItem>
                                        <SelectItem value="text">文字水印</SelectItem>
                                        <SelectItem value="mixed">图文水印</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {watermarkMode === "image" ? (
                                <div className="space-y-2">
                                    <Label>上传水印图片</Label>
                                    <ImageUploader onUpload={onWatermarkUpload} fileType="水印" className="w-full">
                                        <Button variant="outline" className="w-full">
                                            <Upload className="w-4 h-4 mr-2" /> 更换图片
                                        </Button>
                                    </ImageUploader>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {watermarkMode === "mixed" && <div className="space-y-2">
                                        <Label>上传图标</Label>
                                        <ImageUploader
                                            onUpload={(files) => {
                                                const reader = new FileReader();
                                                reader.onload = (e) => {
                                                    updateConfig({icon: e.target?.result as string});
                                                };
                                                reader.readAsDataURL(files[0]);
                                            }}
                                            fileType="图标"
                                            className="w-full"
                                        >
                                            <Button variant="outline" className="w-full">
                                                <Upload className="w-4 h-4 mr-2" /> 更换图标
                                            </Button>
                                        </ImageUploader>
                                    </div>}

                                    {lineModel.fields.map((field, index) => <div key={index} className="space-y-2">
                                        <Label>{field.label}</Label>
                                        <WatermarkTextInput type="text" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" title={field.placeholder} aria-label={field.label} maxLength={240} placeholder={field.placeholder} value={field.value} onValueChange={(value) => editLine(index, value)} />
                                    </div>)}
                                    <div className="flex items-center justify-between gap-2 pt-1">
                                        <Label>排版与颜色</Label>
                                        <ScopeToggle label="排版与外观" value={scopes.style} onChange={scope => onScopeChange('style', scope)} />
                                    </div>
                                    <WatermarkColorControl label="文字颜色" value={mixedWatermarkConfig.color} onAuto={onAutoColor}
                                        onChange={color => updateConfig({color})} />
                                    {watermarkMode === "mixed" && <WatermarkColorControl label="Logo颜色" autoLabel="智能" value={mixedWatermarkConfig.iconColor || mixedWatermarkConfig.color} onAuto={onAutoLogoColor}
                                        onChange={iconColor => updateConfig({iconColor})} />}
                                    <WatermarkFontPicker scopeNote="所有图片" label={mixedWatermarkConfig.compactMode?'名称字体':'统一字体'} value={mixedWatermarkConfig.fontId} text={[mixedWatermarkConfig.textLine1,mixedWatermarkConfig.textLine2,mixedWatermarkConfig.singleLineText,mixedWatermarkConfig.compactMode&&!mixedWatermarkConfig.authorFontId?(mixedWatermarkConfig.compactAuthor??'笑谈间气吐霓虹'):''].filter(Boolean).join(' · ')}
                                        onChange={fontId => updateConfig({fontId,captionFontId:fontId})} />
                                    {mixedWatermarkConfig.compactMode && <WatermarkFontPicker scopeNote="所有图片" label="作者字体" value={mixedWatermarkConfig.authorFontId||mixedWatermarkConfig.fontId} text={mixedWatermarkConfig.compactAuthor??'笑谈间气吐霓虹'} onChange={authorFontId=>updateConfig({authorFontId})}/>}
                                    <label className="flex items-center justify-between rounded-lg border border-input px-3 py-2 text-sm" title="显示图案、时代、名称和作者署名"><span>精简模式</span><Switch aria-label="精简模式" checked={Boolean(mixedWatermarkConfig.compactMode)} onCheckedChange={compactMode=>updateConfig({compactMode})}/></label>
                {mixedWatermarkConfig.compactMode && <label className="wm-copyright-field"><span className="wm-label">作者名称</span><input aria-label="作者名称" className="wm-text-input" value={mixedWatermarkConfig.compactAuthor??'笑谈间气吐霓虹'} maxLength={120} onChange={event=>updateConfig({compactAuthor:event.target.value})} placeholder="笑谈间气吐霓虹" /></label>}
                                    <WatermarkLayoutControl config={{...mixedWatermarkConfig,textOnly:watermarkMode==='text'}} onChange={updateConfig}/>
                                </div>
                            )}
                            {transparentWatermarkEnabled && <div className="space-y-3 rounded-xl bg-gray-50 p-3 dark:bg-slate-800/50">
                                <div className="flex items-center justify-between gap-2">
                                    <Label>独立透明水印</Label>
                                    <ScopeToggle label="独立透明水印" value={scopes.transparent} onChange={scope => onScopeChange('transparent', scope)} />
                                </div>
                                <WatermarkColorControl label="独立水印颜色" autoLabel="原色" value={transparentWatermarkColor || '#ffffff'} onAuto={() => onTransparentWatermarkColorChange('transparent')} onChange={onTransparentWatermarkColorChange} />
                                <div className="flex items-center gap-2">
                                    <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">独立水印大小</span>
                                    <Slider aria-label="独立水印大小" value={[transparentWatermarkScale]} min={2} max={8} step={0.01} onValueChange={(v) => setTransparentWatermarkScale(v[0])} className="w-24 flex-shrink-0" />
                                    <span className="text-xs font-mono text-gray-500 w-10 text-right">{Math.round(transparentWatermarkScale * 100)}%</span>
                                </div>
                            </div>}
                        </div>
                    )}


                </div>

                {/* Tab Navigation */}
                <div className="grid grid-cols-2 items-center gap-x-2 gap-y-1 border-t bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                    <Button
                        variant="ghost"
                        className={`flex items-center justify-center gap-2 h-9 rounded-full transition-all ${
                            activeTab === "transform"
                                ? "bg-blue-600 text-white hover:bg-blue-700 hover:text-white"
                                : "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800"
                        }`}
                        onClick={() => onTabChange("transform")}
                    >
                        <Move className="h-3.5 w-3.5" />
                        <span className="text-xs font-medium">调整</span>
                    </Button>
                    <Button
                        variant="ghost"
                        className={`flex items-center justify-center gap-2 h-9 rounded-full transition-all ${
                            activeTab === "watermark"
                                ? "bg-blue-600 text-white hover:bg-blue-700 hover:text-white"
                                : "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-800"
                        }`}
                        onClick={() => onTabChange("watermark")}
                    >
                        <Images className="h-3.5 w-3.5" />
                        <span className="text-xs font-medium">水印</span>
                    </Button>
                    <div className="col-span-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-600 dark:text-gray-300">
                        <label htmlFor="wm-mobile-blur" className="flex items-center gap-1.5">背景模糊<span className="wm-scope-all">全部</span><Switch id="wm-mobile-blur" checked={watermarkBlur} onCheckedChange={setWatermarkBlur}/></label>
                        <div className="flex items-center gap-1.5"><label htmlFor="wm-mobile-transparent">透明水印</label><ScopeToggle label="独立透明水印" value={scopes.transparent} onChange={scope => onScopeChange('transparent', scope)}/><Switch id="wm-mobile-transparent" checked={transparentWatermarkEnabled} onCheckedChange={setTransparentWatermarkEnabled}/></div>
                    </div>
                </div>
            </div>



        </div>
    );
};

export default MobileWatermarkEditor;
