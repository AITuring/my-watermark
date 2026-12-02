#!/usr/bin/env node
/**
 * Download Weibo relic/exhibition/heritage images with Referer header and
 * convert them via sharp into WebP thumbnails (640px) + gallery full images
 * (1680px) under public/weibo-relics/{thumbs,full}/.
 *
 * Flags:
 *   --limit-posts=120    Download images for the newest N posts (default: 120)
 *   --all                Download images for ALL entries in the queue
 *   --concurrency=10     Parallel downloads (default: 10)
 *   --force              Re-download and regenerate existing files
 *   --no-rebuild         Skip re-running build-weibo-relics.mjs at the end
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const THUMBS_DIR = path.join(PUBLIC_DIR, 'weibo-relics', 'thumbs');
const FULL_DIR = path.join(PUBLIC_DIR, 'weibo-relics', 'full');
const QUEUE_PATH = path.join(ROOT, '.tmp', 'weibo-relics-media-queue.json');
const DIM_CACHE_PATH = path.join(ROOT, '.tmp', 'weibo-relics-dimensions.json');

const USER_AGENT =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function parseArgs(argv) {
    const out = {
        limitPosts: 120,
        all: false,
        concurrency: 10,
        force: false,
        rebuild: true,
    };
    for (const arg of argv) {
        if (arg === '--all') out.all = true;
        else if (arg === '--force') out.force = true;
        else if (arg === '--no-rebuild') out.rebuild = false;
        else if (arg.startsWith('--limit-posts=')) out.limitPosts = Math.max(1, Number(arg.slice('--limit-posts='.length)) || 120);
        else if (arg.startsWith('--concurrency=')) out.concurrency = Math.max(1, Math.min(20, Number(arg.slice('--concurrency='.length)) || 10));
    }
    return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchImageBuffer(urls) {
    let lastError = null;
    for (const url of urls) {
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const res = await fetch(url, {
                    headers: {
                        Referer: 'https://weibo.com/',
                        'User-Agent': USER_AGENT,
                        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
                    },
                    signal: AbortSignal.timeout(20000),
                });
                if (res.status === 429 || res.status >= 500) {
                    await sleep(1200 * (attempt + 1));
                    continue;
                }
                if (!res.ok) {
                    lastError = new Error(`HTTP ${res.status} for ${url}`);
                    break;
                }
                const arrayBuf = await res.arrayBuffer();
                if (arrayBuf.byteLength < 1024) {
                    lastError = new Error(`Too small (${arrayBuf.byteLength}B) for ${url}`);
                    break;
                }
                return Buffer.from(arrayBuf);
            } catch (err) {
                lastError = err;
                await sleep(800 * (attempt + 1));
            }
        }
    }
    throw lastError || new Error('All image URLs failed');
}

async function processAvatar(avatarUrl, force) {
    if (!avatarUrl) return;
    const target = path.join(PUBLIC_DIR, 'relics', 'avatar.webp');
    if (!force && existsSync(target)) return;
    try {
        const buf = await fetchImageBuffer([avatarUrl]);
        const webp = await sharp(buf)
            .rotate()
            .resize(240, 240, { fit: 'cover' })
            .webp({ quality: 84 })
            .toBuffer();
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, webp);
        console.log(`[relics:media] saved avatar (${Math.round(webp.length / 1024)} KB)`);
    } catch (err) {
        console.warn(`[relics:media] avatar skipped: ${err.message}`);
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    if (!existsSync(QUEUE_PATH)) {
        console.error(`Queue not found: ${QUEUE_PATH}. Run node scripts/build-weibo-relics.mjs first.`);
        process.exit(1);
    }

    const queue = JSON.parse(await fs.readFile(QUEUE_PATH, 'utf8'));
    await fs.mkdir(THUMBS_DIR, { recursive: true });
    await fs.mkdir(FULL_DIR, { recursive: true });

    let dimCache = {};
    try {
        dimCache = JSON.parse(await fs.readFile(DIM_CACHE_PATH, 'utf8'));
    } catch {
        // Optional cache
    }

    await processAvatar(queue.avatarUrl, args.force);

    // Select items belonging to first N unique entries (unless --all)
    const allowedEntries = new Set();
    const targetItems = [];
    const seenPids = new Set();

    for (const item of queue.items || []) {
        if (!item?.pid || seenPids.has(item.pid)) continue;
        if (!args.all) {
            if (!allowedEntries.has(item.entryId)) {
                if (allowedEntries.size >= args.limitPosts) continue;
                allowedEntries.add(item.entryId);
            }
        } else {
            allowedEntries.add(item.entryId);
        }
        seenPids.add(item.pid);
        targetItems.push(item);
    }

    console.log(
        `[relics:media] target: ${allowedEntries.size} entries, ${targetItems.length} unique images (concurrency=${args.concurrency}, mode=${args.all ? 'ALL' : `newest ${args.limitPosts}`})`
    );

    let done = 0;
    let downloaded = 0;
    let skipped = 0;
    let failed = 0;
    let totalBytes = 0;
    const failedList = [];

    let cursor = 0;
    const startedAt = Date.now();

    async function worker() {
        while (true) {
            const idx = cursor++;
            if (idx >= targetItems.length) return;
            const item = targetItems[idx];
            const thumbPath = path.join(THUMBS_DIR, `${item.pid}.webp`);
            const fullPath = path.join(FULL_DIR, `${item.pid}.webp`);

            if (!args.force && existsSync(thumbPath) && existsSync(fullPath)) {
                skipped += 1;
                done += 1;
                continue;
            }

            try {
                const rawBuf = await fetchImageBuffer(item.urls);
                const fullResult = await sharp(rawBuf, { limitInputPixels: false })
                    .rotate()
                    .resize(1680, 1680, { fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 83 })
                    .toBuffer({ resolveWithObject: true });

                const thumbBuf = await sharp(fullResult.data)
                    .resize(640, 640, { fit: 'inside', withoutEnlargement: true })
                    .webp({ quality: 78 })
                    .toBuffer();

                await Promise.all([
                    fs.writeFile(fullPath, fullResult.data),
                    fs.writeFile(thumbPath, thumbBuf),
                ]);

                dimCache[item.pid] = {
                    width: fullResult.info.width,
                    height: fullResult.info.height,
                };
                downloaded += 1;
                totalBytes += fullResult.data.length + thumbBuf.length;
            } catch (err) {
                failed += 1;
                failedList.push({ pid: item.pid, entryId: item.entryId, error: err.message });
            } finally {
                done += 1;
                if (done % 50 === 0 || done === targetItems.length) {
                    const elapsedSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
                    const mb = (totalBytes / (1024 * 1024)).toFixed(1);
                    console.log(
                        `[relics:media] ${done}/${targetItems.length} | new=${downloaded} skip=${skipped} fail=${failed} | ${mb} MB | ${elapsedSec}s`
                    );
                }
            }
        }
    }

    await Promise.all(Array.from({ length: args.concurrency }, () => worker()));

    await fs.writeFile(DIM_CACHE_PATH, JSON.stringify(dimCache));

    if (failedList.length > 0) {
        const failPath = path.join(ROOT, '.tmp', 'weibo-relics-media-failures.json');
        await fs.writeFile(failPath, JSON.stringify(failedList, null, 2));
        console.warn(`[relics:media] ${failedList.length} images failed; logged to ${path.relative(ROOT, failPath)}`);
    }

    if (args.rebuild) {
        execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-weibo-relics.mjs')], {
            stdio: 'inherit',
        });
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
