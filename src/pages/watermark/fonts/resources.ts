// Bound concurrent subset downloads across gallery previews and the selected font.
const MAX_DOWNLOADS = 4;
let active = 0;
const queue: Array<() => void> = [];
async function limited<T>(operation: () => Promise<T>): Promise<T> {
    if (active >= MAX_DOWNLOADS) await new Promise<void>(resolve=>queue.push(()=>{active++;resolve();}));
    else active++;
    try { return await operation(); }
    finally { active--;queue.shift()?.(); }
}
const pending = new Map<string,Promise<ArrayBuffer>>();

export interface FontResourceOptions {
    headers?: Record<string, string>;
    cacheName?: string;
}

function fontResourceSources(urls:string[]):string[]{
    if(typeof window==='undefined')return urls;
    try{
        const page=new URL(window.location.href);
        // Static GitHub Pages and local development keep using R2 directly.
        if(page.hostname!=='mark.aituring.xyz'&&!page.hostname.endsWith('.vercel.app'))return urls;
        return urls.flatMap(url=>{
            const asset=new URL(url,page);
            const file=asset.pathname.replace('/fonts/watermark/founder/','');
            if(asset.origin!=='https://fonts-private.aituring.xyz'||!asset.pathname.startsWith('/fonts/watermark/founder/')
                ||! /^[a-zA-Z0-9_-]+-[a-f0-9]{12,16}(?:-\d+)?\.woff2$/.test(file))return [url];
            return [`/api/watermark-font/${file}`,url];
        });
    }catch{return urls;}
}

async function readResource(urls: string[], options?: FontResourceOptions): Promise<ArrayBuffer> {
    const cacheName = options?.cacheName || 'watermark-font-subsets-v1';
    let cache: Cache | undefined;
    try {
        if (typeof caches !== 'undefined') {
            cache=await caches.open(cacheName);
            const saved=await cache.match(urls[0]);
            if(saved)return saved.arrayBuffer();
        }
    } catch { /* Private browsing may disable persistent caches. */ }
    // Cached glyphs must not wait behind unrelated network downloads.
    return limited(async()=>{
        const sources=options?.headers?urls:fontResourceSources(urls);
        const controllers: AbortController[]=[];
        let finished=false;
        try {
            const bytes=await Promise.any(sources.map(async (url,index)=>{
                if(index)await new Promise(resolve=>setTimeout(resolve,180*index));
                if(finished)throw new Error('已有字体源完成');
                const controller=new AbortController();controllers.push(controller);
                const timer=setTimeout(()=>controller.abort(),8000);
                try {
                    const init: RequestInit = {
                        signal: controller.signal,
                        cache: options?.headers ? 'default' : 'force-cache',
                        ...(options?.headers ? { headers: options.headers } : {}),
                        ...(url.startsWith('/api/watermark-font/') ? {credentials:'omit' as const} : {}),
                    };
                    const response=await fetch(url, init);
                    if(!response.ok)throw new Error(`字体文件返回 ${response.status}`);
                    if(url.startsWith('/api/watermark-font/')&&!response.headers.get('Content-Type')?.startsWith('font/')){
                        throw new Error('字体转发服务不可用');
                    }
                    return await response.arrayBuffer();
                } finally {clearTimeout(timer);}
            }));
            if(cache)void cache.put(urls[0],new Response(bytes)).catch(()=>{});
            return bytes;
        } finally {finished=true;controllers.forEach(controller=>controller.abort());}
    });
}

export function loadFontResource(urls: string[], options?: FontResourceOptions) {
    const candidates=[...new Set(urls)];
    const key=candidates[0];
    let request=pending.get(key);
    if(!request) {
        request=readResource(candidates, options);pending.set(key,request);
        // Keep only in-flight bytes. Loaded FontFaces and Cache Storage own the result;
        // retaining every ArrayBuffer here would duplicate memory across font switches.
        const forget=()=>{if(pending.get(key)===request)pending.delete(key);};
        void request.then(forget,forget);
    }
    return request;
}
