import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const nodeTestSuites = [
    'scripts/test-amap-proxy.mjs',
    'scripts/test-asset-url.mjs',
    'scripts/test-collage.mjs',
    'scripts/test-crop-image-source.mjs',
    'scripts/test-font-assets.mjs',
    'scripts/test-hydration-state.mjs',
    'scripts/test-integrated-workbench.mjs',
    'scripts/test-image-export.mjs',
    'scripts/test-museum-events.mjs',
    'scripts/test-photo-exif-batch.mjs',
    'scripts/test-puzzle-fixed-ratio.mjs',
    'scripts/test-puzzle-import-files.mjs',
    'scripts/test-puzzle-similar-photos.mjs',
    'scripts/test-relics.mjs',
    'scripts/test-route-loading.mjs',
    'scripts/test-service-worker.mjs',
    'scripts/test-song-paintings.mjs',
    'scripts/test-song-share-data.mjs',
    'scripts/test-song-statistics.mjs',
    'scripts/test-split-overlap.mjs',
    'scripts/test-watermark-caption-corrections.mjs',
    'scripts/test-watermark-compact.mjs',
    'scripts/test-watermark-downloads.mjs',
    'scripts/test-watermark-filename.mjs',
    'scripts/test-watermark-font-loading.mjs',
    'scripts/test-watermark-fonts.mjs',
    'scripts/test-watermark-layout.mjs',
    'scripts/test-watermark-minimap.mjs',
    'scripts/test-watermark-preview-urls.mjs',
    'scripts/test-watermark-preview-zoom.mjs',
    'scripts/test-watermark-rotation.mjs',
    'scripts/test-watermark-selection.mjs',
    'scripts/test-watermark-typography.mjs',
    'scripts/test-wenwu.mjs',
    'server/usage.test.mjs',
    'scripts/test-font-routing.mjs',
];

const standaloneScripts = [
    'scripts/test-ocr.mjs',
    'scripts/test-ocr-perspective.mjs',
    'scripts/test-people-onnx.mjs',
    'scripts/test-people-sort.mjs',
    'scripts/test-river-physics.mjs',
    'scripts/test-spectral-ocean.mjs',
    'scripts/test-water-system.mjs',
    'scripts/test-ancient-wave-ink.mjs',
    'scripts/test-ancient-wave-physics.mjs',
];

function run(args) {
    const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
    if (result.status !== 0) {
        process.exit(result.status ?? 1);
    }
}

run(['--test', ...nodeTestSuites]);

for (const script of standaloneScripts) {
    console.log(`\n▶ ${script}`);
    run([script]);
}

if (process.argv.includes('--with-prerender') && existsSync(`${root}/dist/prerender-manifest.json`)) {
    console.log('\n▶ scripts/test-prerender.mjs');
    run(['--test', 'scripts/test-prerender.mjs']);
}
