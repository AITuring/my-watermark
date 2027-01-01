import { DEFAULT_FONT_ID, missingFontCharacters, restorePrivateFonts } from "./fonts/registry";
import { applyColorToWatermark, extractDominantColors, getAdaptiveWatermarkRenderMetrics, getWatermarkMaximumScale, fitWatermarkPosition } from "@/utils/watermark-editor";
import { analyzeWatermarkCaption, extractWatermarkCaption } from "./filename-watermark";
import { clearCaptionCorrection, getCaptionCorrection, loadCaptionCorrections, saveCaptionCorrections, setCaptionCorrection, type CaptionCorrectionMap } from "./caption-corrections";
import { resolveWatermarkTypography } from './font-selection';
import { getWatermarkLineModel } from './watermark-lines';
import { rebaseTextWatermarkScale } from './layout-metrics';
import { createSmartWatermark, createSizedTextWatermark } from "./smart-watermark";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from "@/components/ui/dialog";
import { useNavigate } from "react-router-dom";
import {
    adjustBatchSizeAndConcurrency,
} from "@/utils/watermark-common";
import { useDeviceDetect } from "@/hooks";
import {
    ImageType,
    MixedWatermarkConfig,
    WatermarkPosition,
} from "@/types";
import { ArrowRight, Download, Edit, Sparkles } from "lucide-react";
import WatermarkEditor from "@/pages/watermark/components/WatermarkEditor";
import MobileWatermarkEditor from "@/pages/watermark/components/MobileWatermarkEditor";
import VerticalCarousel from "@/pages/watermark/components/VerticalCarousel";
import MobileImageGallery from "@/pages/watermark/components/MobileImageGallery";
import WatermarkUploadHero from "@/pages/watermark/components/WatermarkUploadHero";
import DesktopToolbar from "@/pages/watermark/components/DesktopToolbar";
import ScopeStatusBar, { DEFAULT_SYNC_OPTIONS, type WatermarkSyncOptions } from "./components/ScopeStatusBar";
import {
    reconcileSelectionAfterDelete,
    resolveTargetImages,
    toggleImageSelection,
} from "./selection-scope";
import WatermarkExportMenu from "./components/WatermarkExportMenu";
import CaptionReviewDialog, { type CaptionReviewItem } from "@/pages/watermark/components/CaptionReviewDialog";
import {
    DEFAULT_MIXED_WATERMARK_CONFIG,
    DEFAULT_WATERMARK_URL,
    DEFAULT_TRANSPARENT_WATERMARK_URL,
    DEFAULT_COPYRIGHT_STATEMENT,
    applyWatermarkConfigPatch,
    unifyWatermarkFontPatch,
    buildImagesWithPositions,
    buildWatermarkColorMap,
    buildWatermarkPositions,
    getTopStackPreviews,
} from "@/pages/watermark/helpers";
import { useWatermarkBatchProcessor } from "@/pages/watermark/hooks/useWatermarkBatchProcessor";
import "./watermark.css";
import {
    consumePendingCropTransfer,
    setPendingCropTransfer,
} from "@/utils/crop-transfer";
import { clearFileSession } from "@/utils/file-storage";
import { importWithRecovery } from "@/utils/import-recovery";
import { findSmartWatermarkPosition, loadPositionImage } from "./smart-position";
import { PreviewUrlLease, recoverPreviewUrl } from "@/utils/preview-url-lease";

import type {WatermarkDownloadMode} from './export-downloads';
import { DEFAULT_TRANSPARENT_WATERMARK_POSITION, TRANSPARENT_WATERMARK_ENABLED, TRANSPARENT_WATERMARK_OPACITY, TRANSPARENT_WATERMARK_SCALE } from '@/utils/transparent-watermark';

const DEFAULT_EXPORT_QUALITY = 0.85;
// Fields that hold the watermark's words. They always belong to the current image only
// and are remembered per filename.
const TEXT_CONTENT_KEYS = ['textLine1', 'textLine2', 'singleLineText', 'promoteEra'] as const;
/** Changing the title or caption means a hand-typed one-line text must follow them again. */
function withLineReset(patch: Partial<MixedWatermarkConfig>): Partial<MixedWatermarkConfig> {
    return ('textLine1' in patch || 'textLine2' in patch) && !('singleLineText' in patch) ? {...patch, singleLineText: undefined} : patch;
}

type OversizePromptState = {
    files: File[];
    thresholdBytes: number;
    largestFileSizeBytes: number;
} | null;
type WatermarkMode = "image" | "mixed" | "text";

const Watermark: React.FC = () => {
    const navigate = useNavigate();
    const [images, setImages] = useState<ImageType[]>([]);
    const deviceType = useDeviceDetect();
    const isMobile = deviceType === "mobile";
    const editorHeight = isMobile ? window.innerHeight * 0.6 : Math.max(200,window.innerHeight - 300);

    const [currentImg, setCurrentImg] = useState<ImageType | null>(null);
    const [generatedPreview, setGeneratedPreview] = useState<{key: string; url: string}>();
    // Per-image choices made while scopes.mode is "current".
    const [watermarkModes, setWatermarkModes] = useState<Record<string, WatermarkMode>>({});
    // The one type chosen while scopes.mode is "all"; null keeps the filename-based default.
    const [batchWatermarkMode, setBatchWatermarkMode] = useState<WatermarkMode | null>(null);
    // Image-mode material: one batch default plus images given their own in "current" scope.
    const [storedImageWatermarkUrl, setStoredImageWatermarkUrl] =
        useState<string>(DEFAULT_WATERMARK_URL);
    const [imageWatermarkUrls, setImageWatermarkUrls] = useState<Record<string, string>>({});
    const [baseWatermarkConfig, setBaseWatermarkConfig] =
        useState<MixedWatermarkConfig>({ ...DEFAULT_MIXED_WATERMARK_CONFIG });
    const smartEnabled = true;
    const [previewZoom,setPreviewZoom] = useState(1);
    const [imageTints,setImageTints] = useState<Record<string,string>>({});
    const imageTint = currentImg ? imageTints[currentImg.id] || '' : '';
    const [suggestedColors,setSuggestedColors] = useState<string[]>([]);
    const colorRequest = useRef(0);
    const [settingsPanelOpen,setSettingsPanelOpen] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
    const selectionAnchorRef = useRef<string | null>(null);
    const targetImages = useMemo(
        () => resolveTargetImages(images, selectedIds, currentImg),
        [images, selectedIds, currentImg]
    );
    const [syncOptions, setSyncOptions] = useState(DEFAULT_SYNC_OPTIONS);
    const isAllSelected = images.length > 0 && targetImages.length >= images.length;
    const isMultiSelected = targetImages.length > 1;
    const placementRequest = useRef(0);
    const queuedPlacement = useRef<{imageId:string; placement?:string; scale?:number} | null>(null);
    const exportInFlight = useRef(false);
    const [smartError, setSmartError] = useState("");
    const [fontNotice, setFontNotice] = useState("");
    const [watermarkMaxScale,setWatermarkMaxScale] = useState(12);
    const [smartPending, setSmartPending] = useState(false);
    const [manualConfigs, setManualConfigs] = useState<Record<string, Partial<MixedWatermarkConfig>>>({});
    const [captionCorrections, setCaptionCorrections] = useState<CaptionCorrectionMap>({});
    const [automaticStyle, setAutomaticStyle] = useState<Partial<MixedWatermarkConfig>>({});
    const manualPositions = useRef(new Set<string>());
    const generatedTextScales = useRef(new Map<string,number>());
    useEffect(() => { setCaptionCorrections(loadCaptionCorrections()); }, []);

    const resolveImageMaterial = (imageId: string) => imageWatermarkUrls[imageId] ?? storedImageWatermarkUrl;
    const currentImageMaterial = currentImg ? resolveImageMaterial(currentImg.id) : storedImageWatermarkUrl;

    const resolveImageWatermarkMode = (image: ImageType): WatermarkMode =>
        watermarkModes[image.id]
            ?? batchWatermarkMode
            ?? (extractWatermarkCaption(image.file.name) ? "mixed" : "image");
    const watermarkMode = currentImg ? resolveImageWatermarkMode(currentImg) : 'image';

    const previewKey = `${currentImg?.id}:${watermarkMode}`;
    const watermarkUrl = watermarkMode === 'image' ? currentImageMaterial
        : generatedPreview?.key === previewKey ? generatedPreview.url : '';
    const previewStatus = watermarkMode !== 'image' && !watermarkUrl
        ? smartError || (smartPending ? (watermarkMode === 'mixed' ? '正在生成图文水印…' : '正在生成文字水印…') : '')
        : '';

    const handleWatermarkModeChange = (mode: WatermarkMode) => {
        if (isAllSelected) {
            setBatchWatermarkMode(mode);
            setWatermarkModes({});
        } else if (targetImages.length) {
            setWatermarkModes(previous => {
                const next = { ...previous };
                targetImages.forEach(image => { next[image.id] = mode; });
                return next;
            });
        }
    };

    const getCaptionForImage = (image: ImageType | null) => {
        if (!image) return {};
        const extracted = extractWatermarkCaption(image.file.name);
        return extracted
            ? {...extracted, singleLineOrder:'era-first' as const, ...getCaptionCorrection(captionCorrections, image.file.name)}
            : {};
    };
    const desiredConfig = useMemo(() => ({
        ...baseWatermarkConfig,
        ...getCaptionForImage(currentImg),
        ...(currentImg ? manualConfigs[currentImg.id] : null),
        ...resolveWatermarkTypography(currentImg?.file.name||'',baseWatermarkConfig,currentImg?manualConfigs[currentImg.id]:{},smartEnabled),
    }), [baseWatermarkConfig, currentImg, manualConfigs, smartEnabled, captionCorrections]);
    const mixedWatermarkConfig = {...desiredConfig, ...automaticStyle,
        ...(currentImg ? manualConfigs[currentImg.id] : null),
        ...resolveWatermarkTypography(currentImg?.file.name||'',baseWatermarkConfig,currentImg?manualConfigs[currentImg.id]:{},smartEnabled)};
    const configRef = useRef(mixedWatermarkConfig);
    configRef.current = mixedWatermarkConfig;
    const patchWatermarkConfig = (patch:Partial<MixedWatermarkConfig>) => {
        patch=unifyWatermarkFontPatch(patch);
        patch = withLineReset(patch);
        // Font selection is shared by the whole batch.  Layout/text edits can
        // remain scoped to the current image, while the name/caption/author
        // font choices must never diverge when moving between images.
        const globalFontPatch: Partial<MixedWatermarkConfig> = {};
        for (const key of ['fontId', 'captionFontId', 'authorFontId'] as const) {
            if (patch[key] !== undefined) Object.assign(globalFontPatch, {[key]: patch[key]});
        }
        if (Object.keys(globalFontPatch).length) {
            setBaseWatermarkConfig(previous => ({...previous, ...globalFontPatch}));
            setManualConfigs(previous => {
                const next = {...previous};
                for (const image of images) {
                    next[image.id] = {...(previous[image.id] || {}), ...globalFontPatch};
                }
                return next;
            });
            patch = Object.fromEntries(Object.entries(patch).filter(([key]) => !(key in globalFontPatch))) as Partial<MixedWatermarkConfig>;
        }
        if (!currentImg) {setBaseWatermarkConfig(prev=>({...prev,...patch}));return;}
        const isText = (key: string) => (TEXT_CONTENT_KEYS as readonly string[]).includes(key);
        const textPatch = Object.fromEntries(Object.entries(patch).filter(([key]) => isText(key))) as Partial<MixedWatermarkConfig>;
        const iconPatch: Partial<MixedWatermarkConfig> = patch.icon !== undefined ? { icon: patch.icon } : {};
        const stylePatch = Object.fromEntries(Object.entries(patch).filter(([key]) => !isText(key) && key !== 'icon')) as Partial<MixedWatermarkConfig>;
        const currentId = currentImg.id;
        if (iconPatch.icon !== undefined && isAllSelected) {
            setBaseWatermarkConfig(previous => ({...previous, icon: iconPatch.icon!}));
        }
        if (isAllSelected && (stylePatch.compactMode !== undefined || stylePatch.compactAuthor !== undefined)) {
            setBaseWatermarkConfig(previous => ({
                ...previous,
                ...(stylePatch.compactMode !== undefined ? { compactMode: stylePatch.compactMode } : {}),
                ...(stylePatch.compactAuthor !== undefined ? { compactAuthor: stylePatch.compactAuthor } : {}),
            }));
        }
        const targetIds = targetImages.map(image => image.id);
        setManualConfigs(prev => {
            let next = Object.keys(stylePatch).length ? applyWatermarkConfigPatch(prev, targetIds, stylePatch) : prev;
            if (Object.keys(iconPatch).length) next = applyWatermarkConfigPatch(next, targetIds, iconPatch);
            if (Object.keys(textPatch).length) next = applyWatermarkConfigPatch(next, [currentId], textPatch);
            return next;
        });
        const captionPatch = textPatch;
        if (Object.keys(captionPatch).length) {
            const filename = currentImg.file.name;
            setCaptionCorrections(previous => {
                const next = setCaptionCorrection(previous, filename, captionPatch);
                saveCaptionCorrections(next);
                return next;
            });
        }
    };
    const setMixedWatermarkConfig: React.Dispatch<React.SetStateAction<MixedWatermarkConfig>> = (action) => {
        const next = typeof action === "function" ? action(configRef.current) : action;
        if (!currentImg) { setBaseWatermarkConfig(next); return; }
        const changes: Partial<MixedWatermarkConfig> = {};
        for (const key of Object.keys(next) as (keyof MixedWatermarkConfig)[]) {
            if (next[key] !== configRef.current[key]) Object.assign(changes, {[key]:next[key]});
        }
        Object.assign(changes,unifyWatermarkFontPatch(changes));
        if (Object.keys(changes).length) {
            patchWatermarkConfig(changes);
        }
    };
    const [watermarkPositions, setWatermarkPositions] = useState<
        WatermarkPosition[]
    >([]);
    const [watermarkColorUrls, setWatermarkColorUrls] = useState<
        Record<string, string>
    >({});
    const [uploading, setUploading] = useState(false);
    const [imageUploaderVisible, setImageUploaderVisible] = useState(true);
    const [quality, setQuality] = useState(DEFAULT_EXPORT_QUALITY);
    const [watermarkBlur, setWatermarkBlur] = useState(true);
    const [watermarkOpacity, setWatermarkOpacity] = useState(1);
    // Batch defaults + per-image overrides for the independent transparent watermark (controlled by scopes.transparent).
    const [defaultTransparentEnabled, setDefaultTransparentEnabled] = useState(TRANSPARENT_WATERMARK_ENABLED);
    const [defaultTransparentOpacity, setDefaultTransparentOpacity] = useState(TRANSPARENT_WATERMARK_OPACITY);
    const [defaultTransparentScale, setDefaultTransparentScale] = useState(TRANSPARENT_WATERMARK_SCALE);
    const [defaultTransparentPosition, setDefaultTransparentPosition] = useState(DEFAULT_TRANSPARENT_WATERMARK_POSITION);
    const [transparentWatermarkEnabledById, setTransparentWatermarkEnabledById] = useState<Record<string, boolean>>({});
    const [transparentWatermarkOpacities, setTransparentWatermarkOpacities] = useState<Record<string, number>>({});
    const [transparentWatermarkScales, setTransparentWatermarkScales] = useState<Record<string, number>>({});
    const [transparentWatermarkPositions, setTransparentWatermarkPositions] = useState<Record<string, {x: number; y: number}>>({});
    const currentTransparentWatermarkEnabled = currentImg
        ? transparentWatermarkEnabledById[currentImg.id] ?? defaultTransparentEnabled
        : defaultTransparentEnabled;
    const updateCurrentTransparentWatermarkEnabled = (value: boolean) => {
        if (isAllSelected) {
            setDefaultTransparentEnabled(value);
            setTransparentWatermarkEnabledById({});
        } else if (targetImages.length) {
            setTransparentWatermarkEnabledById(previous => {
                const next = { ...previous };
                targetImages.forEach(image => { next[image.id] = value; });
                return next;
            });
        }
    };
    const currentTransparentWatermarkOpacity = currentImg
        ? transparentWatermarkOpacities[currentImg.id] ?? defaultTransparentOpacity
        : defaultTransparentOpacity;
    const currentTransparentWatermarkScale = currentImg
        ? transparentWatermarkScales[currentImg.id] ?? defaultTransparentScale
        : defaultTransparentScale;
    const currentTransparentWatermarkPosition = currentImg
        ? transparentWatermarkPositions[currentImg.id] ?? defaultTransparentPosition
        : defaultTransparentPosition;
    const updateCurrentTransparentWatermarkOpacity = (value: number) => {
        if (isAllSelected) {
            setDefaultTransparentOpacity(value);
            setTransparentWatermarkOpacities({});
        } else if (targetImages.length) {
            setTransparentWatermarkOpacities(previous => {
                const next = { ...previous };
                targetImages.forEach(image => { next[image.id] = value; });
                return next;
            });
        }
    };
    const updateCurrentTransparentWatermarkScale = (value: number) => {
        if (isAllSelected) {
            setDefaultTransparentScale(value);
            setTransparentWatermarkScales({});
        } else if (targetImages.length) {
            setTransparentWatermarkScales(previous => {
                const next = { ...previous };
                targetImages.forEach(image => { next[image.id] = value; });
                return next;
            });
        }
    };
    const updateCurrentTransparentWatermarkPosition = (position: {x: number; y: number}) => {
        if (!currentImg) return;
        if (!syncOptions.transparentPosition || (!isAllSelected && !isMultiSelected)) {
            setTransparentWatermarkPositions(previous => ({...previous, [currentImg.id]: position}));
        } else if (isAllSelected) {
            setDefaultTransparentPosition(position);
            setTransparentWatermarkPositions({});
        } else if (targetImages.length) {
            setTransparentWatermarkPositions(previous => {
                const next = { ...previous };
                targetImages.forEach(image => { next[image.id] = position; });
                return next;
            });
        }
    };
    const [transparentWatermarkUrl] = useState(DEFAULT_TRANSPARENT_WATERMARK_URL);
    const [transparentWatermarkColor, setTransparentWatermarkColor] = useState('');
    const [transparentWatermarkColorsById, setTransparentWatermarkColorsById] = useState<Record<string, string>>({});
    // Tinted copies of the independent watermark, keyed by color.
    const [transparentTintUrls, setTransparentTintUrls] = useState<Record<string, string>>({});
    const currentTransparentWatermarkColor = currentImg && currentImg.id in transparentWatermarkColorsById
        ? transparentWatermarkColorsById[currentImg.id]
        : transparentWatermarkColor;
    const resolveTransparentWatermarkUrl = (color: string) =>
        color ? transparentTintUrls[color] ?? transparentWatermarkUrl : transparentWatermarkUrl;
    const currentTransparentWatermarkUrl = resolveTransparentWatermarkUrl(currentTransparentWatermarkColor);
    const transparentWatermarkUrlsById = useMemo(() => {
        const result: Record<string, string> = {};
        for (const [id, color] of Object.entries(transparentWatermarkColorsById)) {
            result[id] = color ? transparentTintUrls[color] ?? transparentWatermarkUrl : transparentWatermarkUrl;
        }
        return result;
    }, [transparentWatermarkColorsById, transparentTintUrls, transparentWatermarkUrl]);
    const transparentWatermark = {
        defaultEnabled: defaultTransparentEnabled,
        defaultOpacity: defaultTransparentOpacity,
        defaultScale: defaultTransparentScale,
        defaultPosition: defaultTransparentPosition,
        enabledById: transparentWatermarkEnabledById,
        color: transparentWatermarkColor,
        url: resolveTransparentWatermarkUrl(transparentWatermarkColor),
        urlsById: transparentWatermarkUrlsById,
        opacities: transparentWatermarkOpacities,
        scales: transparentWatermarkScales,
        positions: transparentWatermarkPositions,
    };
    const [copyrightStatement, setCopyrightStatement] = useState(DEFAULT_COPYRIGHT_STATEMENT);
    const [mobileView, setMobileView] = useState<"editor" | "gallery">(
        "editor"
    );
    const [mobileEditorTab, setMobileEditorTab] = useState<'transform' | 'watermark'>('transform');
    const [mobileShowGuides, setMobileShowGuides] = useState(true);
    const [oversizePrompt, setOversizePrompt] =
        useState<OversizePromptState>(null);

    const dropzoneRef = useRef<HTMLDivElement>(null);
    const previewUrlLeaseRef = useRef(new PreviewUrlLease());
    const oversizeDecisionResolverRef = useRef<
        ((decision: "download" | "compress" | "cancel") => void) | null
    >(null);
    const restoreStartedRef = useRef(false);
    const {
        loading,
        downloadFinalizing,
        smoothProgress,
        downloadImagesWithWatermarkBatch,
    } = useWatermarkBatchProcessor({
        watermarkUrl,
        watermarkColorUrls,
        watermarkOpacity,
        watermarkBlur,
        transparentWatermark,
        copyrightStatement,
        quality,
        resolveWatermark: async (item) => {
            const image = images.find(candidate => candidate.id === item.id);
            if (!image) throw new Error("图片不存在");
            const effectiveMode = resolveImageWatermarkMode(image);
            if (effectiveMode === "image") {
                const imageWatermarkUrl = watermarkColorUrls[image.id] || resolveImageMaterial(image.id);
                const imageWatermark = await loadPositionImage(imageWatermarkUrl);
                const sourcePosition = !watermarkModes[image.id] && !manualPositions.current.has(image.id)
                    ? {...item.position, scaleX: 1, scaleY: 1}
                    : item.position;
                return {
                    url: imageWatermarkUrl,
                    position: fitWatermarkPosition(image.width, image.height, imageWatermark, sourcePosition),
                };
            }
            const config = {...baseWatermarkConfig, ...getCaptionForImage(image),
                ...manualConfigs[image.id], ...resolveWatermarkTypography(image.file.name,baseWatermarkConfig,manualConfigs[image.id],smartEnabled),textOnly: effectiveMode === "text"};
            if (smartEnabled) {
                const result = await createSmartWatermark(image, config, manualConfigs[image.id]);
                const manuallyPlaced = manualPositions.current.has(image.id);
                const position = result.url && manuallyPlaced
                    ? fitWatermarkPosition(image.width,image.height,await loadPositionImage(result.url),item.position)
                    : result.position;
                return {url: result.url, position};
            }
            const result=await createSizedTextWatermark(image,config);
            const manuallyPlaced = manualPositions.current.has(image.id);
            const position = result.url
                ? fitWatermarkPosition(image.width,image.height,await loadPositionImage(result.url),manuallyPlaced ? item.position : {...item.position,scaleX:result.scale,scaleY:result.scale})
                : item.position;
            return {url:result.url,position};
        },
        onOversizedFiles: async (files) => {
            await setPendingCropTransfer("compress", files);
            navigate("/compress");
        },
        confirmOversizedFiles: async (payload) => {
            setOversizePrompt(payload);
            return await new Promise<"download" | "compress" | "cancel">((resolve) => {
                oversizeDecisionResolverRef.current = resolve;
            });
        },
    });

    const stackPreviews = useMemo(
        () => getTopStackPreviews(images),
        [images]
    );

    const currentWatermarkPosition = currentImg
        ? watermarkPositions.find((pos) => pos.id === currentImg.id)
        : undefined;
    const currentImageIndex = currentImg
        ? images.findIndex((img) => img.id === currentImg.id)
        : -1;

    const captionReviewItems = useMemo<CaptionReviewItem[]>(() => images.map(image => {
        const analysis = analyzeWatermarkCaption(image.file.name);
        const correction = getCaptionCorrection(captionCorrections, image.file.name);
        const config = {...baseWatermarkConfig, ...getCaptionForImage(image), ...manualConfigs[image.id]};
        // The direction the preview actually chose applies to the image on screen,
        // unless the user picked one for it.
        const layout = manualConfigs[image.id]?.layout
            || (image.id === currentImg?.id ? automaticStyle.layout : undefined)
            || config.layout || baseWatermarkConfig.layout || 'horizontal';
        const mode = resolveImageWatermarkMode(image);
        return {
            id: image.id,
            filename: image.file.name,
            previewUrl: image.previewUrl,
            analysis,
            textLine1: config.textLine1 || '',
            textLine2: config.textLine2 || '',
            model: getWatermarkLineModel({...config, layout}, mode === 'text'),
            imageMode: mode === 'image',
            corrected: Boolean(correction),
        };
    }), [images, captionCorrections, manualConfigs, baseWatermarkConfig, automaticStyle.layout, currentImg?.id, watermarkModes, batchWatermarkMode]);
    const captionPendingCount = captionReviewItems.filter(item => !item.corrected && item.analysis.confidence !== 'high').length;
    // Saves the lines edited in the dialog to their images, and marks every listed image as reviewed.
    const saveCaptionReview = (edits: Record<string, Partial<MixedWatermarkConfig>>) => {
        const patches = Object.fromEntries(Object.entries(edits).map(([id, patch]) => [id, withLineReset(patch)]));
        if (Object.keys(patches).length) setManualConfigs(previous => {
            const next = {...previous};
            for (const [id, patch] of Object.entries(patches)) next[id] = {...previous[id], ...patch};
            return next;
        });
        setCaptionCorrections(previous => {
            let next = previous;
            for (const item of captionReviewItems) {
                next = setCaptionCorrection(next, item.filename, {textLine1: item.textLine1, textLine2: item.textLine2, ...patches[item.id]});
            }
            saveCaptionCorrections(next);
            return next;
        });
    };
    const clearCaptionReview = (ids: string[]) => {
        const selected = new Set(ids);
        setCaptionCorrections(previous => {
            let next = previous;
            for (const item of captionReviewItems) if (selected.has(item.id)) next = clearCaptionCorrection(next, item.filename);
            saveCaptionCorrections(next);
            return next;
        });
        setManualConfigs(previous => {
            const next = {...previous};
            for (const item of captionReviewItems) if (selected.has(item.id)) {
                const entry = {...(next[item.id] || {})};
                for (const key of TEXT_CONTENT_KEYS) delete entry[key];
                next[item.id] = entry;
            }
            return next;
        });
    };

    useEffect(() => {setWatermarkColorUrls({}); setImageTints({}); colorRequest.current++;}, [storedImageWatermarkUrl]);
    useEffect(() => { setAutomaticStyle({}); }, [watermarkMode,currentImg?.id]);

    useEffect(() => {
        let cancelled = false;
        setSmartError("");
        if (watermarkMode === "image") {
            setSmartPending(false);
            setGeneratedPreview(undefined);
            if (currentImg) void loadPositionImage(currentImageMaterial).then(logo=>{
                if(cancelled) return;
                setWatermarkMaxScale(getWatermarkMaximumScale(currentImg.width,currentImg.height,logo));
                setWatermarkPositions(prev=>prev.map(position=>{
                    if (position.id !== currentImg.id) return position;
                    const next = manualPositions.current.has(currentImg.id)
                        ? position
                        : {...position, scaleX: 1, scaleY: 1};
                    return fitWatermarkPosition(currentImg.width,currentImg.height,logo,next);
                }));
            }).catch(error=>{if(!cancelled)setSmartError(error instanceof Error?error.message:"水印加载失败");});
            return () => {cancelled=true;};
        }
        setSmartPending(true);
        const timer = window.setTimeout(async () => {
            try {
                const { createMixedWatermark } = await importWithRecovery(
                    () => import("@/utils/watermark-processing"),
                    "utils:watermark-processing"
                );
                const config = {...desiredConfig, textOnly: watermarkMode === "text"};
                const result = smartEnabled && currentImg
                    ? await createSmartWatermark(currentImg, config, manualConfigs[currentImg.id]) : null;
                const sized = !result&&currentImg?await createSizedTextWatermark(currentImg,config):null;
                const url = result ? result.url : sized?sized.url:await createMixedWatermark(config);
                const logo = url ? await loadPositionImage(url) : null;
                if (!cancelled) {
                    setGeneratedPreview({key: previewKey, url});
                    const missing = missingFontCharacters(config.fontId || DEFAULT_FONT_ID,config.textLine1 + (config.singleLineText ?? ''))
                        + missingFontCharacters(config.captionFontId || DEFAULT_FONT_ID,config.textLine2);
                    setFontNotice(missing ? `所选字体缺少「${[...new Set(Array.from(missing))].join("")}」，这些字使用系统宋体补齐。` : "");
                    setAutomaticStyle(result ? {color:result.config.color, iconColor:result.config.iconColor, layout:result.config.layout} : {});
                    if (logo && currentImg) {
                        const generatedScale=result?.position.scaleX??sized?.scale??1;
                        const previousGeneratedScale=generatedTextScales.current.get(currentImg.id);
                        generatedTextScales.current.set(currentImg.id,generatedScale);
                        setWatermarkMaxScale(getWatermarkMaximumScale(currentImg.width,currentImg.height,logo));
                        setWatermarkPositions(prev => prev.map(position => {
                            if (position.id !== currentImg.id) return position;
                            // A manually moved/resized watermark belongs to this
                            // image. Re-generating the text (for example after
                            // switching away and back) must not replace its
                            // saved scale with the newly generated smart scale.
                            // Keep the saved position and only clamp it if a
                            // changed footprint would otherwise leave the image.
                            const manuallyPlaced = manualPositions.current.has(currentImg.id);
                            // Block-relative scale changes with the layout's width.
                            // Preserve the user's resize ratio, not the old block scale.
                            const rebasedScale=rebaseTextWatermarkScale(position.scaleX,previousGeneratedScale,generatedScale);
                            const next = manuallyPlaced
                                ? {...position,scaleX:rebasedScale,scaleY:rebasedScale}
                                : result?.position ?? {
                                    ...position,
                                    scaleX: sized?.scale ?? position.scaleX,
                                    scaleY: sized?.scale ?? position.scaleY,
                                };
                            return fitWatermarkPosition(currentImg.width,currentImg.height,logo,next);
                        }));
                    }
                }
            } catch (error) {
                console.error("生成文字水印失败", error);
                if (!cancelled) setSmartError(error instanceof Error ? error.message : "无法生成水印，请重试。");
            } finally {
                if (!cancelled) setSmartPending(false);
            }
        }, generatedPreview?.key === previewKey ? 100 : 0);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [watermarkMode, desiredConfig, currentImageMaterial, smartEnabled, currentImg, manualConfigs]);

    useEffect(() => {
        const lease = previewUrlLeaseRef.current;
        lease.retain(images.flatMap(image => {
            const urls: string[] = [];
            if (image.previewUrl) urls.push(image.previewUrl);
            if (image.rawPreviewUrl && image.rawPreviewUrl !== image.previewUrl) {
                urls.push(image.rawPreviewUrl);
            }
            return urls;
        }));
        return () => lease.release();
    }, [images]);

    // Recover URLs invalidated by an earlier session/update, preserving IDs and edits.
    useEffect(() => {
        let cancelled = false;
        void Promise.all(images.map(async image => {
            if (!image.previewUrl) return;
            const previewUrl = await recoverPreviewUrl(image.previewUrl, async () => {
                const [{ createPreviewUrl }, { createLargeJpegBrowserPreview }, { rotatePreviewUrl }] = await Promise.all([
                    import("@/utils/image-loading"),
                    import("@/utils/large-jpeg-browser"),
                    import("@/utils/image-rotation"),
                ]);
                const browserLarge = await createLargeJpegBrowserPreview(image.file);
                const rawUrl = browserLarge ? browserLarge.previewUrl : await createPreviewUrl(image.file);
                const rotation = image.imageRotation ?? 0;
                if (!rotation) return rawUrl;
                try {
                    return await rotatePreviewUrl(rawUrl, rotation);
                } finally {
                    if (rawUrl.startsWith('blob:')) URL.revokeObjectURL(rawUrl);
                }
            });
            if (!previewUrl) return;
            if (cancelled) {
                if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
                return;
            }
            const replace = (candidate: ImageType) => candidate.id === image.id
                && candidate.previewUrl === image.previewUrl
                ? {
                    ...candidate,
                    previewUrl,
                    rawPreviewUrl: (candidate.imageRotation ?? 0) === 0 ? previewUrl : candidate.rawPreviewUrl,
                }
                : candidate;
            setImages(previous => previous.map(replace));
            setCurrentImg(previous => previous ? replace(previous) : previous);
        })).catch(error => {
            if (!cancelled) setSmartError(error instanceof Error ? error.message : "图片预览恢复失败，请重新添加图片。");
        });
        return () => { cancelled = true; };
    }, [images]);

    useEffect(() => {
        return () => {
            if (oversizeDecisionResolverRef.current) {
                oversizeDecisionResolverRef.current("cancel");
                oversizeDecisionResolverRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        if (images.length === 0) {
            setImageUploaderVisible(true);
        }
    }, [images]);

    const handleImagesUpload = async (files: File[]): Promise<boolean> => {
        setUploading(true);
        try {
            const { loadImageData } = await importWithRecovery(
                () => import("@/utils/watermark-processing"),
                "utils:watermark-processing"
            );
            const { images: uploadImages, failedFiles } = await loadImageData(
                files
            );

            if (uploadImages.length === 0) {
                toast.error("没有可用的图片被读取，请检查文件格式后重试。");
                return false;
            }

            const newPositions = buildWatermarkPositions(uploadImages);
            const newColors = buildWatermarkColorMap(uploadImages);
            setWatermarkColorUrls((prev) => ({ ...prev, ...newColors }));

            setImages((prevImages) => {
                if (prevImages.length === 0) {
                    // Start every batch in the default font, regardless of the
                    // first filename, and preserve any manual font choice.
                    const initialFont = DEFAULT_FONT_ID;
                    setBaseWatermarkConfig(previous => previous.fontId || previous.captionFontId
                        ? previous
                        : {...previous, fontId: initialFont, captionFontId: initialFont});
                    setCurrentImg(uploadImages[0]);
                    setSelectedIds(new Set(uploadImages.map((img) => img.id)));
                    selectionAnchorRef.current = uploadImages[0].id;
                    setImageUploaderVisible(false);
                    setWatermarkPositions(newPositions);
                    return uploadImages;
                }

                setSelectedIds((prevSelected) => {
                    if (prevSelected.size >= prevImages.length) {
                        const next = new Set(prevSelected);
                        uploadImages.forEach((img) => next.add(img.id));
                        return next;
                    }
                    return prevSelected;
                });
                setWatermarkPositions((prev) => [...prev, ...newPositions]);
                return [...prevImages, ...uploadImages];
            });

            if (failedFiles.length > 0) {
                const summary =
                    failedFiles.length > 3
                        ? `${failedFiles.slice(0, 3).join("、")} 等 ${
                              failedFiles.length
                          } 张`
                        : failedFiles.join("、");

                toast.warning(
                    `已导入 ${uploadImages.length} 张图片，跳过 ${failedFiles.length} 张不支持或读取失败的图片：${summary}`
                );
            }
            return true;
        } catch (error) {
            console.error("批量上传图片失败:", error);
            toast.error(
                error instanceof Error
                    ? error.message
                    : "批量上传失败，请检查图片文件后重试。"
            );
            return false;
        } finally {
            setUploading(false);
        }
    };

    useEffect(() => {
        if (restoreStartedRef.current) return;
        restoreStartedRef.current = true;

        const restoreImages = async () => {
            void clearFileSession("watermark-images");
            const incomingFiles = await consumePendingCropTransfer("watermark");
            if (incomingFiles.length) {
                await handleImagesUpload(incomingFiles);
            }
        };

        void restoreImages();
    }, []);

    useEffect(() => {
        if (watermarkMode !== "image") void restorePrivateFonts().catch(() => []);
    }, [watermarkMode]);

    const handleSelectImage = (image: ImageType, event?: React.MouseEvent) => {
        setCurrentImg(image);
        if (event?.metaKey || event?.ctrlKey || event?.shiftKey) {
            setSelectedIds((prev) =>
                toggleImageSelection(images, prev, image.id, selectionAnchorRef.current, {
                    shiftKey: event.shiftKey,
                })
            );
            selectionAnchorRef.current = image.id;
            return;
        }
        setSelectedIds((prev) => (prev.size <= 1 ? new Set([image.id]) : prev));
        selectionAnchorRef.current = image.id;
    };

    const handleToggleImageSelection = (image: ImageType, options: { shiftKey?: boolean }) => {
        setSelectedIds((prev) =>
            toggleImageSelection(images, prev, image.id, selectionAnchorRef.current, options)
        );
        selectionAnchorRef.current = image.id;
    };

    const handleSelectAllImages = () => {
        setSelectedIds(new Set(images.map((img) => img.id)));
    };

    const handleSelectOnlyCurrent = () => {
        const id = currentImg?.id ?? images[0]?.id;
        setSelectedIds(id ? new Set([id]) : new Set());
        if (id) selectionAnchorRef.current = id;
    };

    const handleDeleteImage = (id: string) => {
        const remaining = images.filter((img) => img.id !== id);
        const nextCurrent = remaining.length === 0
            ? null
            : (currentImg?.id === id ? remaining[0] : currentImg);
        setImages(remaining);
        setCurrentImg(nextCurrent);
        if (remaining.length === 0) {
            setImageUploaderVisible(true);
            setSelectedIds(new Set());
            selectionAnchorRef.current = null;
        } else {
            setSelectedIds((prev) =>
                reconcileSelectionAfterDelete(remaining, prev, id, nextCurrent?.id ?? null)
            );
        }
    };

    const handleClearImages = () => {
        setImages([]);
        setImageUploaderVisible(true);
        setCurrentImg(null);
        setSelectedIds(new Set());
        selectionAnchorRef.current = null;
    };

    const handleTextColorChange = (color: string) => {
        const targets = targetImages;
        setManualConfigs(prev => {
            const next = {...prev};
            for (const image of targets) {
                const config = {...prev[image.id]};
                if (color === "transparent") delete config.color;
                else config.color = color;
                next[image.id] = config;
            }
            return next;
        });
    };

    const handleLogoColorChange = (color: string) => {
        const targets = targetImages;
        setManualConfigs(prev => {
            const next = {...prev};
            for (const image of targets) {
                const config = {...prev[image.id]};
                if (color === "transparent") delete config.iconColor;
                else config.iconColor = color;
                next[image.id] = config;
            }
            return next;
        });
    };

    const handleTransparentWatermarkColorChange = async (color: string) => {
        const applyColor = (nextColor: string) => {
            if (isAllSelected) {
                setTransparentWatermarkColor(nextColor);
                setTransparentWatermarkColorsById({});
            } else if (targetImages.length) {
                setTransparentWatermarkColorsById(previous => {
                    const next = { ...previous };
                    targetImages.forEach(image => { next[image.id] = nextColor; });
                    return next;
                });
            }
        };
        if (color === 'transparent') {
            applyColor('');
            return;
        }
        try {
            if (!transparentTintUrls[color]) {
                const url = await applyColorToWatermark(transparentWatermarkUrl, color);
                setTransparentTintUrls(previous => ({...previous, [color]: url}));
            }
            applyColor(color);
        } catch {
            setSmartError('独立水印颜色更新失败，请重试');
        }
    };

    useEffect(() => {
        let cancelled = false;
        setSuggestedColors([]);
        if (currentImg?.previewUrl) void loadPositionImage(currentImg.previewUrl).then(image => {
            if (!cancelled) setSuggestedColors(extractDominantColors(image,5).map(item=>'#'+[item.r,item.g,item.b].map(channel=>Math.max(0,Math.min(255,channel)).toString(16).padStart(2,'0')).join('')));
        }).catch(()=>{});
        return () => {cancelled=true;};
    }, [currentImg?.previewUrl]);

    const changeImageTint = async (color: string) => {
        if (!currentImg) return;
        const request = ++colorRequest.current;
        const targetIds = targetImages.map(image => image.id);
        try {
            // Images can carry different materials, so each material is tinted on its own.
            const tinted = new Map<string, string>();
            if (color !== 'transparent') {
                for (const id of targetIds) {
                    const material = resolveImageMaterial(id);
                    if (!tinted.has(material)) tinted.set(material, await applyColorToWatermark(material, color));
                }
            }
            if (request !== colorRequest.current) return;
            setImageTints(previous => {const next = {...previous}; for (const id of targetIds) {if (color === 'transparent') delete next[id]; else next[id] = color;} return next;});
            setWatermarkColorUrls(previous => {
                const next = {...previous};
                for (const id of targetIds) {
                    if (color === 'transparent') delete next[id];
                    else next[id] = tinted.get(resolveImageMaterial(id))!;
                }
                return next;
            });
        } catch {setSmartError('水印颜色更新失败，请重试');}
    };

    const handleWatermarkUpload = (files: File[]) => {
        const reader = new FileReader();
        reader.onload = (event) => {
            const url = event.target?.result as string;
            if (watermarkMode === "image") {
                if (isAllSelected || !currentImg) {
                    setStoredImageWatermarkUrl(url);
                    setImageWatermarkUrls({});
                } else {
                    // A new material drops target images' old tint, as a batch change drops all tints.
                    const ids = targetImages.map(image => image.id);
                    setImageWatermarkUrls(previous => {
                        const next = { ...previous };
                        ids.forEach(id => { next[id] = url; });
                        return next;
                    });
                    setImageTints(previous => {
                        const next = { ...previous };
                        ids.forEach(id => { delete next[id]; });
                        return next;
                    });
                    setWatermarkColorUrls(previous => {
                        const next = { ...previous };
                        ids.forEach(id => { delete next[id]; });
                        return next;
                    });
                }
                return;
            }

            patchWatermarkConfig({icon:url});
        };
        reader.readAsDataURL(files[0]);
    };

    const handleWatermarkTransform = (
        imageId: string,
        position: Omit<WatermarkPosition, "id">
    ) => {
        manualPositions.current.add(imageId);
        // The editor's payload may still carry the previously shown image's
        // id; the saved entry must stay keyed by the image being edited.
        setWatermarkPositions((prev) =>
            prev.map((pos) =>
                pos.id === imageId ? { ...pos, ...position, id: imageId } : pos
            )
        );
        console.log(watermarkPositions, "watermarkPositions");
    };

    const handleAllWatermarkTransform = (
        position: Omit<WatermarkPosition, "id">
    ) => {
        const ids = new Set(targetImages.map(image => image.id));
        targetImages.forEach(image => manualPositions.current.add(image.id));
        setWatermarkPositions((prev) =>
            prev.map((img) =>
                ids.has(img.id)
                    ? {
                        ...position,
                        id: img.id,
                    }
                    : img
            )
        );
    };

    // Image-mode images are measured with their own material; text watermarks only exist for the image on screen.
    const positionWatermarkUrl = (image: ImageType) => resolveImageWatermarkMode(image) === 'image'
        ? watermarkColorUrls[image.id] || resolveImageMaterial(image.id)
        : watermarkUrl;

    const handlePlacementChange = React.useCallback(async (placement?: string, scale?: number) => {
        if (!currentImg) return;
        if (smartPending) {
            queuedPlacement.current = {
                ...(queuedPlacement.current?.imageId === currentImg.id ? queuedPlacement.current : {}),
                imageId:currentImg.id,
                ...(placement ? {placement} : {}), ...(scale !== undefined ? {scale} : {}),
            };
            return;
        }
        if (!watermarkUrl) return;
        const request = ++placementRequest.current;
        try {
            const targets = targetImages;
            const logos = new Map<string, HTMLImageElement>();
            for (const url of new Set(targets.map(positionWatermarkUrl))) logos.set(url, await loadPositionImage(url));
            if (request !== placementRequest.current) return;
            targets.forEach(image => manualPositions.current.add(image.id));
            const ids = new Set(targets.map(image => image.id));
            const anchors: Record<string,[number,number]> = {
                'top-left':[0,0], 'top-mid':[0.5,0], 'top-right':[1,0],
                'mid-left':[0,0.5], center:[0.5,0.5], 'mid-right':[1,0.5],
                'bottom-left':[0,1], 'bottom-mid':[0.5,1], 'bottom-right':[1,1],
            };
            setWatermarkPositions(prev => prev.map(position => {
                if (!ids.has(position.id)) return position;
                const image = targets.find(image => image.id === position.id)!;
                const logo = logos.get(positionWatermarkUrl(image))!;
                const nextScale = Math.min(scale ?? position.scaleX,getWatermarkMaximumScale(image.width,image.height,logo));
                const metrics = getAdaptiveWatermarkRenderMetrics(image.width,image.height,logo,nextScale);
                const maxX = Math.max(0,1-metrics.width/image.width), maxY = Math.max(0,1-metrics.height/image.height);
                const anchor = placement ? anchors[placement] : undefined;
                return {...position,scaleX:nextScale,scaleY:nextScale,
                    x:anchor ? anchor[0]*maxX : Math.min(position.x,maxX),
                    y:anchor ? anchor[1]*maxY : Math.min(position.y,maxY)};
            }));
        } catch(error) { setSmartError(error instanceof Error ? error.message : "位置设置失败"); }
    }, [currentImg,watermarkUrl,smartPending,targetImages,watermarkColorUrls,imageWatermarkUrls,storedImageWatermarkUrl,watermarkModes,batchWatermarkMode]);

    const handleWatermarkScaleChange = (scale:number) => {
        if (watermarkMode !== 'image') {
            patchWatermarkConfig({textScale:Math.max(.1,Math.min(3,scale))});
            return;
        }
        void handlePlacementChange(undefined,scale);
    };

    useEffect(() => {
        if (smartPending || !queuedPlacement.current) return;
        const queued = queuedPlacement.current;
        queuedPlacement.current = null;
        if (queued.imageId === currentImg?.id) void handlePlacementChange(queued.placement,queued.scale);
    }, [smartPending,currentImg?.id,handlePlacementChange]);

    const handleSmartWatermarkPosition = async (
        imageId: string,
        batch: boolean,
        scale: number
    ) => {
        const targets = batch ? targetImages : images.filter((image) => image.id === imageId);
        const positions: WatermarkPosition[] = [];
        for (const image of targets) {
            try {
                if (!image.previewUrl) throw new Error("图片预览不存在");
                const [photo, logo] = await Promise.all([
                    loadPositionImage(image.previewUrl),
                    loadPositionImage(positionWatermarkUrl(image)),
                ]);
                positions.push(findSmartWatermarkPosition(
                    photo, logo, image.id, scale, image.width, image.height
                ));
            } catch (error) {
                console.error(`智能定位失败: ${image.id}`, error);
            }
        }
        if (!positions.length) throw new Error("图片分析失败，请重试");
        positions.forEach(position => manualPositions.current.add(position.id));
        const byId = new Map(positions.map((position) => [position.id, position]));
        setWatermarkPositions((prev) => prev.map((position) => byId.get(position.id) || position));
        if (positions.length !== targets.length) {
            toast.warning(`${targets.length - positions.length} 张图片未能完成智能定位，请手动调整。`);
        }
    };

    const [rotatingImage, setRotatingImage] = useState(false);

    const handleRotateBackground = async (delta: -90 | 90 | 180 | 0, absoluteRotation?: ImageType["imageRotation"]) => {
        if (rotatingImage || !images.length) return;
        const targets = targetImages;
        if (!targets.length) return;

        setRotatingImage(true);
        try {
            const [{ getRotatedDimensions, normalizeImageRotation, rotatePreviewUrl }, { createPreviewUrl }, { createLargeJpegBrowserPreview }] = await Promise.all([
                import("@/utils/image-rotation"),
                import("@/utils/image-loading"),
                import("@/utils/large-jpeg-browser"),
            ]);

            const updates = new Map<string, Partial<ImageType>>();
            await Promise.all(targets.map(async (image) => {
                const rawWidth = image.rawWidth ?? image.width;
                const rawHeight = image.rawHeight ?? image.height;
                let rawPreviewUrl = image.rawPreviewUrl || image.previewUrl || "";
                if (!rawPreviewUrl) {
                    const browserLarge = await createLargeJpegBrowserPreview(image.file);
                    rawPreviewUrl = browserLarge ? browserLarge.previewUrl : await createPreviewUrl(image.file);
                }
                const currentRotation = image.imageRotation ?? 0;
                const nextRotation = absoluteRotation !== undefined
                    ? normalizeImageRotation(absoluteRotation)
                    : delta === 0
                        ? 0
                        : normalizeImageRotation(currentRotation + delta);
                if (nextRotation === currentRotation && image.previewUrl) return;

                let previewUrl: string;
                try {
                    previewUrl = await rotatePreviewUrl(rawPreviewUrl, nextRotation);
                } catch {
                    const browserLarge = await createLargeJpegBrowserPreview(image.file);
                    rawPreviewUrl = browserLarge ? browserLarge.previewUrl : await createPreviewUrl(image.file);
                    previewUrl = await rotatePreviewUrl(rawPreviewUrl, nextRotation);
                }
                const { width, height } = getRotatedDimensions(rawWidth, rawHeight, nextRotation);
                updates.set(image.id, {
                    rawPreviewUrl,
                    rawWidth,
                    rawHeight,
                    imageRotation: nextRotation,
                    previewUrl,
                    width,
                    height,
                });
            }));

            if (updates.size === 0) return;
            setImages(prev => prev.map(img => {
                const patch = updates.get(img.id);
                return patch ? { ...img, ...patch } : img;
            }));
            setCurrentImg(prev => {
                if (!prev) return prev;
                const patch = updates.get(prev.id);
                return patch ? { ...prev, ...patch } : prev;
            });
        } catch (error) {
            console.error("旋转图片失败:", error);
            toast.error(error instanceof Error ? error.message : "旋转图片失败，请重试");
        } finally {
            setRotatingImage(false);
        }
    };

    const handleSyncCurrentToSelected = async (options: WatermarkSyncOptions) => {
        if (!currentImg || targetImages.length <= 1) return;
        const targets = targetImages.filter((img) => img.id !== currentImg.id);
        if (!targets.length) return;
        const targetIds = targets.map((img) => img.id);

        if (options.mode) {
            const mode = resolveImageWatermarkMode(currentImg);
            const material = resolveImageMaterial(currentImg.id);
            setWatermarkModes((prev) => {
                const next = { ...prev };
                targetIds.forEach((id) => { next[id] = mode; });
                return next;
            });
            setImageWatermarkUrls((prev) => {
                const next = { ...prev };
                targetIds.forEach((id) => { next[id] = material; });
                return next;
            });
            if (mixedWatermarkConfig.icon) {
                setManualConfigs((prev) => applyWatermarkConfigPatch(prev, targetIds, { icon: mixedWatermarkConfig.icon }));
            }
        }

        if (options.style) {
            const styleKeys = [
                'layout', 'horizontalPreset', 'verticalPreset', 'color', 'iconColor',
                'letterSpacing', 'lineGap', 'textScale', 'textHorizontalScale',
                'compactMode', 'compactAuthor', 'fontId', 'captionFontId', 'authorFontId',
            ] as const;
            const stylePatch: Partial<MixedWatermarkConfig> = {};
            for (const key of styleKeys) {
                if (mixedWatermarkConfig[key] !== undefined) {
                    Object.assign(stylePatch, { [key]: mixedWatermarkConfig[key] });
                }
            }
            if (Object.keys(stylePatch).length) {
                setManualConfigs((prev) => applyWatermarkConfigPatch(prev, targetIds, stylePatch));
            }
            if (imageTint) {
                await changeImageTint(imageTint);
            }
        }

        if (options.position) {
            const currentPos = watermarkPositions.find((pos) => pos.id === currentImg.id);
            if (currentPos) {
                const idSet = new Set(targetIds);
                targetIds.forEach((id) => manualPositions.current.add(id));
                setWatermarkPositions((prev) => prev.map((pos) => (
                    idSet.has(pos.id) ? { ...currentPos, id: pos.id } : pos
                )));
            }
        }

        if (options.transparent) {
            setTransparentWatermarkEnabledById((prev) => {
                const next = { ...prev };
                targetIds.forEach((id) => { next[id] = currentTransparentWatermarkEnabled; });
                return next;
            });
            setTransparentWatermarkOpacities((prev) => {
                const next = { ...prev };
                targetIds.forEach((id) => { next[id] = currentTransparentWatermarkOpacity; });
                return next;
            });
            setTransparentWatermarkScales((prev) => {
                const next = { ...prev };
                targetIds.forEach((id) => { next[id] = currentTransparentWatermarkScale; });
                return next;
            });
            setTransparentWatermarkColorsById((prev) => {
                const next = { ...prev };
                targetIds.forEach((id) => { next[id] = currentTransparentWatermarkColor; });
                return next;
            });
        }

        if (options.transparentPosition) {
            updateCurrentTransparentWatermarkPosition(currentTransparentWatermarkPosition);
        }

        if (options.rotate) {
            await handleRotateBackground(0, currentImg.imageRotation ?? 0);
        }

        toast.success(`已将当前图设置同步到已选 ${targetImages.length} 张图片`);
    };

    const handleApplyWatermark = async (
        scope: "all" | "selected" | "current" = "all",
        exportMode: WatermarkDownloadMode = "zip",
    ) => {
        if (exportInFlight.current || smartPending) return;
        if (!watermarkUrl) {
            toast.warning(watermarkMode === "image" ? "请上传水印图片！" : "请输入水印文字，并等待预览生成。");
            return;
        }

        const exportTargets = scope === "current"
            ? (currentImg ? [currentImg] : [])
            : scope === "selected"
                ? targetImages
                : images;
        if (!exportTargets.length) {
            toast.warning(scope === "current" ? "请先选择要导出的图片。" : "请先上传图片。");
            return;
        }

        const { batchSize, globalConcurrency } =
            adjustBatchSizeAndConcurrency(exportTargets);

        exportInFlight.current = true;
        try {
            const allImageData = buildImagesWithPositions(exportTargets, watermarkPositions);

            await downloadImagesWithWatermarkBatch(
                allImageData,
                batchSize,
                globalConcurrency,
                exportMode
            );
        } catch (error) {
            console.error("处理水印失败:", error);
            toast.error(error instanceof Error ? error.message : "处理水印失败，请重试。");
        } finally { exportInFlight.current = false; }
    };

    const busy = uploading || loading || downloadFinalizing || Boolean(oversizePrompt);
    const missingText = watermarkMode === 'text'
        && !mixedWatermarkConfig.textLine1.trim()
        && !mixedWatermarkConfig.textLine2.trim()
        && !mixedWatermarkConfig.singleLineText?.trim();
    const exportDisabled = smartPending || Boolean(smartError) || missingText;
    const exportControl = (
        <WatermarkExportMenu
            placement={isMobile ? 'bottom' : 'top'}
            className={isMobile ? 'wm-export-menu--mobile' : undefined}
            onExportCurrent={() => void handleApplyWatermark('current', 'files')}
            onExportSelected={() => void handleApplyWatermark('selected', 'files')}
            onExportAll={() => void handleApplyWatermark('all', 'files')}
            onExportZip={() => void handleApplyWatermark('all', 'zip')}
            loading={loading}
            progress={smoothProgress}
            imageCount={images.length}
            selectedCount={targetImages.length}
            currentDisabled={!currentImg}
            disabled={busy || exportDisabled}
        />
    );

    const resolveOversizeDecision = (decision: "download" | "compress") => {
        oversizeDecisionResolverRef.current?.(decision);
        oversizeDecisionResolverRef.current = null;
        setOversizePrompt(null);
    };

    const formatSizeInMB = (bytes: number) =>
        `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

    const renderMobileUI = () => {
        return (
            <div className="flex h-full min-h-0 flex-col bg-background">
                {mobileView !== "editor" && (
                    <div className="flex justify-between items-center p-3 bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm shadow-sm z-10">
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setMobileView("editor")}
                            className="group"
                        >
                            <Edit className="h-5 w-5 transition-all duration-300 group-hover:scale-110 group-hover:text-blue-600 dark:text-slate-400 dark:group-hover:text-blue-400" />
                        </Button>
                        <div className="text-center font-medium dark:text-slate-200">
                            图片库
                        </div>
                        <div className="w-10" />
                    </div>
                )}

                <div className="flex-1 overflow-hidden relative">
                    {mobileView === "editor" && currentImg ? (
                        <div className="flex h-full min-h-0 flex-col">
                        {watermarkMode !== "image" && <div className="px-2 pt-1"><CaptionReviewDialog pendingCount={captionPendingCount} items={captionReviewItems} onSave={saveCaptionReview} onClear={clearCaptionReview}/></div>}
                        <MobileWatermarkEditor
                            previewKey={previewKey}
                            previewStatus={previewStatus}
                            watermarkUrl={watermarkUrl}
                            activeTab={mobileEditorTab}
                            onTabChange={setMobileEditorTab}
                            showGuideLines={mobileShowGuides}
                            onShowGuideLinesChange={setMobileShowGuides}
                            backgroundOriginalWidth={currentImg.width}
                            backgroundPreviewUrl={currentImg.previewUrl || ""}
                            currentWatermarkPosition={currentWatermarkPosition}
                            onTransform={(position) =>
                                handleWatermarkTransform(currentImg.id, position)
                            }
                            totalImages={images.length}
                            currentIndex={currentImageIndex}
                            onAllTransform={handleAllWatermarkTransform}
                            onSmartPosition={(batch, scale) =>
                                handleSmartWatermarkPosition(currentImg.id, batch, scale)
                            }
                            onPrevImage={() => {
                                if (currentImageIndex > 0) {
                                    setCurrentImg(images[currentImageIndex - 1]);
                                }
                            }}
                            onNextImage={() => {
                                if (currentImageIndex < images.length - 1) {
                                    setCurrentImg(images[currentImageIndex + 1]);
                                }
                            }}
                            watermarkOpacity={watermarkOpacity}
                            setWatermarkOpacity={setWatermarkOpacity}
                            transparentWatermarkEnabled={currentTransparentWatermarkEnabled}
                            setTransparentWatermarkEnabled={updateCurrentTransparentWatermarkEnabled}
                            transparentWatermarkUrl={currentTransparentWatermarkUrl}
                            transparentWatermarkBaseUrl={transparentWatermarkUrl}
                            transparentWatermarkOpacity={currentTransparentWatermarkOpacity}
                            transparentWatermarkScale={currentTransparentWatermarkScale}
                            transparentWatermarkPosition={currentTransparentWatermarkPosition}
                            onTransparentWatermarkTransform={updateCurrentTransparentWatermarkPosition}
                            setTransparentWatermarkOpacity={updateCurrentTransparentWatermarkOpacity}
                            setTransparentWatermarkScale={updateCurrentTransparentWatermarkScale}
                            transparentWatermarkColor={currentTransparentWatermarkColor}
                            onTransparentWatermarkColorChange={color => void handleTransparentWatermarkColorChange(color)}
                            copyrightStatement={copyrightStatement}
                            setCopyrightStatement={setCopyrightStatement}
                            totalCount={images.length}
                            selectedCount={targetImages.length}
                            onSelectAll={handleSelectAllImages}
                            onSelectOnlyCurrent={handleSelectOnlyCurrent}
                            syncOptions={syncOptions}
                            onSyncOptionsChange={setSyncOptions}
                            onSyncCurrentToSelected={handleSyncCurrentToSelected}
                            imageRotation={currentImg?.imageRotation ?? 0}
                            onRotateImage={delta => void handleRotateBackground(delta)}
                            rotatingImage={rotatingImage}
                            batchEditing={isMultiSelected}
                            watermarkBlur={watermarkBlur}
                            setWatermarkBlur={setWatermarkBlur}
                            quality={quality}
                            setQuality={setQuality}
                            onConfigPatch={patchWatermarkConfig}
                            onAutoColor={() => handleTextColorChange("transparent")}
                            onAutoLogoColor={() => handleLogoColorChange("transparent")}
                            watermarkMode={watermarkMode}
                            setWatermarkMode={handleWatermarkModeChange}
                            mixedWatermarkConfig={mixedWatermarkConfig}
                            setMixedWatermarkConfig={setMixedWatermarkConfig}
                            onWatermarkUpload={handleWatermarkUpload}
                            onBack={() => setMobileView("gallery")}
                            stackPreviews={stackPreviews}
                            exportControl={exportControl}
                        />
                        </div>
                    ) : (
                        <MobileImageGallery
                            images={images}
                            currentImageId={currentImg?.id}
                            selectedIds={selectedIds}
                            onSelectImage={handleSelectImage}
                            onToggleSelect={handleToggleImageSelection}
                            onSelectAll={handleSelectAllImages}
                            onSelectOnlyCurrent={handleSelectOnlyCurrent}
                            onDeleteImage={handleDeleteImage}
                            onClearImages={handleClearImages}
                            onImageSelect={() => setMobileView("editor")}
                            onUpload={async (files) => {
                                const wasEmpty = images.length === 0;
                                await handleImagesUpload(files);
                                if (wasEmpty) {
                                    setMobileView("editor");
                                }
                            }}
                        />
                    )}
                </div>
            </div>
        );
    };

    const renderDesktopUI = () => {
        return (
            <div className="flex h-full min-h-0 flex-col overflow-hidden bg-stone-100 dark:bg-slate-950">
                <div className={`wm-desktop-layout flex min-h-0 flex-1 gap-3 p-3 pb-2 ${settingsPanelOpen ? "has-settings-panel" : ""}`}>
                    {images.length > 0 && (
                        <VerticalCarousel
                            images={images}
                            currentImageId={currentImg?.id}
                            selectedIds={selectedIds}
                            onSelectImage={handleSelectImage}
                            onToggleSelect={handleToggleImageSelection}
                            onSelectAll={handleSelectAllImages}
                            onSelectOnlyCurrent={handleSelectOnlyCurrent}
                            onDeleteImage={handleDeleteImage}
                            onClearImages={handleClearImages}
                            setImages={setImages}
                            setImageUploaderVisible={setImageUploaderVisible}
                            setCurrentImg={setCurrentImg}
                            height={editorHeight}
                            onUpload={async (files) => {
                                await handleImagesUpload(files);
                            }}
                        />
                    )}
                    {currentImg && (
                        <WatermarkEditor
                            previewKey={previewKey}
                            previewStatus={previewStatus}
                            watermarkUrl={watermarkUrl}
                            textConfig={watermarkMode === 'image' ? undefined : {...mixedWatermarkConfig, textOnly: watermarkMode === 'text'}}
                            onTextChange={patchWatermarkConfig}
                            backgroundOriginalWidth={currentImg.width}
                            backgroundPreviewUrl={currentImg.previewUrl || ""}
                            currentWatermarkPosition={currentWatermarkPosition}
                            onTransform={(position) =>
                                handleWatermarkTransform(currentImg.id, position)
                            }
                            onAllTransform={handleAllWatermarkTransform}
                            watermarkColor={
                                watermarkMode === 'image' ? watermarkColorUrls[currentImg.id] || "" : ""
                            }
                            previewZoom={previewZoom}
                            onPreviewZoomChange={setPreviewZoom}
                            batchEditing={watermarkMode === "image" && isMultiSelected}
                            watermarkBlur={watermarkBlur}
                            watermarkOpacity={watermarkOpacity}
                            transparentWatermarkEnabled={currentTransparentWatermarkEnabled}
                            transparentWatermarkUrl={currentTransparentWatermarkUrl}
                            transparentWatermarkBaseUrl={transparentWatermarkUrl}
                            transparentWatermarkOpacity={currentTransparentWatermarkOpacity}
                            transparentWatermarkScale={currentTransparentWatermarkScale}
                            transparentWatermarkPosition={currentTransparentWatermarkPosition}
                            onTransparentWatermarkTransform={updateCurrentTransparentWatermarkPosition}
                        />
                    )}
                </div>

                <ScopeStatusBar
                    totalCount={images.length}
                    selectedCount={targetImages.length}
                    currentFilename={currentImg?.file.name}
                    onSelectAll={handleSelectAllImages}
                    onSelectOnlyCurrent={handleSelectOnlyCurrent}
                    syncOptions={syncOptions}
                    onSyncOptionsChange={setSyncOptions}
                    onSyncCurrentToSelected={handleSyncCurrentToSelected}
                />

                <DesktopToolbar
                    imageTint={imageTint}
                    suggestedColors={suggestedColors}
                    onImageTintChange={color=>void changeImageTint(color)}
                    settingsOpen={settingsPanelOpen}
                    onSettingsOpenChange={setSettingsPanelOpen}
                    selectedCount={targetImages.length}
                    totalCount={images.length}
                    imageRotation={currentImg?.imageRotation ?? 0}
                    onRotateImage={delta => void handleRotateBackground(delta)}
                    rotatingImage={rotatingImage}
                    onPlacementChange={placement => void handlePlacementChange(placement)}
                    onSmartPosition={async () => {
                        if (!currentImg) return;
                        try {
                            await handleSmartWatermarkPosition(currentImg.id, isMultiSelected, currentWatermarkPosition?.scaleX || 1);
                        } catch (error) {
                            toast.error(error instanceof Error ? error.message : "智能定位失败，请重试");
                        }
                    }}
                    currentFilename={currentImg?.file.name || ""}
                    maxScale={watermarkMode === 'image' ? watermarkMaxScale : 3}
                    scale={watermarkMode === 'image' ? (currentWatermarkPosition?.scaleX || 1) : (mixedWatermarkConfig.textScale || 1)}
                    onScaleChange={handleWatermarkScaleChange}
                    onAutoColor={() => handleTextColorChange("transparent")}
                    onAutoLogoColor={() => handleLogoColorChange("transparent")}
                    fontNotice={fontNotice}
                    smartPending={smartPending}
                    smartError={smartError}
                    onResetSmart={() => {
                        if (currentImg) {
                            const targets = targetImages;
                            const currentId = currentImg.id, filename = currentImg.file.name;
                            targets.forEach(image => manualPositions.current.delete(image.id));
                            setManualConfigs(prev => {
                                const next = {...prev};
                                targets.forEach(image => {
                                    const kept: Partial<MixedWatermarkConfig> = prev[image.id]?.icon ? {icon:prev[image.id].icon} : {};
                                    // Text is only ever reset on the image being edited.
                                    if (image.id !== currentId) for (const key of TEXT_CONTENT_KEYS) {
                                        if (prev[image.id] && key in prev[image.id]) Object.assign(kept, {[key]: prev[image.id][key]});
                                    }
                                    next[image.id] = kept;
                                });
                                return next;
                            });
                            setCaptionCorrections(previous => {
                                const next = clearCaptionCorrection(previous, filename);
                                saveCaptionCorrections(next);
                                return next;
                            });
                        }
                    }}
                    watermarkMode={watermarkMode}
                    setWatermarkMode={handleWatermarkModeChange}
                    storedImageWatermarkUrl={currentImageMaterial}
                    mixedWatermarkConfig={mixedWatermarkConfig}
                    onConfigPatch={patchWatermarkConfig}
                    onWatermarkUpload={handleWatermarkUpload}
                    watermarkBlur={watermarkBlur}
                    setWatermarkBlur={setWatermarkBlur}
                    quality={quality}
                    setQuality={setQuality}
                    watermarkOpacity={watermarkOpacity}
                    setWatermarkOpacity={setWatermarkOpacity}
                    transparentWatermarkEnabled={currentTransparentWatermarkEnabled}
                    setTransparentWatermarkEnabled={updateCurrentTransparentWatermarkEnabled}
                    transparentWatermarkOpacity={currentTransparentWatermarkOpacity}
                    setTransparentWatermarkOpacity={updateCurrentTransparentWatermarkOpacity}
                    transparentWatermarkScale={currentTransparentWatermarkScale}
                    setTransparentWatermarkScale={updateCurrentTransparentWatermarkScale}
                    transparentWatermarkColor={currentTransparentWatermarkColor}
                    onTransparentWatermarkColorChange={color => void handleTransparentWatermarkColorChange(color)}
                    copyrightStatement={copyrightStatement}
                    setCopyrightStatement={setCopyrightStatement}
                    exportControl={exportControl}
                    captionReviewItems={captionReviewItems}
                    captionPendingCount={captionPendingCount}
                    onSaveCaptionReview={saveCaptionReview}
                    onClearCaptionReview={clearCaptionReview}
                />
            </div>
        );
    };

    const onAddPhotos = async (files: File[]) => { await handleImagesUpload(files); };
    return (
        <div className="wm-workbench relative flex h-[100dvh] w-full min-h-0 flex-col overflow-hidden">
            {(uploading || loading || downloadFinalizing) && (
                <div className="absolute inset-0 z-[60] bg-black/45 backdrop-blur-sm flex items-center justify-center px-4">
                    <div className="bg-white/90 dark:bg-slate-900/90 rounded-xl shadow-xl border border-white/30 px-6 py-5 min-w-[260px]">
                        <div className="flex items-center gap-3">
                            <div className="w-5 h-5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
                            <div className="text-sm font-medium text-slate-700 dark:text-slate-200">
                                {uploading
                                    ? "正在读取图片，请稍候..."
                                    : downloadFinalizing
                                    ? "已提交下载任务，浏览器仍在写入文件..."
                                    : `正在处理图片 ${Math.round(
                                          smoothProgress
                                      )}%`}
                            </div>
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                            {uploading
                                ? "大批量上传时会短暂占用性能"
                                : downloadFinalizing
                                ? "请查看浏览器下载列表中的进度"
                                : "请不要关闭当前页面"}
                        </div>
                    </div>
                </div>
            )}

            <div className="relative min-h-0 flex-1">
                {imageUploaderVisible || !currentImg ? (
                    <WatermarkUploadHero mobile={isMobile} dropzoneRef={dropzoneRef} onUpload={onAddPhotos} />
                ) : isMobile ? renderMobileUI() : renderDesktopUI()}
            </div>
            <Dialog
                open={Boolean(oversizePrompt)}
                onOpenChange={(open) => {
                    if (!open && oversizePrompt) {
                        resolveOversizeDecision("download");
                    }
                }}
            >
                <DialogContent className="[&>button]:hidden">
                    <div className="overflow-hidden rounded-[32px] border border-white/55 bg-[linear-gradient(180deg,rgba(255,255,255,0.96),rgba(248,250,252,0.94))] shadow-[0_30px_120px_rgba(15,23,42,0.22)] backdrop-blur-xl">
                        <div className="relative overflow-hidden px-7 pb-6 pt-7">
                            <div className="absolute inset-x-0 top-0 h-32 bg-[radial-gradient(circle_at_top,rgba(14,165,233,0.18),transparent_58%)]" />
                            <div className="relative space-y-5">
                                <div className="flex items-start gap-4">
                                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-lg shadow-slate-900/15">
                                        <Sparkles className="h-5 w-5" />
                                    </div>
                                    <div className="space-y-2">
                                        <DialogTitle className="text-xl font-semibold text-slate-900">
                                            导出结果偏大
                                        </DialogTitle>
                                        <DialogDescription className="text-sm leading-6 text-slate-600">
                                            {oversizePrompt
                                                ? oversizePrompt.files.length === 1
                                                    ? `这张图生成后约 ${formatSizeInMB(
                                                          oversizePrompt.largestFileSizeBytes
                                                      )}，已经超过 ${formatSizeInMB(
                                                          oversizePrompt.thresholdBytes
                                                      )}。`
                                                    : `${oversizePrompt.files.length} 张图片超过 ${formatSizeInMB(
                                                          oversizePrompt.thresholdBytes
                                                      )}，最大约 ${formatSizeInMB(
                                                          oversizePrompt.largestFileSizeBytes
                                                      )}。`
                                                : ""}
                                        </DialogDescription>
                                    </div>
                                </div>

                                <div className="rounded-[24px] border border-slate-200/80 bg-white/80 p-4 shadow-sm">
                                    <div className="flex items-center justify-between text-sm">
                                        <span className="text-slate-500">接下来怎么处理</span>
                                        <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">
                                            大图更建议先压缩
                                        </span>
                                    </div>
                                    <div className="mt-3 space-y-2 text-sm text-slate-700">
                                        <div className="flex items-center gap-2">
                                            <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-700">
                                                继续下载
                                            </span>
                                            <ArrowRight className="h-4 w-4 text-slate-400" />
                                            <span>保留当前结果，直接下载原始导出图</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="rounded-full bg-slate-900 px-3 py-1 font-medium text-white">
                                                发送到压缩
                                            </span>
                                            <ArrowRight className="h-4 w-4 text-slate-400" />
                                            <span>跳转到压缩页，把图片压小后再下载或发布</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="h-12 rounded-2xl border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                                        onClick={() =>
                                            resolveOversizeDecision("download")
                                        }
                                    >
                                        <Download className="mr-2 h-4 w-4" />
                                        继续下载
                                    </Button>
                                    <Button
                                        type="button"
                                        className="h-12 rounded-2xl bg-slate-900 text-white hover:bg-slate-800"
                                        onClick={() =>
                                            resolveOversizeDecision("compress")
                                        }
                                    >
                                        <Sparkles className="mr-2 h-4 w-4" />
                                        发送到压缩
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default Watermark;
