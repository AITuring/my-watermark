// Read-only, local corpus comparison. Input JSON: [{id, preview, reference?}].
// RAW previews are extracted separately; nothing is uploaded or written to originals.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { PaddleOCR, normalizeOcrPipelineConfig } from '@paddleocr/paddleocr-js';
const [manifest, output] = process.argv.slice(2);
if (!manifest || !output) throw new Error('Usage: node scripts/benchmark-ocr-corpus.mjs manifest.json report.json');
const cases = JSON.parse(await readFile(manifest, 'utf8'));
const root = path.resolve('public/ocr/assets/v2/models');
const pipelineConfig = normalizeOcrPipelineConfig({ pipeline_name: 'OCR', SubModules: {
    TextDetection: { model_name: 'PP-OCRv5_mobile_det', model_dir: { url: `${root}/PP-OCRv5_mobile_det.tar` } },
    TextRecognition: { model_name: 'PP-OCRv5_mobile_rec', model_dir: { url: `${root}/PP-OCRv5_mobile_rec.tar` } },
} });
const ocr = new PaddleOCR({ pipelineConfig, ortOptions: { backend: 'wasm', numThreads: 1, wasmPaths: `${path.resolve('node_modules/onnxruntime-web/dist')}/` }, fetch: async url => new Response(await readFile(url)) });
ocr.ensureServedFromHttp = () => {};
ocr.sourceToMat = (cv, source) => { const mat = cv.matFromImageData(source); return { width: source.width, height: source.height, mat, dispose: () => mat.delete() }; };
const report = { environment: 'Node CPU/WASM adapter; not browser timing', cases: [] };
try {
    await ocr.initialize();
    for (const entry of cases) {
        const item = { ...entry, variants: {} };
        try {
            const { data, info } = await sharp(entry.preview).rotate().resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            item.width = info.width; item.height = info.height;
            for (const limit of [1280, 2048]) {
                const [result] = await ocr.predict({ width: info.width, height: info.height, data: new Uint8ClampedArray(data) }, { textDetLimitSideLen: limit, textDetLimitType: 'max', textRecScoreThresh: .55 });
                item.variants[limit] = { items: result.items, ms: result.metrics.totalMs };
            }
            console.log(`${entry.id}: ${Object.entries(item.variants).map(([limit, v]) => `${limit}: ${v.items.length} lines, ${v.items.map(x => x.text).join(' / ')}`).join('\n  ')}`);
        } catch (error) { item.error = String(error); console.error(entry.id, item.error); }
        report.cases.push(item);
        await writeFile(output, JSON.stringify(report, null, 2) + '\n');
    }
} finally { await ocr.dispose(); }
