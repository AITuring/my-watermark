import { loadFontResource } from "./resources";
import {
    clearLegacyPrivateFontPassphrase,
    fetchPrivateFontCatalog,
    getPrivateFontApiBase,
    isPrivateFontServiceConfigured,
    isPrivateFontUrl,
} from "./private-fonts";
import catalog from './catalog.json';
import aoyagiCoverage from './aoyagi-coverage.json';
import extendedMetadata from './extended-metadata.json';

export interface WatermarkFont {
    id: string;
    name: string;
    category: string;
    cssUrl?: string;
    metadataUrl?: string;
    fontUrl?: string;
    previewUrl?: string;
    localSource?: string;
    private?: boolean;
    source: string;
    tags: string;
}
export const DEFAULT_FONT_ID = 'fzxijinljw';
export const FONT_CATEGORIES = ['全部', '古籍刻本', '篆书', '隶书', '楷书', '行书', '草书', '宋体', '黑体', '手写', '名家', '已导入'];
export const WATERMARK_FONTS: WatermarkFont[] = [
    {id:'system-song',name:'系统宋体',category:'宋体',source:'',tags:'系统'},
    ...catalog,
    {id:'aoyagi-lishu',name:'青柳隶书',category:'隶书',fontUrl:'/fonts/aoyagi-lishu/aoyagi-lishu.ttf',source:'https://opentype.jp/aoyagireisho.htm',tags:'隶书 青柳衡山 SIMO'},
    {id:'local-lisu',name:'系统隶书',category:'隶书',localSource:'local("LiSu"), local("隶书"), local("STLiti")',source:'',tags:'本机字体'},
];
export const MASTER_FONTS = [
    {name:'一点颜',description:'颜体风格 · 开源可商用',id:'yidianyan'},
    {name:'程荣光刻楷',description:'明清刻本楷书 · 开源可商用',id:'crgkk'},
    {name:'霞鹜文楷',description:'秀雅楷书 · 开源可商用',id:'lxgwwenkai'},
    {name:'钟齐志莽行书',description:'行书书法 · 开源可商用',id:'zqzmxs'},
    {name:'鸿雷行书简体',description:'行书书法 · 开源可商用',id:'hlxsjt'},
    {name:'峄山碑篆体',description:'秦小篆风格 · 开源可商用',id:'ysbzt'},
    {name:'青柳隶书',description:'毛笔隶书 · 开源可商用',id:'aoyagi-lishu'},
    {name:'有字库龙藏体',description:'草书书法 · 开源可商用',id:'yzklct'},
];
let importedFonts: WatermarkFont[] = [];
let privateFonts: WatermarkFont[] = [];
let allFontsSnapshot: WatermarkFont[] = [...WATERMARK_FONTS];
let privateRestorePromise: Promise<WatermarkFont[]> | null = null;
let lastPrivateCatalogError: string | null = null;
const registered = new Map<string, Promise<FontFace[]>>();
const ranges = new Map<string, string[]>();
const definitions = new WeakMap<FontFace,{urls:string[];unicodeRange?:string}>();
const faceLoads = new WeakMap<FontFace,Promise<FontFace>>();
const mirroredMetadata: Record<string,string> = extendedMetadata;
export const FONT_PREVIEW_TEXT = '永和九年';

function refreshSnapshot() {
    allFontsSnapshot = [...WATERMARK_FONTS, ...privateFonts, ...importedFonts];
    listeners.forEach(listener => listener());
}

async function loadFace(face:FontFace) {
    const definition=definitions.get(face);
    if(!definition)return face;
    let pending=faceLoads.get(face);
    if(!pending) {
        pending=(async()=>{
            const data=await loadFontResource(definition.urls);
            const loaded=new FontFace(face.family,data,{style:'normal',weight:'400',...(definition.unicodeRange?{unicodeRange:definition.unicodeRange}:{})});
            await loaded.load();document.fonts.add(loaded);return loaded;
        })();
        faceLoads.set(face,pending);pending.catch(()=>faceLoads.delete(face));
    }
    return pending;
}
const listeners = new Set<() => void>();
export const subscribeFonts = (listener: () => void) => { listeners.add(listener); return () => {listeners.delete(listener);}; };
export const getImportedFonts = () => importedFonts;
export const getPrivateFonts = () => privateFonts;
export const getAllWatermarkFonts = () => allFontsSnapshot;
export const isPrivateFontsLoaded = () => privateFonts.length > 0;
export const hasWatermarkFont = (id: string) => allFontsSnapshot.some(font => font.id === id);
export const fontFamily = (id = DEFAULT_FONT_ID) => id === 'system-song'
    ? '"Songti SC", "SimSun", serif' : `"WM_${id}", "Songti SC", serif`;
export const fontName = (id = DEFAULT_FONT_ID) => allFontsSnapshot.find(font => font.id === id)?.name
    || (id === DEFAULT_FONT_ID ? '方正细金陵简体' : '系统宋体');

// Layout candidates and the final render query the same CJK subset descriptors.
const parsedRanges = new Map<string, [number, number][]>();
export function unicodeRangeIncludes(range: string, character: string) {
    let intervals = parsedRanges.get(range);
    if (!intervals) {
        intervals = range.split(',').map(part => {
            const value = part.trim().replace(/^U\+/i,'');
            const bounds = value.includes('?') ? [value.replaceAll('?','0'),value.replaceAll('?','F')] : value.split('-');
            return [parseInt(bounds[0],16), parseInt(bounds[1] || bounds[0],16)];
        });
        if (parsedRanges.size >= 512) parsedRanges.clear();
        parsedRanges.set(range, intervals);
    }
    const code = character.codePointAt(0)!;
    return intervals.some(([low, high]) => code >= low && code <= high);
}

/** Register faces without downloading every CJK subset. FontFaceSet loads only the needed characters. */
async function registerFont(font: WatermarkFont): Promise<FontFace[]> {
    if (font.fontUrl) {
        const face = new FontFace(`WM_${font.id}`,`url("${font.fontUrl}")`);
        await face.load();
        document.fonts.add(face);
        ranges.set(font.id,[aoyagiCoverage]);
        return [face];
    }
    if (font.localSource) {
        const face = new FontFace(`WM_${font.id}`,font.localSource);
        await face.load().catch(() => {throw new Error('本机未安装该字体，可导入 TTF / OTF 字体文件。');});
        document.fonts.add(face);
        return [face];
    }
    if (!font.cssUrl) throw new Error('字体未加载，请重新导入。');
    let lastError: unknown;
    const isPrivate = Boolean(font.private) || isPrivateFontUrl(font.cssUrl);
    // Mirror fallback is only used for public CDN fonts after the primary CDN fails.
    const localMetadata = mirroredMetadata[font.metadataUrl || font.cssUrl];
    const urls = isPrivate
        ? [...new Set([localMetadata,font.metadataUrl, font.cssUrl].filter((value):value is string=>Boolean(value)))]
        : [...new Set([font.metadataUrl,font.cssUrl,font.cssUrl.replace('https://cdn.jsdelivr.net/npm/','https://unpkg.com/')].filter((value):value is string=>Boolean(value)))];
    for (const url of urls) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(),url===localMetadata?1000:font.metadataUrl===url && !isPrivate?2000:5000);
        try {
            const response = await fetch(url,{
                signal:controller.signal,
                cache: 'force-cache',
            });
            if (!response.ok) throw new Error(`字体服务器返回 ${response.status}`);
            const css = await response.text();
            const faces: FontFace[] = [];
            const coverage: string[] = [];
            for (const match of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
                const body=match[1];
                const src=body.match(/src\s*:\s*([^;]+);/i)?.[1];
                if (!src) continue;
                const absolute=src.replace(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g,(_all,path:string) => `url("${new URL(path,new URL(url,window.location.href)).href}")`);
                const unicodeRange=body.match(/unicode-range\s*:\s*([^;]+);/i)?.[1];
                const faceSrc = isPrivate
                    ? absolute
                    : absolute + ', ' + absolute.replaceAll('https://cdn.jsdelivr.net/npm/','https://unpkg.com/');
                const face=new FontFace(`WM_${font.id}`,faceSrc,{style:'normal',weight:'400', ...(unicodeRange?{unicodeRange}:{})});
                const primary=[...absolute.matchAll(/url\("([^"]+)"\)/g)].map(match=>match[1]);
                const candidates = isPrivate
                    ? primary
                    : [primary[0],primary[0]?.replace('https://cdn.jsdelivr.net/npm/','https://unpkg.com/'),...primary.slice(1)].filter((value):value is string=>Boolean(value));
                definitions.set(face,{urls:candidates,unicodeRange});
                faces.push(face);
                coverage.push(unicodeRange || 'U+0-10FFFF');
            }
            if (!faces.length) throw new Error('字体文件格式无效');
            ranges.set(font.id,coverage);
            return faces;
        } catch(error) { lastError=error; }
        finally { window.clearTimeout(timer); }
    }
    throw new Error(`在线字体加载失败，请重试或选择其他字体。${lastError instanceof Error ? lastError.message : ''}`);
}

function getDefaultPrivateFontFallback(): WatermarkFont | undefined {
    const base = getPrivateFontApiBase();
    if (!base) return undefined;
    const prefix = `${base}/`;
    const remoteUrl = Object.keys(mirroredMetadata).find(
        (url) => url.startsWith(prefix) && url.includes(`/${DEFAULT_FONT_ID}-`)
    );
    if (!remoteUrl) return undefined;
    return {
        id: DEFAULT_FONT_ID,
        name: '方正细金陵简体',
        category: '宋体',
        cssUrl: remoteUrl,
        metadataUrl: remoteUrl,
        previewUrl: `${base}/previews/preview-${DEFAULT_FONT_ID}.png`,
        private: true,
        source: '',
        tags: '宋体 方正 方正细金陵简体',
    };
}

/**
 * Load the extended (R2-hosted) font catalog for every visitor. Concurrent
 * callers share one request; a failure is not cached so a later call retries.
 */
export async function restorePrivateFonts(): Promise<WatermarkFont[]> {
    if (privateFonts.length) return privateFonts;
    if (!isPrivateFontServiceConfigured()) return [];
    if (!privateRestorePromise) {
        clearLegacyPrivateFontPassphrase();
        privateRestorePromise = fetchPrivateFontCatalog()
            .then((fonts) => {
                lastPrivateCatalogError = null;
                const publicIds = new Set(WATERMARK_FONTS.map(font => font.id));
                privateFonts = fonts.filter(font => !publicIds.has(font.id));
                refreshSnapshot();
                return privateFonts;
            })
            .catch((error) => {
                lastPrivateCatalogError = error instanceof Error ? error.message : '扩展字库加载失败，请稍后重试';
                privateRestorePromise = null;
                return [];
            });
    }
    return privateRestorePromise;
}

async function getFontFaces(id: string, metadataOnly=false): Promise<FontFace[]> {
    if (id === 'system-song') return [];
    // The bundled descriptor lets the default face load alongside the catalog.
    let font = allFontsSnapshot.find(item => item.id === id);
    if (!font && id === DEFAULT_FONT_ID) font = getDefaultPrivateFontFallback();
    if (!font) {
        await restorePrivateFonts();
        font = allFontsSnapshot.find(item => item.id === id);
    }
    if (!font) {
        if (lastPrivateCatalogError) throw new Error(lastPrivateCatalogError);
        throw new Error('所选字体不存在，请重新选择');
    }
    if (metadataOnly&&(font.fontUrl||font.localSource)) return [];
    let pending=registered.get(id);
    if (!pending) {
        pending=registerFont(font);
        registered.set(id,pending);
        pending.catch(()=>registered.delete(id));
    }
    return pending;
}

/** Prepare just the descriptors for visible choices, without downloading glyphs. */
export function prepareWatermarkFontMetadata(id: string): Promise<FontFace[]> {
    return getFontFaces(id,true);
}

export async function ensureWatermarkFont(id = DEFAULT_FONT_ID, text = '秋声赋卷') {
    if (id === 'system-song') return fontFamily(id);
    const faces = await getFontFaces(id);
    const characters=[...new Set(Array.from(text || '秋'))];
    await Promise.all(faces.filter(face=>{
        const range=definitions.get(face)?.unicodeRange;
        return !range || characters.some(character=>unicodeRangeIncludes(range,character));
    }).map(loadFace));
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        const loaded = await Promise.race([
            document.fonts.load(`32px "WM_${id}"`,text || '秋'),
            new Promise<FontFace[]>((_resolve,reject)=>{ timer=setTimeout(()=>reject(new Error('字体下载超时，请重试。')),20000); }),
        ]);
        if (!loaded.length) throw new Error('这款字体没有所输入的文字，请换一种字体。');
    } finally { if(timer) clearTimeout(timer); }
    return fontFamily(id);
}

export function missingFontCharacters(id: string, text: string) {
    const coverage=ranges.get(id);
    if (!coverage) return '';
    return [...new Set(Array.from(text).filter(character=> /\p{Script=Han}/u.test(character)
        && !coverage.some(range=>unicodeRangeIncludes(range,character))))].join('');
}

export async function importWatermarkFont(file: File) {
    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error('请选择 TTF、OTF、WOFF 或 WOFF2 字体');
    if (file.size > 50*1024*1024) throw new Error('字体文件请小于 50 MB');
    const id=`imported-${Date.now()}-${Math.random().toString(36).slice(2,7)}`;
    const face=new FontFace(`WM_${id}`,await file.arrayBuffer());
    await face.load().catch(()=>{throw new Error('字体文件无法读取，请检查格式');});
    document.fonts.add(face);
    registered.set(id,Promise.resolve([face]));
    const font={id,name:file.name.replace(/\.[^.]+$/,''),category:'已导入',source:'',tags:'本地导入 本次会话'};
    importedFonts = [...importedFonts,font];
    refreshSnapshot();
    return font;
}

/** Gallery samples are bundled on the site and do not wait for the full caption. */
export function prepareFontPreview(id:string) {
    return ensureWatermarkFont(id,FONT_PREVIEW_TEXT);
}
