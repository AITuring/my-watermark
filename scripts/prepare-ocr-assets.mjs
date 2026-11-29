import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = 'public/ocr/assets/v1';
await mkdir(`${root}/core`, { recursive: true });
await mkdir(`${root}/lang`, { recursive: true });
await cp('node_modules/tesseract.js/dist/worker.min.js', `${root}/worker.min.js`);
for (const file of await readdir('node_modules/tesseract.js-core')) {
    if (/^tesseract-core(?:-simd|-relaxedsimd)?-lstm\.wasm(?:\.js)?$/.test(file)) await cp(`node_modules/tesseract.js-core/${file}`, `${root}/core/${file}`);
}
for (const lang of ['chi_sim', 'chi_tra', 'eng', 'chi_sim_vert']) {
    await cp(`node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`, `${root}/lang/${lang}.traineddata.gz`);
}
await mkdir(`${root}/raw`, { recursive: true });
for (const file of ['index.js', 'worker.js', 'libraw.js', 'libraw.wasm']) await cp(`node_modules/libraw-wasm/dist/${file}`, `${root}/raw/${file}`);
for (const [from, to] of [['node_modules/tesseract.js/LICENSE', 'TESSERACT-LICENSE'], ['node_modules/tesseract.js-core/LICENSE', 'CORE-LICENSE'], ['node_modules/libraw-wasm/LICENSE', 'LIBRAW-LICENSE']]) {
    await cp(from, `${root}/${to}`).catch(() => {});
}
async function walk(dir) {
    const results = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        results.push(...(entry.isDirectory() ? await walk(full) : [`/${full.replace(/^public\//, '')}`]));
    }
    return results;
}
await writeFile('public/ocr/assets/files.json', JSON.stringify(await walk(root)));
console.log('Prepared self-hosted OCR, language models and RAW decoder');
