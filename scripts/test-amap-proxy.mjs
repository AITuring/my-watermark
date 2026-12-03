import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { resolveJsCode, resolveUpstreamTarget } from '../workers/amap-proxy/src/index.js';

const ENV = {
    AMAP_JSCODES: JSON.stringify({
        key_v2: 'secret_v2',
        key_v14: 'secret_v14',
    }),
};

test('resolveUpstreamTarget routes AMap styles, vectormap, and web service APIs accurately', () => {
    assert.equal(
        resolveUpstreamTarget('/_AMapService/v4/map/styles'),
        'https://webapi.amap.com/v4/map/styles',
    );
    assert.equal(
        resolveUpstreamTarget('/_AMapService/v3/vectormap'),
        'https://fmap01.amap.com/v3/vectormap',
    );
    assert.equal(
        resolveUpstreamTarget('/_AMapService/v3/geocode/geo'),
        'https://restapi.amap.com/v3/geocode/geo',
    );
    assert.equal(resolveUpstreamTarget('/_AMapService/../etc/passwd'), null);
    assert.equal(resolveUpstreamTarget('/other/path'), null);
});

test('resolveJsCode matches only allowlisted keys', () => {
    assert.equal(resolveJsCode('key_v2', ENV), 'secret_v2');
    assert.equal(resolveJsCode('key_v14', ENV), 'secret_v14');
    assert.equal(resolveJsCode('unknown_key', ENV), null);
    assert.equal(resolveJsCode('', ENV), null);
});

test('worker injects secret jscode, strips client jscode, and enforces origin & key allowlists', async () => {
    const seen = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
        seen.push({ url: String(url), method: init?.method });
        return new Response(JSON.stringify({ status: '1' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'a=1' },
        });
    };
    try {
        // Disallowed origin is rejected
        const badOrigin = await worker.fetch(
            new Request('https://amap.aituring.xyz/_AMapService/v3/geocode/geo?key=key_v2&address=故宫', {
                headers: { Origin: 'https://evil.example' },
            }),
            ENV,
        );
        assert.equal(badOrigin.status, 403);

        // Unknown key is rejected
        const badKey = await worker.fetch(
            new Request('https://amap.aituring.xyz/_AMapService/v3/geocode/geo?key=other&address=故宫', {
                headers: { Origin: 'https://mark.aituring.xyz' },
            }),
            ENV,
        );
        assert.equal(badKey.status, 403);

        // Valid request forwards with secret jscode overriding any client jscode
        const ok = await worker.fetch(
            new Request('https://amap.aituring.xyz/_AMapService/v3/geocode/geo?key=key_v2&address=故宫&jscode=spoof', {
                headers: { Origin: 'https://mark.aituring.xyz' },
            }),
            ENV,
        );
        assert.equal(ok.status, 200);
        assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://mark.aituring.xyz');
        assert.equal(ok.headers.get('Set-Cookie'), null);
        assert.equal(seen.length, 1);
        const forwarded = new URL(seen[0].url);
        assert.equal(forwarded.origin, 'https://restapi.amap.com');
        assert.equal(forwarded.pathname, '/v3/geocode/geo');
        assert.equal(forwarded.searchParams.get('jscode'), 'secret_v2');
        assert.equal(forwarded.searchParams.get('key'), 'key_v2');
        assert.equal(forwarded.searchParams.get('address'), '故宫');

        // Health endpoint
        const health = await worker.fetch(new Request('https://amap.aituring.xyz/health'), ENV);
        assert.equal(health.status, 200);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
