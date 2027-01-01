import { analyzeWatermarkColor } from './adaptive-color';
import type { ImageType, MixedWatermarkConfig, WatermarkPosition } from '@/types';
import { createTextWatermark } from '@/utils/text-watermark';
import { getImageOpaqueBounds, getAdaptiveWatermarkRenderMetrics } from '@/utils/watermark-editor';
import { findSmartWatermarkPosition, loadPositionImage } from './smart-position';
import { getTextWatermarkScale } from './layout-metrics';

export interface SmartWatermarkResult {
    url: string;
    config: MixedWatermarkConfig;
    position: WatermarkPosition;
}

/** Preview and export share glyph-based sizing, including manually placed text. */
export async function createSizedTextWatermark(image:ImageType,config:MixedWatermarkConfig){
    let generatedFontSize=Math.max(24,config.fontSize*4);
    const url=await createTextWatermark(config,regions=>{
        if(regions[0]?.fontSize)generatedFontSize=regions[0].fontSize;
    });
    if(!url)return {url,scale:1};
    const logo=await loadPositionImage(url),bounds=getImageOpaqueBounds(logo);
    const baseWidth=getAdaptiveWatermarkRenderMetrics(image.width,image.height,logo).width;
    return {url,scale:getTextWatermarkScale(image.width,image.height,bounds,baseWidth,generatedFontSize,config.textScale,config.referenceTextHeight)};
}

/** Compare actual watermark footprints rather than guessing orientation from photo aspect. */
export async function createSmartWatermark(
    image: ImageType,
    config: MixedWatermarkConfig,
    overrides: Partial<MixedWatermarkConfig> = {},
): Promise<SmartWatermarkResult> {
    if (!image.previewUrl) throw new Error('图片预览不存在');
    const photo = await loadPositionImage(image.previewUrl);
    const sample = document.createElement('canvas');
    const factor = 320 / Math.max(photo.naturalWidth, photo.naturalHeight);
    sample.width = Math.max(1, Math.round(photo.naturalWidth * factor));
    sample.height = Math.max(1, Math.round(photo.naturalHeight * factor));
    const context = sample.getContext('2d', {willReadFrequently: true});
    if (!context) throw new Error('无法分析图片');
    context.drawImage(photo, 0, 0, sample.width, sample.height);
    let best: (Omit<SmartWatermarkResult, "url"> & {score: number}) | undefined;
    const chosenDirection=overrides.layout||(overrides.horizontalPreset?'horizontal':overrides.verticalPreset?'vertical':undefined);
    const layouts = chosenDirection ? [chosenDirection] : ['horizontal', 'vertical'] as const;
    for (const layout of layouts) {
        const candidateConfig = {...config, layout, color: '#ffffff'};
        let generatedTextSize = Math.max(24, config.fontSize * 4);
        const draft = await createTextWatermark(candidateConfig, regions => {
            const textRegion = regions.find(region => region.field === 'textLine1' || region.field === 'textLine2');
            if (textRegion?.fontSize && Number.isFinite(textRegion.fontSize)) generatedTextSize = textRegion.fontSize;
        });
        if (!draft) return {url: '', config: candidateConfig, position: {id:image.id,x:0.04,y:0.04,scaleX:1,scaleY:1,rotation:0}};
        const logo = await loadPositionImage(draft);
        const bounds = getImageOpaqueBounds(logo);
        // Resolve ORIGINAL-pixel typography first, then fit the complete block.
        const singleLine = layout==='horizontal' && candidateConfig.horizontalPreset==='single';
        const renderConfig = {...candidateConfig, textHorizontalScale:1};
        const baseWidth = getAdaptiveWatermarkRenderMetrics(image.width, image.height, logo).width;
        const scale = getTextWatermarkScale(image.width,image.height,bounds,baseWidth,generatedTextSize,config.textScale,config.referenceTextHeight);
        const renderFactor=baseWidth*scale/bounds.width;
        let position = findSmartWatermarkPosition(photo, logo, image.id, scale, image.width, image.height, !overrides.color);
        // A clean upper margin benefits from a centered editorial caption. Keep
        // smart placement for busy/central areas so the watermark never covers
        // the subject just to satisfy visual symmetry.
        if (singleLine && (position.y < .28 || position.y > .68)) {
            const watermarkWidth = bounds.width * renderFactor;
            const maxX = Math.max(0, 1 - watermarkWidth / image.width);
            position = {...position, x:Math.max(0,Math.min(maxX,.5 - watermarkWidth / image.width / 2))};
        }
        const x = Math.min(sample.width - 1, Math.floor(position.x * sample.width));
        const y = Math.min(sample.height - 1, Math.floor(position.y * sample.height));
        const width = Math.max(1, Math.min(sample.width - x, Math.ceil(bounds.width * renderFactor * sample.width / image.width)));
        const height = Math.max(1, Math.min(sample.height - y, Math.ceil(bounds.height * renderFactor * sample.height / image.height)));
        const {data} = context.getImageData(x,y,width,height);
        let detail = 0;
        const values: number[] = [];
        for (let i=0;i<data.length;i+=4) {
            const rgb = [data[i],data[i+1],data[i+2]].map(v => { const s=v/255; return s<=0.04045?s/12.92:Math.pow((s+0.055)/1.055,2.4); });
            const lum = rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
            values.push(lum);
            const index=values.length-1;
            if (index%width) detail += Math.abs(lum-values[index-1]);
            if (index>=width) detail += Math.abs(lum-values[index-width]);
        }
        const colorAnalysis = analyzeWatermarkColor(data);
        const color = overrides.color || colorAnalysis.color;
        const centerPenalty = Math.max(0,1-Math.hypot(position.x+width/sample.width/2-0.5,position.y+height/sample.height/2-0.5)*1.4);
        const score = detail / values.length + centerPenalty * 0.06 + (overrides.color ? 0 : (1-colorAnalysis.coverage)*0.5);
        if (!best || score < best.score) {
            // Keep logo tint independent from text. A manual iconColor wins;
            // otherwise the same background analysis supplies a conspicuous
            // automatic logo color for the generated preview and export.
            const iconColor = overrides.iconColor || config.iconColor || colorAnalysis.color;
            const finalConfig = {...renderConfig,color,iconColor};
            best = {config:finalConfig,position,score};
        }
    }
    if (!best) throw new Error('无法生成智能水印');
    return {config: best.config, position: best.position, url: await createTextWatermark(best.config)};
}
