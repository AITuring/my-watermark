import * as SettingsDialog from "@radix-ui/react-dialog";
import { useState, type ReactNode } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SlidersHorizontal, RotateCcw, RotateCw, X, ChevronDown, Sparkles, ArrowUpLeft, ArrowUp, ArrowUpRight, ArrowLeft, CircleDot, ArrowRight, ArrowDownLeft, ArrowDown, ArrowDownRight } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import ImageUploader from "@/components/ImageUploader";
import type { ImageRotation, MixedWatermarkConfig } from "@/types";
import WatermarkContentEditor from "./WatermarkContentEditor";
import WatermarkColorControl from "./WatermarkColorControl";
import WatermarkFontPicker from "./WatermarkFontPicker";
import WatermarkLayoutControl from "./WatermarkLayoutControl";
import WatermarkDirectionSwitch from "./WatermarkDirectionSwitch";
import CaptionReviewDialog, {type CaptionReviewItem} from './CaptionReviewDialog';
import ScopeToggle, {type WatermarkEditScope, type WatermarkEditScopes} from './ScopeToggle';

interface DesktopToolbarProps {
    imageTint: string;
    suggestedColors: string[];
    onImageTintChange: (color:string) => void;
    settingsOpen: boolean;
    onSettingsOpenChange: (open:boolean) => void;
    scopes: WatermarkEditScopes;
    onScopeChange: (key: keyof WatermarkEditScopes, scope: WatermarkEditScope) => void;
    imageRotation: ImageRotation;
    onRotateImage: (delta: -90 | 90 | 180 | 0) => void;
    rotatingImage?: boolean;
    onPlacementChange: (placement: string) => void;
    onSmartPosition: () => Promise<void>;
    currentFilename: string;
    maxScale: number;
    scale: number;
    onScaleChange: (scale:number) => void;
    onAutoColor: () => void;
    onAutoLogoColor: () => void;
    fontNotice: string;
    smartPending: boolean;
    smartError: string;
    onResetSmart: () => void;
    watermarkMode: "image" | "mixed" | "text";
    setWatermarkMode: (mode: "image" | "mixed" | "text") => void;
    storedImageWatermarkUrl: string;
    mixedWatermarkConfig: MixedWatermarkConfig;
    onConfigPatch: (patch:Partial<MixedWatermarkConfig>) => void;
    onWatermarkUpload: (files: File[]) => void;
    watermarkBlur: boolean;
    setWatermarkBlur: (value: boolean) => void;
    quality: number;
    setQuality: (value: number) => void;
    watermarkOpacity: number;
    setWatermarkOpacity: (value: number) => void;
    transparentWatermarkEnabled: boolean;
    setTransparentWatermarkEnabled: (value: boolean) => void;
    transparentWatermarkOpacity: number;
    setTransparentWatermarkOpacity: (value: number) => void;
    transparentWatermarkScale: number;
    setTransparentWatermarkScale: (value: number) => void;
    transparentWatermarkColor: string;
    onTransparentWatermarkColorChange: (color: string) => void;
    copyrightStatement: string;
    setCopyrightStatement: (value: string) => void;
    exportControl: ReactNode;
    captionReviewItems: CaptionReviewItem[];
    captionPendingCount: number;
    onSaveCaptionReview: (edits: Record<string, Partial<MixedWatermarkConfig>>) => void;
    onClearCaptionReview: (ids: string[]) => void;
}

export function WatermarkRange({label,value,min,max,step=0.01,onChange,display}: {
    label:string;value:number;min:number;max:number;step?:number;onChange:(value:number)=>void;display?:string;
}) {
    return <label className="wm-range-field"><span><span>{label}</span><output>{display ?? value}</output></span>
        <input aria-label={label} type="range" value={value} min={min} max={max} step={step} onChange={event=>onChange(Number(event.target.value))}/>
    </label>;
}
const POSITION_GRID = [
    { v: "top-left", icon: ArrowUpLeft, label: "左上" },
    { v: "top-mid", icon: ArrowUp, label: "上中" },
    { v: "top-right", icon: ArrowUpRight, label: "右上" },
    { v: "mid-left", icon: ArrowLeft, label: "左中" },
    { v: "center", icon: CircleDot, label: "居中" },
    { v: "mid-right", icon: ArrowRight, label: "右中" },
    { v: "bottom-left", icon: ArrowDownLeft, label: "左下" },
    { v: "bottom-mid", icon: ArrowDown, label: "下中" },
    { v: "bottom-right", icon: ArrowDownRight, label: "右下" },
] as const;

export default function DesktopToolbar(props: DesktopToolbarProps) {
    const [findingPosition, setFindingPosition] = useState(false);
    const drawerOpen=props.settingsOpen;
    const setDrawerOpen=props.onSettingsOpenChange;
    const {watermarkMode:mode,mixedWatermarkConfig:config}=props;
    const update=props.onConfigPatch;
    const textMode=mode!=='image';
    const status=props.smartError || props.fontNotice || (props.smartPending?'正在更新预览…':'预览已就绪');
    return <>
        <section className="wm-inspector wm-compact-toolbar" aria-label="水印编辑工具" data-mode={mode}>
            <div className="wm-bottom-mode">
                <div className="wm-label-row"><span className="wm-label">水印类型</span><ScopeToggle label="水印类型与素材" value={props.scopes.mode} onChange={scope=>props.onScopeChange('mode',scope)}/></div>
                <Select value={mode} onValueChange={value=>{if(value==='image'||value==='text'||value==='mixed')props.setWatermarkMode(value);}}>
                    <SelectTrigger aria-label="水印类型" className="wm-mode-dropdown"><SelectValue/></SelectTrigger>
                    <SelectContent><SelectItem value="image">图片水印</SelectItem><SelectItem value="text">文字水印</SelectItem><SelectItem value="mixed">图文水印</SelectItem></SelectContent>
                </Select>
            </div>
            {mode!=='text'&&<div className={`wm-material-field ${mode==='image'?'is-image-mode':''}`}><span className="wm-label">{mode==='image'?'水印素材':'水印图标'}</span><ImageUploader onUpload={props.onWatermarkUpload} fileType={mode==='image'?'水印图片':'图标'} className="wm-bottom-logo"><span className="wm-logo-checker"><img src={mode==='image'?props.storedImageWatermarkUrl:config.icon} alt="水印素材缩略图"/></span><span>更换{mode==='image'?'图片':'图标'}</span><ChevronDown size={13}/></ImageUploader></div>}
            {textMode?<div className="wm-bottom-content-field"><span className="wm-label" aria-hidden="true">&nbsp;</span><WatermarkContentEditor key={props.currentFilename} collapsible config={config} onChange={update}/></div>:<div className="wm-bottom-image-note">拖动水印可调整位置</div>}
            {textMode && <div className="wm-bottom-review"><span className="wm-label" aria-hidden="true">&nbsp;</span><CaptionReviewDialog pendingCount={props.captionPendingCount} items={props.captionReviewItems} onSave={props.onSaveCaptionReview} onClear={props.onClearCaptionReview}/></div>}
            {textMode && <div className="wm-bottom-layout"><div className="wm-label-row"><span className="wm-label">排版</span><ScopeToggle label="排版与外观" value={props.scopes.style} onChange={scope=>props.onScopeChange('style',scope)}/></div><WatermarkDirectionSwitch value={config.layout} onChange={layout=>update({layout})}/></div>}
            <div className="wm-bottom-rotate">
                <div className="wm-label-row">
                    <span className="wm-label">旋转{props.imageRotation ? <button type="button" className="wm-rotate-angle-reset" title="点击复原为 0°" onClick={()=>props.onRotateImage(0)}>{props.imageRotation}°</button> : null}</span>
                    <ScopeToggle label="图片旋转" value={props.scopes.rotate} onChange={scope=>props.onScopeChange('rotate',scope)}/>
                </div>
                <div className="wm-rotate-group" role="group" aria-label="旋转背景图片">
                    <button type="button" title="向左旋转 90°" aria-label="向左旋转 90°" disabled={props.rotatingImage} onClick={()=>props.onRotateImage(-90)}><RotateCcw size={14}/></button>
                    <button type="button" title="向右旋转 90°" aria-label="向右旋转 90°" disabled={props.rotatingImage} onClick={()=>props.onRotateImage(90)}><RotateCw size={14}/></button>
                    <button type="button" title="旋转 180°" aria-label="旋转 180°" disabled={props.rotatingImage} onClick={()=>props.onRotateImage(180)}>180°</button>
                </div>
            </div>
            <div className="wm-bottom-protection">
                <div className="wm-bottom-blur"><div className="wm-label-row"><label className="wm-label" htmlFor="wm-bottom-blur" title="背景模糊对所有图片生效">背景模糊<span className="wm-scope-all">全部</span></label></div><div className="wm-bottom-switch-row"><Switch id="wm-bottom-blur" checked={props.watermarkBlur} onCheckedChange={props.setWatermarkBlur}/><span aria-hidden="true">{props.watermarkBlur?'开':'关'}</span></div></div>
                <div className="wm-bottom-blur"><div className="wm-label-row"><label className="wm-label" htmlFor="wm-bottom-transparent">独立透明水印</label><ScopeToggle label="独立透明水印" value={props.scopes.transparent} onChange={scope=>props.onScopeChange('transparent',scope)}/></div><div className="wm-bottom-switch-row"><Switch id="wm-bottom-transparent" checked={props.transparentWatermarkEnabled} onCheckedChange={props.setTransparentWatermarkEnabled}/><span aria-hidden="true">{props.transparentWatermarkEnabled?'开':'关'}</span></div></div>
            </div>
            <div className="wm-bottom-actions"><div className="wm-action-field"><span className="wm-label">调整</span><button type="button" title={status} className="wm-unified-settings" aria-label="水印设置" aria-expanded={drawerOpen} onClick={()=>setDrawerOpen(!drawerOpen)}><SlidersHorizontal size={16}/><span>设置</span></button></div>
            <div className="wm-action-field wm-export-field"><span className="wm-label">导出图片</span>
                {props.exportControl}
            </div></div>
        </section>
        <SettingsDialog.Root modal={false} open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SettingsDialog.Portal>
                <SettingsDialog.Content className="wm-inspector wm-settings-drawer" onPointerDownOutside={event=>event.preventDefault()} onFocusOutside={event=>event.preventDefault()}>
                    <header className="wm-drawer-heading"><div className="wm-drawer-title-row"><SettingsDialog.Title>水印设置</SettingsDialog.Title><SettingsDialog.Description className="sr-only">按区块分别选择作用范围：全部图片或仅当前图片</SettingsDialog.Description></div><SettingsDialog.Close className="wm-drawer-close" aria-label="关闭设置"><X size={18}/></SettingsDialog.Close></header>
                    <div className="wm-drawer-body">
            {textMode && <section className="wm-settings-section wm-typography-grid" aria-label="排版">
                <div className="wm-settings-section-heading"><div className="wm-heading-with-scope"><h3>排版</h3><ScopeToggle label="排版与外观" value={props.scopes.style} onChange={scope=>props.onScopeChange('style',scope)}/></div><div className="wm-auto-fit-row"><label title="显示图案、时代、名称和作者署名"><span>精简模式</span><Switch aria-label="精简模式" checked={Boolean(config.compactMode)} onCheckedChange={compactMode=>update({compactMode})}/></label><button type="button" className="wm-settings-reset" aria-label="恢复自动设置" title="恢复自动大小、排版、位置与颜色" onClick={props.onResetSmart}><RotateCcw size={14}/></button></div></div>
                {config.compactMode && <label className="wm-copyright-field"><span className="wm-label">作者名称</span><input aria-label="作者名称" className="wm-text-input" value={config.compactAuthor??'笑谈间气吐霓虹'} maxLength={120} onChange={event=>update({compactAuthor:event.target.value})} placeholder="笑谈间气吐霓虹" /></label>}
                <WatermarkLayoutControl config={{...config,textOnly:mode==='text'}} onChange={update}/>
                <WatermarkFontPicker scopeNote="所有图片" label={config.compactMode?'名称字体':'统一字体'} value={config.fontId} text={[config.textLine1,config.textLine2,config.singleLineText,config.compactMode&&!config.authorFontId?(config.compactAuthor??'笑谈间气吐霓虹'):''].filter(Boolean).join(' · ')} onChange={fontId=>update({fontId,captionFontId:fontId})}/>
                {config.compactMode && <WatermarkFontPicker scopeNote="所有图片" label="作者字体" value={config.authorFontId||config.fontId} text={config.compactAuthor??'笑谈间气吐霓虹'} onChange={authorFontId=>update({authorFontId})}/>}

                <div className="wm-control-stack"><WatermarkRange label="字距" value={config.letterSpacing??0.1} min={0} max={0.6} step={0.05} display={`${Math.round((config.letterSpacing??0.1)*100)}%`} onChange={letterSpacing=>update({letterSpacing})}/><WatermarkRange label="行列间距" value={config.lineGap??0.55} min={0.1} max={1.2} step={0.05} display={`${Math.round((config.lineGap??0.55)*100)}%`} onChange={lineGap=>update({lineGap})}/></div>
            </section>}
            <section className="wm-settings-section" aria-label={textMode ? "外观" : "外观与位置"}><div className="wm-settings-section-heading"><h3>{textMode ? "外观" : "外观与位置"}</h3><ScopeToggle label="排版与外观" value={props.scopes.style} onChange={scope=>props.onScopeChange('style',scope)}/></div><div className="wm-style-grid">
                {textMode ? <>
                    <WatermarkColorControl label="文字颜色" suggestions={props.suggestedColors} value={config.color} onAuto={props.onAutoColor} onChange={color=>update({color})}/>
                    {mode==='mixed' && <WatermarkColorControl label="Logo颜色" autoLabel="智能" suggestions={props.suggestedColors} value={config.iconColor || config.color} onAuto={props.onAutoLogoColor} onChange={iconColor=>update({iconColor})}/>}
                </> : <WatermarkColorControl label="图片水印颜色" autoLabel="原色" suggestions={props.suggestedColors} value={props.imageTint} onChange={props.onImageTintChange} onAuto={()=>props.onImageTintChange("transparent")}/>}
                <WatermarkRange label="水印透明度" value={props.watermarkOpacity} min={0.05} max={1} step={0.01} display={`${Math.round(props.watermarkOpacity*100)}%`} onChange={props.setWatermarkOpacity}/>
                {!textMode && <>
                    <div className="wm-settings-subheading"><span>水印位置</span><ScopeToggle label="水印位置与大小" value={props.scopes.position} onChange={scope=>props.onScopeChange('position',scope)}/></div>
                    <div className="wm-drawer-position-row">
                        <button type="button" className="wm-smart-pos-btn" disabled={findingPosition} onClick={() => {
                            setFindingPosition(true);
                            void props.onSmartPosition().catch(() => {}).finally(() => setFindingPosition(false));
                        }}><Sparkles size={13}/><span>{findingPosition ? "分析中…" : "智能位置"}</span></button>
                        <div className="wm-drawer-position-grid" role="group" aria-label="九宫格定位">
                            {POSITION_GRID.map(({ v, icon: Icon, label }) => (
                                <button key={v} type="button" title={label} aria-label={label} onClick={() => props.onPlacementChange(v)}><Icon size={13}/></button>
                            ))}
                        </div>
                    </div>
                </>}
                <div className="wm-settings-subheading"><span>独立透明水印</span><ScopeToggle label="独立透明水印" value={props.scopes.transparent} onChange={scope=>props.onScopeChange('transparent',scope)}/></div>
                <WatermarkColorControl label="独立水印颜色" autoLabel="原色" value={props.transparentWatermarkColor || '#ffffff'} onAuto={() => props.onTransparentWatermarkColorChange('transparent')} onChange={props.onTransparentWatermarkColorChange}/>
                <div className="wm-control-stack"><WatermarkRange label="独立水印大小" value={props.transparentWatermarkScale} min={2} max={8} step={0.01} display={`${Math.round(props.transparentWatermarkScale*100)}%`} onChange={props.setTransparentWatermarkScale}/><WatermarkRange label="独立水印透明度" value={props.transparentWatermarkOpacity} min={0} max={1} step={0.01} display={`${Math.round(props.transparentWatermarkOpacity*100)}%`} onChange={props.setTransparentWatermarkOpacity}/></div>
            </div></section>
            <section className="wm-settings-section wm-export-grid" aria-label="导出参数">
                <div className="wm-settings-section-heading"><h3>导出<span className="wm-scope-all">所有图片</span></h3><span className="wm-help" title="保留原图尺寸和文件类型，文件名添加 -mark">原图尺寸</span></div>
                <WatermarkRange label="导出质量" value={props.quality} min={0.1} max={1} display={`${Math.round(props.quality*100)}%`} onChange={props.setQuality}/>
                <label className="wm-copyright-field"><span className="wm-label">版权声明 · EXIF</span><input className="wm-text-input" value={props.copyrightStatement} maxLength={120} onChange={event=>props.setCopyrightStatement(event.target.value)} placeholder="作者或版权信息" /></label>
            </section>
                    </div>
                    <footer className="wm-drawer-footer"><span className={props.smartError?'wm-error':'wm-help'} role="status">{status}</span><span className="wm-help" title={props.currentFilename}>{props.currentFilename}</span></footer>
                </SettingsDialog.Content>
            </SettingsDialog.Portal>
        </SettingsDialog.Root>
    </>;
}
