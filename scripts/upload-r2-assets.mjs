#!/usr/bin/env node
/**
 * Upload large static asset directories from public/ to Cloudflare R2 using
 * native Node.js fetch + AWS Signature V4 (zero external dependencies).
 *
 * Required environment variables:
 *   R2_ACCOUNT_ID          Cloudflare Account ID
 *   R2_BUCKET              Target R2 bucket name
 *   R2_ACCESS_KEY_ID       R2 S3 API Access Key ID (or temporary credential)
 *   R2_SECRET_ACCESS_KEY   R2 S3 API Secret Access Key (or temporary credential)
 * Optional:
 *   R2_SESSION_TOKEN       Temporary session token (from /r2/temp-access-credentials)
 *   R2_ENDPOINT            Override S3 endpoint (default: https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
 *
 * CLI flags:
 *   --dry-run              Print planned uploads without sending requests
 *   --only=dir1,dir2       Comma-separated subset of directories to upload
 *   --concurrency=12       Max parallel uploads (default: 12)
 *   --skip-existing        Skip objects that already exist in R2 with identical MD5/ETag
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');

const DEFAULT_GROUPS = [
    'song-paintings/thumbnails',
    'models/people-sort',
    'river',
    'wenwu',
];

const CONTENT_TYPES = {
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.gltf': 'model/gltf+json',
    '.glb': 'model/gltf-binary',
    '.bin': 'application/octet-stream',
    '.onnx': 'application/octet-stream',
    '.wasm': 'application/wasm',
    '.hdr': 'image/vnd.radiance',
};

function cacheControlFor(objectKey) {
    // Song painting thumbnails and Weibo relic images include unique immutable IDs/hashes in filenames.
    if (
        objectKey.startsWith('song-paintings/thumbnails/') ||
        objectKey.startsWith('wenwu/thumbnails/') ||
        objectKey.startsWith('models/people-sort/ort/') ||
        objectKey.startsWith('weibo-relics/thumbs/') ||
        objectKey.startsWith('weibo-relics/full/')
    ) {
        return 'public, max-age=31536000, immutable';
    }
    return 'public, max-age=2592000, stale-while-revalidate=31536000';
}

function contentTypeFor(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    return CONTENT_TYPES[ext] || 'application/octet-stream';
}

function sha256Hex(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}

function md5Hex(data) {
    return crypto.createHash('md5').update(data).digest('hex');
}

function hmac(key, data) {
    return crypto.createHmac('sha256', key).update(data).digest();
}

function encodeS3Path(key) {
    return key.split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

function signS3Request({ method, endpoint, bucket, key, headers, payloadHash, accessKeyId, secretAccessKey, sessionToken }) {
    const url = new URL(`${endpoint.replace(/\/+$/, '')}/${bucket}/${encodeS3Path(key)}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const region = 'auto';
    const service = 's3';

    const signedHeadersMap = new Map();
    signedHeadersMap.set('host', url.host);
    signedHeadersMap.set('x-amz-content-sha256', payloadHash);
    signedHeadersMap.set('x-amz-date', amzDate);
    if (sessionToken) signedHeadersMap.set('x-amz-security-token', sessionToken);
    for (const [k, v] of Object.entries(headers || {})) {
        if (v !== undefined && v !== null) signedHeadersMap.set(k.toLowerCase(), String(v).trim());
    }

    const sortedKeys = [...signedHeadersMap.keys()].sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${signedHeadersMap.get(k)}\n`).join('');
    const signedHeaders = sortedKeys.join(';');
    const canonicalRequest = [
        method,
        url.pathname,
        '',
        canonicalHeaders,
        signedHeaders,
        payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign = [
        'AWS4-HMAC-SHA256',
        amzDate,
        credentialScope,
        sha256Hex(canonicalRequest),
    ].join('\n');

    const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
    const kRegion = hmac(kDate, region);
    const kService = hmac(kRegion, service);
    const kSigning = hmac(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    const outHeaders = Object.fromEntries(signedHeadersMap.entries());
    delete outHeaders.host;
    outHeaders.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
    return { url: url.href, headers: outHeaders };
}

async function collectFiles(dirPath) {
    const results = [];
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
        if (entry.name === '.DS_Store') continue;
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
            results.push(...await collectFiles(full));
        } else if (entry.isFile()) {
            results.push(full);
        }
    }
    return results;
}

function parseArgs(argv) {
    const dryRun = argv.includes('--dry-run');
    const skipExisting = argv.includes('--skip-existing');
    const onlyArg = argv.find((a) => a.startsWith('--only='));
    const concArg = argv.find((a) => a.startsWith('--concurrency='));
    const groups = onlyArg
        ? onlyArg.slice('--only='.length).split(',').map((s) => s.trim().replace(/^\/+|\/+$/g, '')).filter(Boolean)
        : DEFAULT_GROUPS;
    const concurrency = Math.max(1, Math.min(32, Number(concArg?.slice('--concurrency='.length)) || 12));
    return { dryRun, skipExisting, groups, concurrency };
}

async function withRetries(fn, attempts = 3) {
    let lastError;
    for (let i = 0; i < attempts; i++) {
        try {
            return await fn();
        } catch (err) {
            lastError = err;
            if (i + 1 < attempts) {
                await new Promise((r) => setTimeout(r, 400 * (i + 1)));
            }
        }
    }
    throw lastError;
}

async function main() {
    const { dryRun, skipExisting, groups, concurrency } = parseArgs(process.argv.slice(2));
    const files = [];
    for (const group of groups) {
        const absDir = path.join(PUBLIC_DIR, group);
        const list = await collectFiles(absDir);
        files.push(...list);
    }
    files.sort();

    let totalBytes = 0;
    for (const f of files) {
        totalBytes += (await fs.stat(f)).size;
    }
    console.log(`Found ${files.length} files (${(totalBytes / 1024 / 1024).toFixed(2)} MB) across: ${groups.join(', ')}`);

    if (dryRun) {
        for (const sample of files.slice(0, 10)) {
            const key = path.relative(PUBLIC_DIR, sample).split(path.sep).join('/');
            console.log(`  [dry-run] PUT ${key} (${contentTypeFor(sample)}, ${cacheControlFor(key)})`);
        }
        if (files.length > 10) console.log(`  ... and ${files.length - 10} more files`);
        return;
    }

    const accountId = process.env.R2_ACCOUNT_ID;
    const bucket = process.env.R2_BUCKET;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    const sessionToken = process.env.R2_SESSION_TOKEN;
    const endpoint = process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
        console.error('Missing required env vars: R2_ACCOUNT_ID (or R2_ENDPOINT), R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY');
        process.exit(1);
    }

    let uploaded = 0;
    let skipped = 0;
    let uploadedBytes = 0;
    let cursor = 0;

    async function worker() {
        while (true) {
            const index = cursor++;
            if (index >= files.length) break;
            const filePath = files[index];
            const key = path.relative(PUBLIC_DIR, filePath).split(path.sep).join('/');
            const body = await fs.readFile(filePath);

            if (skipExisting) {
                const etagExpected = `"${md5Hex(body)}"`;
                const headReq = signS3Request({
                    method: 'HEAD',
                    endpoint,
                    bucket,
                    key,
                    headers: {},
                    payloadHash: sha256Hex(''),
                    accessKeyId,
                    secretAccessKey,
                    sessionToken,
                });
                const headRes = await withRetries(() => fetch(headReq.url, { method: 'HEAD', headers: headReq.headers }));
                if (headRes.ok && headRes.headers.get('etag') === etagExpected) {
                    skipped++;
                    continue;
                }
            }

            const payloadHash = sha256Hex(body);
            const putReq = signS3Request({
                method: 'PUT',
                endpoint,
                bucket,
                key,
                headers: {
                    'content-type': contentTypeFor(filePath),
                    'cache-control': cacheControlFor(key),
                },
                payloadHash,
                accessKeyId,
                secretAccessKey,
                sessionToken,
            });

            await withRetries(async () => {
                const res = await fetch(putReq.url, {
                    method: 'PUT',
                    headers: putReq.headers,
                    body,
                });
                if (!res.ok) {
                    const text = await res.text().catch(() => '');
                    throw new Error(`PUT ${key} failed (${res.status}): ${text.slice(0, 200)}`);
                }
            });

            uploaded++;
            uploadedBytes += body.length;
            const done = uploaded + skipped;
            if (done % 100 === 0 || done === files.length) {
                console.log(`Progress: ${done}/${files.length} (uploaded=${uploaded}, skipped=${skipped}, ${(uploadedBytes / 1024 / 1024).toFixed(1)} MB)`);
            }
        }
    }

    await Promise.all(Array.from({ length: concurrency }, () => worker()));
    console.log(`Done: uploaded=${uploaded} (${(uploadedBytes / 1024 / 1024).toFixed(2)} MB), skipped=${skipped}`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
