import { createWorker, PSM, type Worker, type Page } from 'tesseract.js';
import type { Line } from './model';
import type LibRaw from 'libraw-wasm';
import { verticalReflow, hasVerticalColumns } from './vertical-reflow';
const BASE = '/ocr/assets/v1';
export type Layout = 'auto' | 'horizontal' | 'vertical';
let worker: Worker | undefined;
let workerLanguage = '';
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
function lines(page: Page, width: number, height: number, vertical: boolean): Line[] {
    const result = (page.blocks || []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines)).map(line => ({
        text: line.text.trim(), confidence: line.confidence / 100,
        box: { x: line.bbox.x0 / width, y: line.bbox.y0 / height, width: (line.bbox.x1-line.bbox.x0) / width, height: (line.bbox.y1-line.bbox.y0) / height },
    })).filter(line => line.text);
    if (vertical) result.sort((a,b) => Math.abs(a.box.x-b.box.x) > Math.min(a.box.width,b.box.width)/2 ? b.box.x-a.box.x : a.box.y-b.box.y);
    return result;
}
function quality(page: Page) { return page.text.replace(/\s/g, '').length * Math.max(0.1, page.confidence / 100); }
async function recognizeCanvas(image: HTMLCanvasElement, vertical: boolean, progress: (message: string) => void, singleLine = false) {
    const language = singleLine ? 'chi_sim' : vertical ? 'chi_sim_vert' : 'chi_sim+eng+chi_tra';
    if (workerLanguage !== language) {
        await worker?.terminate(); worker = undefined; workerLanguage = '';
        worker = await createWorker(language, 1, { workerPath: `${BASE}/worker.min.js`, corePath: `${BASE}/core`, langPath: `${BASE}/lang`, workerBlobURL: false, cacheMethod: 'none', logger: event => progress(event.status === 'recognizing text' ? `正在识别 ${Math.round(event.progress*100)}%` : '正在加载浏览器识别引擎…') });
        workerLanguage = language;
    }
    await worker!.setParameters({ tessedit_pageseg_mode: singleLine ? PSM.SINGLE_LINE : vertical ? PSM.SINGLE_BLOCK_VERT_TEXT : PSM.AUTO, preserve_interword_spaces: '1' });
    return (await worker!.recognize(image, {}, { text: true, blocks: true })).data;
}
export async function recognizeBrowser(file: File, layout: Layout, enhance: boolean, progress: (message: string) => void) {
    progress('正在浏览器中解码图片…');
    const image = await decode(file);
    try {
        const preview = bound(image, image.width, image.height, 1600).toDataURL('image/jpeg', 0.85);
        const vertical = layout === 'vertical';
        let page = await recognizeCanvas(image, vertical, progress);
        let rotation = 0;
        if (enhance) {
            const context = image.getContext('2d', { willReadFrequently: true })!;
            const pixels = context.getImageData(0, 0, image.width, image.height);
            let sum = 0;
            for (let i=0; i<pixels.data.length; i+=64) sum += (pixels.data[i]+pixels.data[i+1]+pixels.data[i+2])/3;
            const mean = sum / Math.ceil(pixels.data.length/64);
            if (mean < 85) {
                const improved = canvas(image.width, image.height); const factor = Math.min(4, 120/Math.max(1,mean));
                for (let i=0; i<pixels.data.length; i+=4) { const value=(pixels.data[i]*.2126+pixels.data[i+1]*.7152+pixels.data[i+2]*.0722)*factor; pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value; }
                improved.getContext('2d')!.putImageData(pixels,0,0);
                const candidate = await recognizeCanvas(improved, vertical, progress); improved.width=improved.height=1;
                if (quality(candidate)>quality(page)) page=candidate;
            }
        }
        // Exhibition labels are often photographed at an angle. Retry a small,
        // bounded set of deskew angles only when the straight pass is weak.
        if (layout !== 'vertical' && quality(page) < 40) {
            for (const angle of [15, -15, 25, -25]) {
                const rotated = canvas(image.width,image.height);
                const context = rotated.getContext('2d')!;
                context.fillStyle='#fff';context.fillRect(0,0,rotated.width,rotated.height);
                context.translate(rotated.width/2,rotated.height/2);context.rotate(angle*Math.PI/180);
                context.drawImage(image,-image.width/2,-image.height/2);
                const candidate = await recognizeCanvas(rotated,false,progress);rotated.width=rotated.height=1;
                if (quality(candidate)>quality(page)) { page=candidate;rotation=angle; }
            }
        }
        if (layout === 'vertical' || layout === 'auto') {
            const reflowed: Line[] = [];
            const chunks = verticalReflow(image);
            try {
                for (const chunk of (layout === 'vertical' || hasVerticalColumns(chunks,image.width,image.height) ? chunks : [])) {
                    const recognized = await recognizeCanvas(chunk.image, false, progress, true);
                    const text = recognized.text.replace(/\s+/g, '').trim();
                    if ((text.match(/[\u3400-\u9fff]/g)?.length || 0) >= 2) reflowed.push({ text, confidence: recognized.confidence/100, box: chunk.box });
                }
            } finally { chunks.forEach(chunk => { chunk.image.width=chunk.image.height=1; }); }
            const reflowScore = reflowed.reduce((sum, line) => sum + line.text.length * Math.max(.1, line.confidence), 0);
            if (reflowed.length && (layout === 'vertical' || reflowScore > quality(page)*1.1)) return { text: reflowed.map(line => line.text).join('\n'), lines: reflowed, preview, layout: 'vertical' };
        }
        const outputLines = lines(page,image.width,image.height,vertical);
        if (rotation) for (const line of outputLines) {
            const radians=-rotation*Math.PI/180, box=line.box;
            const points=[[box.x,box.y],[box.x+box.width,box.y],[box.x,box.y+box.height],[box.x+box.width,box.y+box.height]].map(([x,y])=>{
                const dx=(x-.5)*image.width,dy=(y-.5)*image.height;
                return [Math.min(1,Math.max(0,.5+(dx*Math.cos(radians)-dy*Math.sin(radians))/image.width)),Math.min(1,Math.max(0,.5+(dx*Math.sin(radians)+dy*Math.cos(radians))/image.height))];
            });
            const left=Math.min(...points.map(p=>p[0])),top=Math.min(...points.map(p=>p[1]));
            line.box={x:left,y:top,width:Math.max(...points.map(p=>p[0]))-left,height:Math.max(...points.map(p=>p[1]))-top};
        }
        return { text: outputLines.length ? outputLines.map(line => line.text).join('\n') : page.text.trim(), lines: outputLines, preview, layout: vertical ? 'vertical' : 'horizontal' };
    } finally { image.width=image.height=1; }
}
export async function disposeBrowserEngine() { const current=worker; worker=undefined; workerLanguage=''; await current?.terminate(); }
