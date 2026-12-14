const MAX_CACHE_BYTES = 10 * 1024 * 1024;

/** Cache font bytes and short-lived manifests independently of each caller's CORS origin. */
export async function serveFontAsset(request, bucket, target, ctx, corsHeaders, cache = globalThis.caches?.default) {
    const origin = request.headers.get('Origin');
    const cacheable = (target.cacheControl.includes('immutable') || /\bmax-age=[1-9]\d*/.test(target.cacheControl))
        && !target.cacheControl.includes('no-store')
        && !target.cacheControl.includes('no-cache')
        && cache && ctx;
    const cacheKey = new Request(new URL(`/${target.key}`, request.url), {method:'GET'});
    const reply = (body, status, sourceHeaders, cacheStatus) => {
        const headers = new Headers(sourceHeaders);
        for (const key of [...headers.keys()]) if (key.startsWith('access-control-') || key === 'vary') headers.delete(key);
        for (const [key,value] of corsHeaders(origin)) headers.set(key,value);
        headers.set('X-Font-Cache',cacheStatus);
        return new Response(request.method==='HEAD'||status===304?null:body,{status,headers});
    };
    if (cacheable) {
        let saved;
        try { saved = await cache.match(cacheKey); } catch { /* Fall back to R2. */ }
        if (saved) {
            const etag = saved.headers.get('ETag');
            const condition = request.headers.get('If-None-Match');
            const unchanged = condition && (condition==='*'||condition.split(',').some(value=>value.trim()===etag));
            return reply(saved.body,unchanged?304:200,saved.headers,'HIT');
        }
    }
    const object = request.method==='HEAD'
        ? await bucket.head(target.key)
        : await bucket.get(target.key,{onlyIf:request.headers});
    if (!object) return new Response('Not Found',{status:404,headers:corsHeaders(origin)});
    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('ETag',object.httpEtag);
    headers.set('Content-Length',String(object.size));
    headers.set('Cache-Control',target.cacheControl);
    const notModified = request.method!=='HEAD' && !object.body;
    const response = reply(object.body,notModified?304:200,headers,'MISS');
    if (cacheable && request.method==='GET' && !notModified && object.size<=MAX_CACHE_BYTES) {
        // Cache a CORS-neutral response; apply the requesting origin on every hit.
        ctx.waitUntil(cache.put(cacheKey,new Response(response.clone().body,{status:200,headers})).catch(()=>{}));
    }
    return response;
}
