const ALLOWED_ORIGINS = new Set([
    'https://mark.aituring.xyz',
    'https://aituring.github.io',
    'https://my-watermark.vercel.app',
    'http://localhost:8123',
    'http://localhost:4173',
    'http://127.0.0.1:8123',
    'http://127.0.0.1:4173',
]);

const ALLOWED_PREFIXES = [
    'song-paintings/thumbnails/',
    'models/people-sort/',
    'river/',
    'wenwu/',
];

const MAX_EDGE_CACHE_BYTES = 10 * 1024 * 1024;

function corsHeaders(origin) {
    const headers = new Headers();
    if (origin && ALLOWED_ORIGINS.has(origin)) {
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Range, If-None-Match, If-Modified-Since');
        headers.set('Access-Control-Expose-Headers', 'ETag, Content-Length, Content-Type, Accept-Ranges');
        headers.set('Access-Control-Max-Age', '86400');
        headers.set('Vary', 'Origin');
    }
    return headers;
}

function normalizeKey(pathname) {
    let decoded;
    try {
        decoded = decodeURIComponent(pathname).replace(/^\/+/, '');
    } catch {
        return null;
    }
    if (!decoded || decoded.includes('..') || decoded.includes('\\')) return null;
    if (!ALLOWED_PREFIXES.some((prefix) => decoded.startsWith(prefix))) return null;
    return decoded;
}

function defaultCacheControl(key) {
    if (
        key.startsWith('song-paintings/thumbnails/') ||
        key.startsWith('wenwu/thumbnails/') ||
        key.startsWith('models/people-sort/ort/')
    ) {
        return 'public, max-age=31536000, immutable';
    }
    return 'public, max-age=2592000, stale-while-revalidate=31536000';
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const origin = request.headers.get('Origin');

        if (request.method === 'OPTIONS') {
            return new Response(null, { status: 204, headers: corsHeaders(origin) });
        }

        if (request.method !== 'GET' && request.method !== 'HEAD') {
            return new Response('Method Not Allowed', { status: 405, headers: corsHeaders(origin) });
        }

        if (url.pathname === '/health') {
            const headers = corsHeaders(origin);
            headers.set('Content-Type', 'application/json; charset=utf-8');
            headers.set('Cache-Control', 'no-store');
            return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
        }

        const key = normalizeKey(url.pathname);
        if (!key) {
            return new Response('Not Found', { status: 404, headers: corsHeaders(origin) });
        }

        if (request.method === 'HEAD') {
            const head = await env.ASSETS.head(key);
            if (!head) return new Response('Not Found', { status: 404, headers: corsHeaders(origin) });
            const headers = corsHeaders(origin);
            head.writeHttpMetadata(headers);
            headers.set('ETag', head.httpEtag);
            headers.set('Content-Length', String(head.size));
            headers.set('Accept-Ranges', 'bytes');
            headers.set('X-Content-Type-Options', 'nosniff');
            if (!headers.has('Cache-Control')) headers.set('Cache-Control', defaultCacheControl(key));
            return new Response(null, { status: 200, headers });
        }

        const cache = caches.default;
        const encodedKey = key.split('/').map(encodeURIComponent).join('/');
        const cacheKey = new Request(url.origin + '/' + encodedKey, { method: 'GET' });
        const hasRange = request.headers.has('Range');

        if (!hasRange) {
            const cached = await cache.match(cacheKey);
            if (cached) {
                const headers = new Headers(cached.headers);
                for (const [k, v] of corsHeaders(origin).entries()) headers.set(k, v);
                if (request.headers.get('If-None-Match') && request.headers.get('If-None-Match') === headers.get('ETag')) {
                    return new Response(null, { status: 304, headers });
                }
                return new Response(cached.body, { status: cached.status, headers });
            }
        }

        const object = await env.ASSETS.get(key, {
            range: hasRange ? request.headers : undefined,
            onlyIf: request.headers,
        });

        if (object === null) {
            return new Response('Not Found', { status: 404, headers: corsHeaders(origin) });
        }

        const headers = corsHeaders(origin);
        object.writeHttpMetadata(headers);
        headers.set('ETag', object.httpEtag);
        headers.set('Accept-Ranges', 'bytes');
        headers.set('X-Content-Type-Options', 'nosniff');
        if (!headers.has('Cache-Control')) {
            headers.set('Cache-Control', defaultCacheControl(key));
        }

        if (!('body' in object) || !object.body) {
            return new Response(null, { status: 304, headers });
        }

        const status = hasRange && object.range ? 206 : 200;
        if (status === 206 && object.range && typeof object.range.offset === 'number') {
            const length = object.range.length ?? (object.size - object.range.offset);
            const end = object.range.offset + length - 1;
            headers.set('Content-Range', `bytes ${object.range.offset}-${end}/${object.size}`);
            headers.set('Content-Length', String(length));
        } else {
            headers.set('Content-Length', String(object.size));
        }

        const response = new Response(object.body, { status, headers });

        if (!hasRange && status === 200 && object.size <= MAX_EDGE_CACHE_BYTES) {
            const cacheable = response.clone();
            const cleanHeaders = new Headers(cacheable.headers);
            cleanHeaders.delete('Access-Control-Allow-Origin');
            cleanHeaders.delete('Vary');
            ctx.waitUntil(cache.put(cacheKey, new Response(cacheable.body, { status: 200, headers: cleanHeaders })));
        }

        return response;
    },
};
