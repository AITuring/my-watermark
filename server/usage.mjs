import { createHmac } from 'node:crypto';
import paths from '../src/app/usage-paths.json' with { type: 'json' };

export const allowedPaths = new Set(paths);
export const dateKey = (time = Date.now()) => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
const PREFIX = 'mytools:usage:v1';
const TTL = 400 * 86400;

// A retried event cannot increment counters twice; all counters change atomically.
export const RECORD_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
local rate = redis.call('INCR', KEYS[5])
if rate == 1 then redis.call('EXPIRE', KEYS[5], 120) end
if rate > 120 then return -1 end
redis.call('SET', KEYS[1], '1', 'EX', 86400)
redis.call('HINCRBY', KEYS[2], ARGV[1], 1)
redis.call('HINCRBY', KEYS[3], ARGV[1], 1)
redis.call('EXPIRE', KEYS[3], ARGV[3])
redis.call('HSET', KEYS[4], ARGV[1], ARGV[2])
return 1`;

function configuration() {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function redis(config, commands, pipeline = false) {
    const response = await fetch(config.url + (pipeline ? '/pipeline' : ''), {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(commands),
        signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Statistics storage unavailable');
    const body = await response.json();
    if (body.error || (Array.isArray(body) && body.some(item => item.error))) throw new Error('Statistics storage error');
    return body;
}

function hashObject(value) {
    if (!value) return {};
    if (!Array.isArray(value)) return value;
    return Object.fromEntries(Array.from({ length: value.length / 2 }, (_, i) => [value[i * 2], value[i * 2 + 1]]));
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: '不支持的请求方式' });
    }
    const config = configuration();
    if (!config) return res.status(503).json({ code: 'NOT_CONFIGURED', error: '全站统计尚未配置存储连接' });
    try {
        if (req.method === 'POST') {
            if (!String(req.headers['content-type'] || '').startsWith('application/json')) return res.status(415).json({ error: '需要 JSON 请求' });
            // Browser writes must originate from this site. No cross-origin CORS access.
            const origin = req.headers.origin;
            const host = req.headers['x-forwarded-host'] || req.headers.host;
            if (origin && new URL(origin).host !== host) return res.status(403).json({ error: '来源无效' });
            let body = req.body;
            if (typeof body === 'string') {
                if (body.length > 1024) return res.status(413).json({ error: '请求过大' });
                try { body = JSON.parse(body); } catch { return res.status(400).json({ error: '请求格式无效' }); }
            }
            const { path, eventId } = body || {};
            if (!allowedPaths.has(path) || typeof eventId !== 'string' || !/^[a-f0-9-]{36}$/i.test(eventId)) return res.status(400).json({ error: '统计事件无效' });
            const now = Date.now();
            const ip = req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
            const rateId = createHmac('sha256', config.token).update(`${Math.floor(now / 60000)}:${ip}`).digest('hex');
            const result = await redis(config, ['EVAL', RECORD_SCRIPT, 5,
                `${PREFIX}:event:${eventId}`, `${PREFIX}:total`, `${PREFIX}:day:${dateKey(now)}`,
                `${PREFIX}:last`, `${PREFIX}:rate:${rateId}`, path, new Date(now).toISOString(), TTL]);
            return res.status(result.result === -1 ? 429 : 200).json({ ok: result.result !== -1 });
        }
        const dates = Array.from({ length: 30 }, (_, i) => dateKey(Date.now() - (29 - i) * 86400000));
        const result = await redis(config, [
            ['HGETALL', `${PREFIX}:total`], ['HGETALL', `${PREFIX}:last`],
            ...dates.map(day => ['HGETALL', `${PREFIX}:day:${day}`]),
        ], true);
        return res.status(200).json({
            totals: hashObject(result[0].result), lastOpened: hashObject(result[1].result),
            days: dates.map((date, index) => ({ date, counts: hashObject(result[index + 2].result) })),
            updatedAt: new Date().toISOString(), timezone: 'Asia/Shanghai',
        });
    } catch {
        return res.status(503).json({ error: '统计服务暂时不可用，请稍后重试' });
    }
}
