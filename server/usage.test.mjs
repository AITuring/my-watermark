import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler, { allowedPaths, dateKey, RECORD_SCRIPT } from './usage.mjs';

function response() {
    return { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
const post = (body, headers = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', host: 'tools.example', origin: 'https://tools.example', ...headers }, body });
const event = { path: '/watermark', eventId: '12345678-1234-1234-1234-123456789abc' };

test('Beijing day rollover and route registry match actual routed pages', () => {
    assert.equal(dateKey(Date.parse('2026-11-30T15:59:59Z')), '2026-11-30');
    assert.equal(dateKey(Date.parse('2026-11-30T16:00:00Z')), '2026-12-01');
    const catalog = readFileSync(new URL('../src/app/catalog.ts', import.meta.url), 'utf8');
    const routes = [...catalog.matchAll(/^        url: "([^"]+)",/gm)].map(match => match[1]);
    assert.deepEqual([...allowedPaths].sort(), ['/', ...routes].sort());
    assert(!allowedPaths.has('/restaurant'));
});

test('API validation, atomic deduplication command, aggregation and storage failures', async () => {
    const oldFetch = globalThis.fetch;
    const oldUrl = process.env.UPSTASH_REDIS_REST_URL;
    const oldToken = process.env.UPSTASH_REDIS_REST_TOKEN;
    const oldKvUrl = process.env.KV_REST_API_URL;
    const oldKvToken = process.env.KV_REST_API_TOKEN;
    try {
        delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.UPSTASH_REDIS_REST_TOKEN;
        delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
        let res = response(); await handler({ method: 'GET', headers: {} }, res);
        assert.equal(res.statusCode, 503); assert.equal(res.body.code, 'NOT_CONFIGURED');
        process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example'; process.env.UPSTASH_REDIS_REST_TOKEN = 'test-secret';
        const calls = [];
        globalThis.fetch = async (url, options) => {
            calls.push({ url, command: JSON.parse(options.body) });
            return { ok: true, json: async () => ({ result: 1 }) };
        };
        for (const req of [post({ ...event, path: '/unknown' }), post({ ...event, eventId: 'invalid' }), post('{'), post(event, { origin: 'https://other.example' }), post(event, { 'content-type': 'text/plain' })]) {
            res = response(); await handler(req, res); assert(res.statusCode >= 400);
        }
        assert.equal(calls.length, 0);
        res = response(); await handler(post(event, { 'x-real-ip': '192.0.2.1' }), res);
        assert.equal(res.statusCode, 200);
        assert.equal(calls[0].command[0], 'EVAL'); assert.equal(calls[0].command[1], RECORD_SCRIPT);
        assert.equal(calls[0].command[2], 5);
        assert.equal(calls[0].command[8], '/watermark');
        assert(!JSON.stringify(calls).includes('192.0.2.1'));
        assert(RECORD_SCRIPT.indexOf("'EXISTS'") < RECORD_SCRIPT.indexOf("'HINCRBY'"));
        globalThis.fetch = async () => ({ ok: true, json: async () => ({ result: -1 }) });
        res = response(); await handler(post(event), res); assert.equal(res.statusCode, 429);
        globalThis.fetch = async (url, options) => {
            assert.equal(url, 'https://redis.example/pipeline');
            const commands = JSON.parse(options.body); assert.equal(commands.length, 32);
            return { ok: true, json: async () => commands.map((_, index) => ({ result: index === 0 ? ['/watermark', '7'] : index === 1 ? { '/watermark': '2026-12-01T01:00:00Z' } : null })) };
        };
        res = response(); await handler({ method: 'GET', headers: {} }, res);
        assert.equal(res.body.totals['/watermark'], '7'); assert.equal(res.body.days.length, 30);
        assert.deepEqual(res.body.days[0].counts, {}); assert.equal(res.headers['Cache-Control'], 'no-store');
        globalThis.fetch = async () => { throw new Error('private credentials must not leak'); };
        res = response(); await handler(post(event), res); assert.equal(res.statusCode, 503);
        assert(!JSON.stringify(res.body).includes('credentials'));
        res = response(); await handler({ method: 'DELETE', headers: {} }, res); assert.equal(res.statusCode, 405);
    } finally {
        globalThis.fetch = oldFetch;
        for (const [key, value] of Object.entries({ UPSTASH_REDIS_REST_URL: oldUrl, UPSTASH_REDIS_REST_TOKEN: oldToken, KV_REST_API_URL: oldKvUrl, KV_REST_API_TOKEN: oldKvToken })) {
            if (value === undefined) delete process.env[key]; else process.env[key] = value;
        }
    }
});
