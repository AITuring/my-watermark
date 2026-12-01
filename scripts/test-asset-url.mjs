import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = await readFile(new URL('../src/utils/asset-url.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;

const {
    normalizeAssetCdnBase,
    resolveExternalAssetUrl,
    resolveWorkerAssetUrl,
} = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('normalizeAssetCdnBase trims whitespace and trailing slashes', () => {
    assert.equal(normalizeAssetCdnBase(undefined), '');
    assert.equal(normalizeAssetCdnBase('   '), '');
    assert.equal(normalizeAssetCdnBase('https://cdn.example.com///'), 'https://cdn.example.com');
    assert.equal(normalizeAssetCdnBase('  https://cdn.example.com/static/  '), 'https://cdn.example.com/static');
});

test('resolveExternalAssetUrl falls back to app base path when CDN base is unset', () => {
    assert.equal(
        resolveExternalAssetUrl('/song-paintings/thumbnails/volume-1/a.webp', { cdnBase: '', appBase: '/' }),
        '/song-paintings/thumbnails/volume-1/a.webp',
    );
    assert.equal(
        resolveExternalAssetUrl('models/people-sort/onnx/sface.onnx', { cdnBase: '', appBase: '/' }),
        '/models/people-sort/onnx/sface.onnx',
    );
    assert.equal(
        resolveExternalAssetUrl('/river/forest.hdr', { cdnBase: '', appBase: '/my-watermark/' }),
        '/my-watermark/river/forest.hdr',
    );
    assert.equal(
        resolveExternalAssetUrl('river/forest.hdr', { cdnBase: '', appBase: 'my-watermark' }),
        '/my-watermark/river/forest.hdr',
    );
});

test('resolveExternalAssetUrl rewrites relative and root-relative paths onto CDN origin', () => {
    assert.equal(
        resolveExternalAssetUrl('/song-paintings/thumbnails/volume-1/a.webp', {
            cdnBase: 'https://assets.example.com/',
            appBase: '/',
        }),
        'https://assets.example.com/song-paintings/thumbnails/volume-1/a.webp',
    );
    assert.equal(
        resolveExternalAssetUrl('models/people-sort', {
            cdnBase: 'https://pub-1234.r2.dev',
            appBase: '/',
        }),
        'https://pub-1234.r2.dev/models/people-sort',
    );
    assert.equal(
        resolveExternalAssetUrl('/river/tree/tree.gltf', {
            cdnBase: 'https://assets.example.com/media/',
            appBase: '/my-watermark/',
        }),
        'https://assets.example.com/media/river/tree/tree.gltf',
    );
});

test('resolveExternalAssetUrl preserves already-absolute and inline URLs unchanged', () => {
    for (const value of [
        'https://other.example.com/a.webp',
        'http://localhost:8123/river/forest.hdr',
        'data:image/webp;base64,AAAA',
        'blob:https://example.com/1234',
        '',
    ]) {
        assert.equal(
            resolveExternalAssetUrl(value, { cdnBase: 'https://assets.example.com', appBase: '/' }),
            value,
        );
    }
});

test('resolveWorkerAssetUrl returns absolute URLs for both local and CDN origins', () => {
    assert.equal(
        resolveWorkerAssetUrl('models/people-sort/onnx/yunet.onnx', 'https://app.example.com', {
            cdnBase: '',
            appBase: '/',
        }),
        'https://app.example.com/models/people-sort/onnx/yunet.onnx',
    );
    assert.equal(
        resolveWorkerAssetUrl('models/people-sort/onnx/yunet.onnx', 'https://app.example.com', {
            cdnBase: 'https://assets.example.com/',
            appBase: '/',
        }),
        'https://assets.example.com/models/people-sort/onnx/yunet.onnx',
    );
});
