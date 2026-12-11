import { smoothTexture, normalizeTexture, needsTextureRecovery, textureDifference } from './texture-recovery';
import { perspectiveSourceCrop, rectifyCanvas, type Point } from './perspective';
import type LibRaw from 'libraw-wasm';
import { needsShapeRecovery, shapeRecoverySize, restoreShapeCoordinates } from './shape-recovery';
import { orderLines } from './result-layout';
import { recognitionQuality, needsDetailedPass, preferDetailedPass } from './recognition-policy';
import { PaddleClient } from './paddle-client';
const BASE = '/ocr/assets/v2';
export type Layout = 'auto' | 'horizontal' | 'vertical';
let client: PaddleClient | undefined;
let generation = 0;
const GAMMA_065_LUT = Uint8Array.from({ length: 256 }, (_, value) => Math.round(255 * Math.pow(value / 255, 0.65)));
const RAW = /\.(arw|nef|nrw|cr2|cr3|dng|raf|orf|rw2|pef|srw|raw|rwl|3fr|iiq|kdc|mos|mrw|erf|sr2|srf|x3f)$/i;
function canvas(width: number, height: number) {
    const result = document.createElement('canvas'); result.width = width; result.height = height; return result;
}
function bound(source: CanvasImageSource, width: number, height: number, limit = 4096) {
    const scale = Math.min(1, limit / Math.max(width, height));
    const target = canvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    const context = target.getContext('2d')!; context.fillStyle = '#fff'; context.fillRect(0, 0, target.width, target.height); context.drawImage(source, 0, 0, target.width, target.height);
    return target;
}
async function bitmap(blob: Blob) {
    const image = await createImageBitmap(blob);
    try { return bound(image, image.width, image.height); } finally { image.close(); }
}
async function decode(file: File): Promise<HTMLCanvasElement> {
    if (RAW.test(file.name)) {
        const module = await import(/* @vite-ignore */ `${BASE}/raw/index.js`) as { default: typeof LibRaw };
        const raw = new module.default();
        try {
            await raw.open(new Uint8Array(await file.arrayBuffer()), { halfSize: true, useCameraWb: true, outputBps: 8 });
            const thumbnail = await raw.thumbnailData().catch(() => undefined);
            if (thumbnail?.format === 'jpeg' && Math.max(thumbnail.width, thumbnail.height) >= 1600) {
                try { return await bitmap(new Blob([new Uint8Array(thumbnail.data)], { type: 'image/jpeg' })); } catch { /* Decode sensor data below. */ }
            }
            const pixels = await raw.imageData();
            if (!pixels || pixels.bits !== 8 || pixels.width * pixels.height > 40_000_000) throw new Error('此 RAW 无法在当前浏览器解码，请转换为 JPEG/TIFF 后重试。');
            const rgba = new Uint8ClampedArray(pixels.width * pixels.height * 4);
            for (let i = 0; i < pixels.width * pixels.height; i++) {
                rgba[i*4] = pixels.data[i*pixels.colors]; rgba[i*4+1] = pixels.data[i*pixels.colors+Math.min(1,pixels.colors-1)]; rgba[i*4+2] = pixels.data[i*pixels.colors+Math.min(2,pixels.colors-1)]; rgba[i*4+3] = 255;
            }
            const decoded = canvas(pixels.width, pixels.height); decoded.getContext('2d')!.putImageData(new ImageData(rgba, pixels.width, pixels.height), 0, 0);
            const result = bound(decoded, decoded.width, decoded.height); decoded.width = decoded.height = 1; return result;
        } finally { raw.dispose(); }
    }
    try { return await bitmap(file); } catch {
        if (/\.tiff?$/i.test(file.name)) {
            const { default: UTIF } = await import('utif');
            const data = await file.arrayBuffer(); const pages = UTIF.decode(data);
            if (!pages.length) throw new Error('TIFF 文件没有可读取的图片。');
            UTIF.decodeImage(data, pages[0]);
            const page = pages[0];
            const width = Number(page.width), height = Number(page.height);
            if (width * height > 40_000_000) throw new Error('TIFF 超过浏览器工作内存限制，请先缩小。');
            const decoded = canvas(width, height); decoded.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(UTIF.toRGBA8(page)), width, height), 0, 0);
            const result = bound(decoded, decoded.width, decoded.height); decoded.width = decoded.height = 1; return result;
        }
        if (/\.hei[cf]$/i.test(file.name)) {
            const { default: decodeHeic } = await import('heic-decode');
            const data = await decodeHeic({ buffer: new Uint8Array(await file.arrayBuffer()) });
            if (data.width * data.height > 40_000_000) throw new Error('HEIC 超过浏览器工作内存限制，请先缩小。');
            const decoded = canvas(data.width, data.height); decoded.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data.data), data.width, data.height), 0, 0);
            const result = bound(decoded, data.width, data.height); decoded.width = decoded.height = 1; return result;
        }
        throw new Error('当前浏览器无法解码此文件，请转换为 JPEG/PNG 后重试。');
    }
}
export async function recognizeBrowser(file: File, layout: Layout, enhance: boolean, progress: (message: string) => void, fineDetail = false) {
    const runGeneration = generation;
    const started=performance.now();progress('正在浏览器中解码图片…');
    const image=await decode(file);
    try {
        if (runGeneration !== generation) throw new Error('OCR 任务已取消。');
        const previewCanvas=bound(image,image.width,image.height,1600);
        const preview=previewCanvas.toDataURL('image/jpeg',.85);
        previewCanvas.width=previewCanvas.height=1;
        const engine=client || (client=new PaddleClient());
        progress('正在检测文字、校正透视并识别…');
        const detectionLimit=fineDetail ? 2048 : 1280;
        let result=await engine.predict(image,{textDetLimitSideLen:detectionLimit,textDetLimitType:'max',textRecScoreThresh:.55});
        if (!fineDetail && needsDetailedPass(result.items,Math.max(image.width,image.height))) {
            progress('正在复核倾斜展牌的小字…');
            const detailed=await engine.predict(image,{textDetLimitSideLen:2048,textDetLimitType:'max',textRecScoreThresh:.55});
            if (preferDetailedPass(result.items,detailed.items)) result=detailed;
        }
        let mean=255;
        if (enhance) {
            const sample=bound(image,image.width,image.height,256);
            const rgba=sample.getContext('2d')!.getImageData(0,0,sample.width,sample.height).data;
            let sum=0;for(let i=0;i<rgba.length;i+=4)sum+=rgba[i]*.2126+rgba[i+1]*.7152+rgba[i+2]*.0722;
            mean=sum/(rgba.length/4);sample.width=sample.height=1;
            if (mean<65) {
                progress('正在比较暗图增强结果…');
                const improved=canvas(image.width,image.height),ctx=improved.getContext('2d')!;
                // Gamma lifts shadows without the old fixed exposure clipping white labels.
                ctx.drawImage(image,0,0);const data=ctx.getImageData(0,0,image.width,image.height);
                for(let i=0;i<data.data.length;i+=4){data.data[i]=GAMMA_065_LUT[data.data[i]];data.data[i+1]=GAMMA_065_LUT[data.data[i+1]];data.data[i+2]=GAMMA_065_LUT[data.data[i+2]];}
                ctx.putImageData(data,0,0);
                try {const candidate=await engine.predict(improved,{textDetLimitSideLen:detectionLimit,textDetLimitType:'max',textRecScoreThresh:.55});if(recognitionQuality(candidate.items)>recognitionQuality(result.items))result=candidate;}
                finally {improved.width=improved.height=1;}
            }
        }
        if (enhance && needsTextureRecovery(result.items,image.width,image.height,mean,layout)) {
            if(runGeneration!==generation)throw new Error('OCR 任务已取消。');
            const context=image.getContext('2d')!;
            const pixels=context.getImageData(0,0,image.width,image.height);
            const smoothed=smoothTexture(pixels.data,image.width,image.height);
            // Avoid another inference pass on smooth/plain backgrounds.
            if(textureDifference(pixels.data,smoothed)>=6) {
                progress('正在复核织物纹理背景上的文字…');
                const cleaned=canvas(image.width,image.height);
                try {
                    pixels.data.set(normalizeTexture(smoothed));
                    cleaned.getContext('2d')!.putImageData(pixels,0,0);
                    const candidate=await engine.predict(cleaned,{textDetLimitSideLen:detectionLimit,textDetLimitType:'max',textRecScoreThresh:.55});
                    if(candidate.items.length===result.items.length && recognitionQuality(candidate.items)>recognitionQuality(result.items)*1.03)result=candidate;
                } finally {cleaned.width=cleaned.height=1;}
            }
        }
        if (!fineDetail && enhance && needsShapeRecovery(result.items,image.width,image.height,mean,layout)) {
            const baselineQuality=recognitionQuality(result.items);
            for (const [index,stretch] of [2,3].entries()) {
                if(runGeneration!==generation)throw new Error('OCR 任务已取消。');
                progress(`正在恢复斜拍字形（${index+1}/2）…`);
                const size=shapeRecoverySize(image.width,image.height,stretch);
                const recovered=canvas(size.width,size.height);
                try {
                    const context=recovered.getContext('2d')!;
                    context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
                    context.drawImage(image,0,0,size.width,size.height);
                    const candidate=await engine.predict(recovered,{textDetLimitSideLen:detectionLimit,textDetLimitType:'max',textRecScoreThresh:.55});
                    const score=recognitionQuality(candidate.items);
                    if(score>Math.max(8,baselineQuality*1.1) && score>recognitionQuality(result.items)+.5 && candidate.items.length>=result.items.length*.75) {
                        result={...candidate,items:restoreShapeCoordinates(candidate.items,image.width,image.height,size.width,size.height)};
                    }
                } finally { recovered.width=recovered.height=1; }
            }
        }
        const ordered=orderLines(result.items,image.width,image.height,layout);
        return {...ordered,text:ordered.lines.map(line=>line.text).join('\n'),preview,elapsedMs:Math.round(performance.now()-started),engine:'PP-OCRv5 mobile'};
    } catch(error) {client?.dispose();client=undefined;throw error;}
    finally {image.width=image.height=1;}
}
export async function disposeBrowserEngine() {generation+=1;client?.dispose();client=undefined;}

// Decode details only when the user opens the review view; keep batch rows small.
export async function createReviewImage(file: File): Promise<Blob> {
    const image=await decode(file);
    try {
        return await new Promise<Blob>((resolve,reject)=>image.toBlob(blob=>blob ? resolve(blob) : reject(new Error('无法生成校对图片')),'image/jpeg',.95));
    } finally { image.width=image.height=1; }
}

export type CorrectionSource = {
    preview: HTMLCanvasElement;
    width: number; height: number;
    rectify: (points: Point[], stretch: number) => Promise<HTMLCanvasElement>;
    dispose: () => void;
};
export async function decodeCorrectionSource(file: File): Promise<CorrectionSource> {
    let encoded: Blob | undefined = file;
    if (RAW.test(file.name)) {
        const module=await import(/* @vite-ignore */ `${BASE}/raw/index.js`) as { default: typeof LibRaw };
        const raw=new module.default();
        try {
            await raw.open(new Uint8Array(await file.arrayBuffer()),{halfSize:true,useCameraWb:true,outputBps:8});
            const thumbnail=await raw.thumbnailData().catch(()=>undefined);
            encoded=thumbnail?.format==='jpeg' && Math.max(thumbnail.width,thumbnail.height)>=1600 ? new Blob([new Uint8Array(thumbnail.data)],{type:'image/jpeg'}) : undefined;
        } finally { raw.dispose(); }
    }
    let preview: HTMLCanvasElement, width: number, height: number;
    let native: ImageBitmap | undefined;
    try { if(encoded)native=await createImageBitmap(encoded); } catch { encoded=undefined; }
    if(native) {
        width=native.width;height=native.height;
        try { preview=bound(native,width,height); } finally { native.close(); }
    } else { preview=await decode(file);width=preview.width;height=preview.height; }
    let disposed=false;
    return {
        preview,width,height,
        async rectify(points,stretch) {
            if(disposed)throw new Error('校正窗口已关闭。');
            if(!encoded)return rectifyCanvas(preview,points,stretch);
            // Bound cropped pixels, rather than shrinking the whole 60 MP photo.
            const budget=matchMedia('(max-width: 767px)').matches ? 6_000_000 : 12_000_000;
            const crop=perspectiveSourceCrop(points,width,height,budget);
            const bitmap=await createImageBitmap(encoded,crop.left,crop.top,crop.cropWidth,crop.cropHeight,{resizeWidth:crop.width,resizeHeight:crop.height,resizeQuality:'high'});
            const region=canvas(crop.width,crop.height);
            try {
                if(disposed)throw new Error('校正窗口已关闭。');
                region.getContext('2d')!.drawImage(bitmap,0,0,crop.width,crop.height);
                return await rectifyCanvas(region,crop.points,stretch);
            } finally { bitmap.close();region.width=region.height=1; }
        },
        dispose() { disposed=true;preview.width=preview.height=1; },
    };
}
