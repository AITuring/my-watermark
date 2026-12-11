import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { Layer, Stage } from 'react-konva';
import {
    ArrowDown, ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowRight,
    ArrowUp, ArrowUpLeft, ArrowUpRight, CircleDot, Download, Grid3X3, ImagePlus,
} from 'lucide-react';
import ImageAssetPicker from '@/components/ImageAssetPicker';
import { Button } from '@/components/ui/button';
import type { ImageType } from '@/types';
import { getImageOpaqueBounds } from '@/utils/watermark-editor';
import { getQuickWatermarkPlacement, type QuickWatermarkSettings } from '../quick-watermark';
import WatermarkGuideLines from './WatermarkGuideLines';

const POSITIONS = [
    { label: '左上', icon: ArrowUpLeft, x: 0.03, y: 0.03 },
    { label: '上方', icon: ArrowUp, x: 0.5, y: 0.03 },
    { label: '右上', icon: ArrowUpRight, x: 0.97, y: 0.03 },
    { label: '左侧', icon: ArrowLeft, x: 0.03, y: 0.5 },
    { label: '居中', icon: CircleDot, x: 0.5, y: 0.5 },
    { label: '右侧', icon: ArrowRight, x: 0.97, y: 0.5 },
    { label: '左下', icon: ArrowDownLeft, x: 0.03, y: 0.97 },
    { label: '下方', icon: ArrowDown, x: 0.5, y: 0.97 },
    { label: '右下', icon: ArrowDownRight, x: 0.97, y: 0.97 },
];

const QuickWatermarkGuides = memo(function QuickWatermarkGuides() {
    const overlay = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });

    useLayoutEffect(() => {
        const element = overlay.current;
        if (!element) return;
        const measure = () => {
            const { width, height } = element.getBoundingClientRect();
            setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    return (
        <div ref={overlay} className="wm-quick-guides" aria-hidden="true">
            <Stage width={size.width} height={size.height} listening={false}>
                <Layer listening={false}>
                    <WatermarkGuideLines {...size} />
                </Layer>
            </Stage>
        </div>
    );
});

type QuickWatermarkWorkbenchProps = {
    photos: ImageType[];
    photo: ImageType;
    material: HTMLImageElement | undefined;
    materialUrl: string;
    materialLoading: boolean;
    settings: QuickWatermarkSettings;
    onSettingsChange: (patch: Partial<QuickWatermarkSettings>) => void;
    onMaterialChange: (file: File) => void;
    onSelectPhoto: (image: ImageType) => void;
    onDeletePhoto: (id: string) => void;
    onClearPhotos: () => void;
    onAddPhotos: (files: File[]) => Promise<void>;
    onExport: () => void;
    busy: boolean;
};

function QuickWatermarkPreview({ photo, material, settings, onSettingsChange }: Pick<
    QuickWatermarkWorkbenchProps, 'photo' | 'material' | 'settings' | 'onSettingsChange'
>) {
    const frame = useRef<HTMLDivElement>(null);
    const drag = useRef<{ x: number; y: number } | null>(null);
    const placement = material && getQuickWatermarkPlacement(photo, material, settings);
    const crop = material && getImageOpaqueBounds(material);

    const startDrag = (event: PointerEvent<HTMLDivElement>) => {
        if (!event.isPrimary || event.button !== 0) return;
        const mark = event.currentTarget.getBoundingClientRect();
        drag.current = { x: event.clientX - mark.left, y: event.clientY - mark.top };
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId) || !drag.current || !frame.current || !placement) return;
        const bounds = frame.current.getBoundingClientRect();
        const x = (event.clientX - bounds.left - drag.current.x) / (bounds.width * (1 - placement.width));
        const y = (event.clientY - bounds.top - drag.current.y) / (bounds.height * (1 - placement.height));
        onSettingsChange({ anchor: { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) } });
    };

    return (
        <div className="wm-quick-preview" aria-label="水印预览">
            <div
                ref={frame}
                className="wm-quick-photo"
                style={{ width: `min(100cqw, ${photo.width / photo.height * 100}cqh)`, aspectRatio: `${photo.width} / ${photo.height}` }}
            >
                <img className="wm-quick-background" src={photo.previewUrl} alt={photo.file.name} draggable={false} />
                {material && placement && crop && (
                    <div
                        className="wm-quick-mark"
                        title="拖动水印以调整整批的位置"
                        style={{
                            left: `${placement.position.x * 100}%`,
                            top: `${placement.position.y * 100}%`,
                            width: `${placement.width * 100}%`,
                            height: `${placement.height * 100}%`,
                        }}
                        onPointerDown={startDrag}
                        onPointerMove={moveDrag}
                        onLostPointerCapture={() => { drag.current = null; }}
                    >
                        <img
                            src={material.src}
                            aria-hidden="true"
                            alt=""
                            draggable={false}
                            style={{
                                left: `${-crop.x / crop.width * 100}%`,
                                top: `${-crop.y / crop.height * 100}%`,
                                width: `${material.naturalWidth / crop.width * 100}%`,
                                height: `${material.naturalHeight / crop.height * 100}%`,
                                opacity: settings.opacity,
                            }}
                        />
                    </div>
                )}
                {settings.showGuides && <QuickWatermarkGuides />}
            </div>
        </div>
    );
}

export default function QuickWatermarkWorkbench(props: QuickWatermarkWorkbenchProps) {
    const { photos, photo, material, materialUrl, materialLoading, settings, onSettingsChange } = props;

    return (
        <section className="wm-quick-workbench" aria-label="快速加水印工作台">
            <ImageAssetPicker
                images={photos}
                selectedId={photo.id}
                title="照片"
                className="wm-quick-sources"
                headerClassName="wm-quick-sources-header"
                itemsClassName="wm-quick-thumbnails"
                addLabel="添加照片"
                clearLabel="清空照片"
                onSelect={props.onSelectPhoto}
                onDelete={props.onDeletePhoto}
                onClear={props.onClearPhotos}
                onUpload={props.onAddPhotos}
            />
            <QuickWatermarkPreview key={photo.id} photo={photo} material={material} settings={settings} onSettingsChange={onSettingsChange} />
            <div className="wm-quick-controls">
                <div className="wm-quick-material">
                    <span className="wm-quick-label">水印图片</span>
                    <label className="wm-quick-material-picker">
                        <img src={materialUrl} alt="" draggable={false} />
                        <span><ImagePlus size={16} /> 更换水印图</span>
                        <input
                            type="file"
                            accept="image/*"
                            className="sr-only"
                            aria-label="更换水印图"
                            disabled={props.busy}
                            onChange={event => {
                                const file = event.currentTarget.files?.[0];
                                event.currentTarget.value = '';
                                if (file) props.onMaterialChange(file);
                            }}
                        />
                    </label>
                </div>
                <div className="wm-quick-position">
                    <div className="wm-quick-position-heading">
                        <span className="wm-quick-label" id="wm-quick-position-label">位置</span>
                        <button
                            type="button"
                            className="wm-quick-guide-toggle"
                            aria-pressed={settings.showGuides}
                            onClick={() => onSettingsChange({ showGuides: !settings.showGuides })}
                        >
                            <Grid3X3 size={13} aria-hidden="true" />
                            参考线
                        </button>
                    </div>
                    <div className="wm-quick-positions" role="group" aria-labelledby="wm-quick-position-label">
                        {POSITIONS.map(({ label, icon: Icon, x, y }) => (
                            <button
                                type="button"
                                key={label}
                                aria-label={label}
                                title={label}
                                aria-pressed={settings.anchor.x === x && settings.anchor.y === y}
                                onClick={() => onSettingsChange({ anchor: { x, y } })}
                            ><Icon size={15} /></button>
                        ))}
                    </div>
                </div>
                <div className="wm-quick-sliders">
                    <label>
                        <span>大小 <output>{Math.round(settings.scale * 100)}%</output></span>
                        <input aria-label="水印大小" type="range" min={0.25} max={3} step={0.01} value={settings.scale} onChange={event => onSettingsChange({ scale: event.currentTarget.valueAsNumber })} />
                    </label>
                    <label>
                        <span>透明度 <output>{Math.round(settings.opacity * 100)}%</output></span>
                        <input aria-label="水印透明度" type="range" min={0} max={1} step={0.01} value={settings.opacity} onChange={event => onSettingsChange({ opacity: event.currentTarget.valueAsNumber })} />
                    </label>
                </div>
                <Button
                    className="wm-quick-export"
                    onClick={props.onExport}
                    disabled={props.busy || !material || materialLoading}
                >
                    <Download size={16} /> 打包导出 {photos.length} 张
                </Button>
            </div>
        </section>
    );
}
