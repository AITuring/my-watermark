#!/usr/bin/env node
/**
 * 微博个人主页全量 / 增量采集脚本（Node.js 版，供首次拉取或后续定期更新）
 *
 * 配置方式：
 *   在 .env.local 中设置 WEIBO_COOKIE="SUB=...; SUBP=...; XSRF-TOKEN=..."
 *   或通过环境变量传入：WEIBO_COOKIE="..." node scripts/fetch-weibo-posts.mjs
 *
 * 参数：
 *   --uid=7734200964       目标微博 UID（默认 7734200964）
 *   --out=.tmp/weibo-7734200964-raw.json
 *   --incremental          增量模式：遇到本地已有 idstr 即停止翻页
 *   --max-pages=250        最大翻页数
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_UID = '7734200964';
const USER_AGENT =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function parseArgs(argv) {
    const out = {
        uid: DEFAULT_UID,
        outFile: '',
        incremental: false,
        maxPages: 250,
    };
    for (const arg of argv) {
        if (arg.startsWith('--uid=')) out.uid = arg.slice('--uid='.length).trim();
        else if (arg.startsWith('--out=')) out.outFile = arg.slice('--out='.length).trim();
        else if (arg === '--incremental') out.incremental = true;
        else if (arg.startsWith('--max-pages=')) out.maxPages = Number(arg.slice('--max-pages='.length)) || 250;
    }
    if (!out.outFile) {
        out.outFile = path.join(ROOT, '.tmp', `weibo-${out.uid}-raw.json`);
    } else if (!path.isAbsolute(out.outFile)) {
        out.outFile = path.resolve(ROOT, out.outFile);
    }
    return out;
}

async function loadEnvLocal() {
    const envPath = path.join(ROOT, '.env.local');
    try {
        const text = await fs.readFile(envPath, 'utf8');
        for (const rawLine of text.split(/\r?\n/)) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;
            const eq = line.indexOf('=');
            if (eq === -1) continue;
            const key = line.slice(0, eq).trim();
            let val = line.slice(eq + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
            }
            if (!(key in process.env)) {
                process.env[key] = val;
            }
        }
    } catch {
        // .env.local is optional
    }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (base, spread = 200) => base + Math.floor(Math.random() * spread);

function extractXsrf(cookie) {
    const match = cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
}

async function fetchWeiboJson(url, { uid, cookie, maxRetries = 4 }) {
    const xsrf = extractXsrf(cookie);
    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            const res = await fetch(url, {
                headers: {
                    'Accept': 'application/json, text/plain, */*',
                    'Cookie': cookie,
                    'Referer': `https://weibo.com/u/${uid}`,
                    'User-Agent': USER_AGENT,
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(xsrf ? { 'X-XSRF-TOKEN': xsrf } : {}),
                },
            });
            if (res.status === 429 || res.status === 418 || res.status >= 500) {
                const waitMs = Math.min(25000, 3000 * Math.pow(2, attempt));
                console.warn(`[retry] HTTP ${res.status} for ${url}, waiting ${Math.round(waitMs / 1000)}s...`);
                await sleep(waitMs);
                continue;
            }
            if (!res.ok) {
                throw new Error(`HTTP ${res.status} ${res.statusText}`);
            }
            const json = await res.json();
            if (json && json.ok === 1) return json;
            if (attempt < maxRetries) {
                await sleep(2500 * (attempt + 1));
                continue;
            }
            return json;
        } catch (err) {
            lastErr = err;
            if (attempt < maxRetries) {
                await sleep(2500 * (attempt + 1));
            }
        }
    }
    throw lastErr || new Error(`Failed to fetch ${url}`);
}

function extractImageEntry(pid, info) {
    if (!info || typeof info !== 'object') return null;
    const best = info.largest || info.original || info.mw2000 || info.large || info.bmiddle || {};
    return {
        pid: pid || info.pic_id || '',
        type: info.type || 'pic',
        width: Number(best.width || info.original?.width || info.large?.width || 0) || null,
        height: Number(best.height || info.original?.height || info.large?.height || 0) || null,
        largest_url: info.largest?.url || null,
        original_url: info.original?.url || null,
        mw2000_url: info.mw2000?.url || null,
        large_url: info.large?.url || null,
        bmiddle_url: info.bmiddle?.url || null,
        video_url: info.video || null,
    };
}

function extractImages(post) {
    const result = [];
    const seen = new Set();
    const picIds = Array.isArray(post.pic_ids) ? post.pic_ids : [];
    const picInfos = post.pic_infos && typeof post.pic_infos === 'object' ? post.pic_infos : {};

    for (const pid of picIds) {
        const entry = extractImageEntry(pid, picInfos[pid]);
        if (entry && !seen.has(entry.pid)) {
            seen.add(entry.pid);
            result.push(entry);
        }
    }

    const mixItems = post.mix_media_info?.items;
    if (Array.isArray(mixItems)) {
        for (const item of mixItems) {
            if (item?.type === 'pic' && item.data) {
                const pid = item.id || item.data.pic_id || '';
                const entry = extractImageEntry(pid, item.data);
                if (entry && (!entry.pid || !seen.has(entry.pid))) {
                    if (entry.pid) seen.add(entry.pid);
                    result.push(entry);
                }
            }
        }
    }
    return result;
}

function normalizePost(post, uid) {
    const retweet = post.retweeted_status || null;
    const pageInfo = post.page_info
        ? {
            object_type: post.page_info.object_type || null,
            page_title: post.page_info.page_title || null,
            content1: post.page_info.content1 || null,
            content2: post.page_info.content2 || null,
            page_url: post.page_info.page_url || null,
        }
        : null;

    return {
        idstr: String(post.idstr || post.id || ''),
        mblogid: post.mblogid || '',
        url: post.mblogid ? `https://weibo.com/${uid}/${post.mblogid}` : null,
        created_at: post.created_at || null,
        source: post.source || null,
        region_name: post.region_name || null,
        is_top: Boolean(post.isTop),
        visible: post.visible || null,
        is_retweet: Boolean(retweet),
        retweeted_is_self: Boolean(retweet && String(retweet.user?.idstr || retweet.user?.id || '') === String(uid)),
        retweeted_mblogid: retweet?.mblogid || null,
        retweeted_text_raw: retweet?.text_raw || null,
        isLongText: Boolean(post.isLongText),
        text_raw: post.text_raw || '',
        long_text_raw: null,
        attitudes_count: Number(post.attitudes_count || 0),
        comments_count: Number(post.comments_count || 0),
        reposts_count: Number(post.reposts_count || 0),
        pic_num: Number(post.pic_num || 0),
        images: extractImages(post),
        topic_struct: Array.isArray(post.topic_struct)
            ? post.topic_struct.map((t) => ({ topic_title: t.topic_title || '', topic_url: t.topic_url || '' }))
            : [],
        tag_struct: Array.isArray(post.tag_struct)
            ? post.tag_struct.map((t) => ({ tag_name: t.tag_name || '', tag_type: t.tag_type ?? null, oid: t.oid || '' }))
            : [],
        url_struct: Array.isArray(post.url_struct)
            ? post.url_struct.map((u) => ({
                url_title: u.url_title || '',
                short_url: u.short_url || '',
                long_url: u.long_url || u.ori_url || '',
                url_type_pic: u.url_type_pic || '',
            }))
            : [],
        page_info: pageInfo,
    };
}

async function main() {
    await loadEnvLocal();
    const args = parseArgs(process.argv.slice(2));
    const cookie = (process.env.WEIBO_COOKIE || '').trim();
    if (!cookie) {
        console.error('缺少 WEIBO_COOKIE。请在 .env.local 中配置 WEIBO_COOKIE="..."，或使用浏览器版脚本 scripts/weibo-browser-exporter.js。');
        process.exit(1);
    }

    const postsMap = new Map();
    const existingIds = new Set();
    let profile = null;

    if (args.incremental) {
        try {
            const prev = JSON.parse(await fs.readFile(args.outFile, 'utf8'));
            profile = prev.profile || null;
            for (const p of prev.posts || []) {
                if (p.idstr) {
                    postsMap.set(p.idstr, p);
                    existingIds.add(p.idstr);
                }
            }
            console.log(`增量模式：已加载本地 ${existingIds.size} 条历史微博。`);
        } catch {
            console.log('增量模式：未找到历史文件，将执行全量采集。');
        }
    }

    // 1. Profile
    const profileRes = await fetchWeiboJson(`https://weibo.com/ajax/profile/info?uid=${args.uid}`, {
        uid: args.uid,
        cookie,
    });
    const u = profileRes?.data?.user || {};
    profile = {
        uid: String(u.idstr || args.uid),
        screen_name: u.screen_name || '',
        description: u.description || '',
        verified_reason: u.verified_reason || '',
        location: u.location || '',
        statuses_count: Number(u.statuses_count || 0),
        followers_count: Number(u.followers_count || 0),
        friends_count: Number(u.friends_count || 0),
        avatar_hd: u.avatar_hd || u.profile_image_url || '',
        cover_image_phone: u.cover_image_phone || '',
    };
    console.log(`账号：${profile.screen_name} (UID ${profile.uid}) · 总微博约 ${profile.statuses_count} 条`);

    // 2. Paginate
    let page = 1;
    let sinceId = '';
    let consecutiveEmpty = 0;
    let stopReason = '';
    const errors = [];

    async function saveCheckpoint(longTextExpanded = 0, longTextFailed = 0) {
        const posts = Array.from(postsMap.values());
        await fs.mkdir(path.dirname(args.outFile), { recursive: true });
        await fs.writeFile(
            args.outFile,
            JSON.stringify(
                {
                    version: 1,
                    fetched_at: new Date().toISOString(),
                    uid: args.uid,
                    profile,
                    stats: {
                        pages_fetched: page,
                        total_collected: posts.length,
                        original_count: posts.filter((p) => !p.is_retweet).length,
                        original_with_images_count: posts.filter((p) => !p.is_retweet && p.images.length > 0).length,
                        long_text_expanded: longTextExpanded,
                        long_text_failed: longTextFailed,
                        stop_reason: stopReason,
                        errors,
                    },
                    posts,
                },
                null,
                2
            )
        );
    }

    while (page <= args.maxPages) {
        const params = new URLSearchParams({
            uid: args.uid,
            page: String(page),
            feature: '0',
        });
        if (sinceId) params.set('since_id', sinceId);

        const res = await fetchWeiboJson(`https://weibo.com/ajax/statuses/mymblog?${params.toString()}`, {
            uid: args.uid,
            cookie,
        });
        const data = res?.data || {};
        const list = Array.isArray(data.list) ? data.list : [];
        let added = 0;
        let hitExistingNonTop = false;

        for (const raw of list) {
            const normalized = normalizePost(raw, args.uid);
            if (!normalized.idstr) continue;
            if (args.incremental && existingIds.has(normalized.idstr)) {
                if (!normalized.is_top) {
                    hitExistingNonTop = true;
                }
                continue;
            }
            if (!postsMap.has(normalized.idstr)) {
                postsMap.set(normalized.idstr, normalized);
                added += 1;
            }
        }

        console.log(`[page ${page}] list=${list.length}, added=${added}, total=${postsMap.size}`);

        if (page % 10 === 0) {
            await saveCheckpoint();
        }

        if (hitExistingNonTop) {
            stopReason = 'incremental_caught_up';
            break;
        }
        if (list.length === 0) {
            stopReason = 'empty_list';
            break;
        }
        const nextSinceId = data.since_id ? String(data.since_id) : '';
        if (!nextSinceId || nextSinceId === sinceId) {
            stopReason = 'no_next_since_id';
            break;
        }
        if (added === 0) {
            consecutiveEmpty += 1;
            if (consecutiveEmpty >= 2) {
                stopReason = 'no_new_posts';
                break;
            }
        } else {
            consecutiveEmpty = 0;
        }

        sinceId = nextSinceId;
        page += 1;
        await sleep(jitter(420, 220));
    }

    // 3. Expand long texts
    const targets = Array.from(postsMap.values()).filter(
        (p) => p.isLongText && !p.long_text_raw && p.mblogid && (!p.is_retweet || p.retweeted_is_self)
    );
    console.log(`开始展开 ${targets.length} 条长文...`);
    let longTextExpanded = 0;
    let longTextFailed = 0;

    for (let i = 0; i < targets.length; i++) {
        const post = targets[i];
        try {
            const ltRes = await fetchWeiboJson(
                `https://weibo.com/ajax/statuses/longtext?id=${encodeURIComponent(post.mblogid)}`,
                { uid: args.uid, cookie }
            );
            const content = ltRes?.data?.longTextContent;
            if (typeof content === 'string' && content.length > 0) {
                post.long_text_raw = content;
                longTextExpanded += 1;
            }
        } catch (err) {
            longTextFailed += 1;
            errors.push(`longtext ${post.mblogid}: ${err.message}`);
        }
        if ((i + 1) % 25 === 0 || i + 1 === targets.length) {
            console.log(`[longtext] ${i + 1}/${targets.length} (ok=${longTextExpanded}, fail=${longTextFailed})`);
            await saveCheckpoint(longTextExpanded, longTextFailed);
        }
        await sleep(jitter(260, 160));
    }

    if (!stopReason) stopReason = 'completed';
    await saveCheckpoint(longTextExpanded, longTextFailed);
    console.log(`完成！已写入 ${args.outFile}`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
