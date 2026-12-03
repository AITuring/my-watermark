const ALLOWED_ORIGINS = new Set([
    'https://mark.aituring.xyz',
    'https://aituring.github.io',
    'https://my-watermark.vercel.app',
    'http://localhost:8123',
    'http://localhost:4173',
    'http://127.0.0.1:8123',
    'http://127.0.0.1:4173',
]);

const SERVICE_PREFIX = '/_AMapService';

function corsHeaders(origin) {
    const headers = new Headers();
    if (origin && ALLOWED_ORIGINS.has(origin)) {
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept');
        headers.set('Access-Control-Max-Age', '86400');
        headers.set('Vary', 'Origin');
    }
    return headers;
}

function isRequestOriginAllowed(request) {
    const origin = request.headers.get('Origin');
    if (origin) {
        return ALLOWED_ORIGINS.has(origin);
    }
    const referer = request.headers.get('Referer');
    if (referer) {
        try {
            return ALLOWED_ORIGINS.has(new URL(referer).origin);
        } catch {
            return false;
        }
    }
    // JSONP <script> requests under strict Referrer-Policy may omit both Origin and Referer;
    // still enforce key allowlist in resolveJsCode below.
    return true;
}

function parseJsCodeMap(env) {
    const raw = (env.AMAP_JSCODES || '').trim();
    if (!raw) return {};
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

export function resolveUpstreamTarget(pathname) {
    if (!pathname.startsWith(`${SERVICE_PREFIX}/`)) return null;
    const subPath = pathname.slice(SERVICE_PREFIX.length);
    if (!subPath || subPath.includes('..') || subPath.includes('\\')) return null;

    if (subPath === '/v4/map/styles' || subPath.startsWith('/v4/map/styles/')) {
        return `https://webapi.amap.com${subPath}`;
    }
    if (subPath === '/v3/vectormap' || subPath.startsWith('/v3/vectormap/')) {
        return `https://fmap01.amap.com${subPath}`;
    }
    return `https://restapi.amap.com${subPath}`;
}

export function resolveJsCode(apiKey, env) {
    const map = parseJsCodeMap(env);
    if (apiKey && typeof map[apiKey] === 'string' && map[apiKey].trim()) {
        return map[apiKey].trim();
    }
    return null;
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const origin = request.headers.get('Origin');

        if (request.method === 'OPTIONS') {
            if (origin && !ALLOWED_ORIGINS.has(origin)) {
                return new Response('Forbidden', { status: 403 });
            }
            return new Response(null, { status: 204, headers: corsHeaders(origin) });
        }

        if (url.pathname === '/health') {
            const headers = corsHeaders(origin);
            headers.set('Content-Type', 'application/json; charset=utf-8');
            headers.set('Cache-Control', 'no-store');
            return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
        }

        if (request.method !== 'GET' && request.method !== 'POST') {
            return new Response('Method Not Allowed', { status: 405, headers: corsHeaders(origin) });
        }

        if (!isRequestOriginAllowed(request)) {
            return new Response('Forbidden', { status: 403 });
        }

        const upstreamBase = resolveUpstreamTarget(url.pathname);
        if (!upstreamBase) {
            return new Response('Not Found', { status: 404, headers: corsHeaders(origin) });
        }

        const apiKey = (url.searchParams.get('key') || '').trim();
        const jsCode = resolveJsCode(apiKey, env);
        if (!jsCode) {
            return new Response('Forbidden', { status: 403, headers: corsHeaders(origin) });
        }

        const upstreamUrl = new URL(upstreamBase);
        for (const [k, v] of url.searchParams.entries()) {
            if (k.toLowerCase() === 'jscode') continue;
            upstreamUrl.searchParams.append(k, v);
        }
        upstreamUrl.searchParams.set('jscode', jsCode);

        const upstreamHeaders = new Headers();
        const accept = request.headers.get('Accept');
        if (accept) upstreamHeaders.set('Accept', accept);
        const referer = request.headers.get('Referer');
        if (referer) upstreamHeaders.set('Referer', referer);
        else if (origin) upstreamHeaders.set('Referer', `${origin}/`);
        const contentType = request.headers.get('Content-Type');
        if (contentType && request.method === 'POST') {
            upstreamHeaders.set('Content-Type', contentType);
        }

        const upstreamResponse = await fetch(upstreamUrl.toString(), {
            method: request.method,
            headers: upstreamHeaders,
            body: request.method === 'POST' ? request.body : undefined,
        });

        const responseHeaders = new Headers(upstreamResponse.headers);
        responseHeaders.delete('Set-Cookie');
        responseHeaders.set('X-Content-Type-Options', 'nosniff');
        for (const [k, v] of corsHeaders(origin).entries()) {
            responseHeaders.set(k, v);
        }

        return new Response(upstreamResponse.body, {
            status: upstreamResponse.status,
            headers: responseHeaders,
        });
    },
};
