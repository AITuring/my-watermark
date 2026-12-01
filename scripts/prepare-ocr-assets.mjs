import { cp, mkdir, readdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const root = 'public/ocr/assets/v2';
const sdk=JSON.parse(await readFile('node_modules/@paddleocr/paddleocr-js/package.json','utf8'));
if(sdk.version!=='0.4.2')throw new Error('Review the pinned PaddleOCR worker protocol before upgrading the SDK.');
const runtime=JSON.parse(await readFile('node_modules/onnxruntime-web/package.json','utf8'));
if(runtime.version!=='1.24.3')throw new Error('PaddleOCR 0.4.2 worker requires matching ONNX Runtime 1.24.3 assets.');
const models=JSON.parse(await readFile('scripts/ocr-models.json','utf8'));
await mkdir(`${root}/models`,{recursive:true});
for(const model of models){
    const target=`${root}/models/${model.file}`;
    const valid=async()=>{try{const bytes=await readFile(target);return bytes.length===model.bytes&&createHash('sha256').update(bytes).digest('hex')===model.sha256;}catch{return false;}};
    if(!await valid()){
        console.log(`Downloading pinned ${model.name} model…`);
        const response=await fetch(model.url,{signal:AbortSignal.timeout(180000)});
        if(!response.ok)throw new Error(`${model.name}: HTTP ${response.status}`);
        const bytes=Buffer.from(await response.arrayBuffer());
        if(bytes.length!==model.bytes||createHash('sha256').update(bytes).digest('hex')!==model.sha256)throw new Error(`${model.name}: checksum mismatch`);
        await writeFile(target+'.part',bytes);await rename(target+'.part',target);
    }
}
const workerFile=(await readdir('node_modules/@paddleocr/paddleocr-js/dist/assets')).find(file=>/^worker-entry-.*\.js$/.test(file));
if(!workerFile)throw new Error('Official PaddleOCR worker not found');
await cp(`node_modules/@paddleocr/paddleocr-js/dist/assets/${workerFile}`,`${root}/paddle-worker.js`);
await mkdir(`${root}/ort`,{recursive:true});
for(const file of ['ort-wasm-simd-threaded.jsep.mjs','ort-wasm-simd-threaded.jsep.wasm'])await cp(`node_modules/onnxruntime-web/dist/${file}`,`${root}/ort/${file}`);
await mkdir(`${root}/raw`,{recursive:true});
for(const file of ['index.js','worker.js','libraw.js','libraw.wasm'])await cp(`node_modules/libraw-wasm/dist/${file}`,`${root}/raw/${file}`);
await writeFile(`${root}/THIRD-PARTY.txt`,[
 'PaddleOCR SDK 0.4.2 and PP-OCRv5 models: Apache-2.0. https://github.com/PaddlePaddle/PaddleOCR',
 'Model source URLs and SHA-256 checksums: scripts/ocr-models.json in the application source.',
 'ONNX Runtime Web 1.24.3: MIT. https://github.com/microsoft/onnxruntime',
 'OpenCV.js (bundled by PaddleOCR): Apache-2.0. https://github.com/opencv/opencv',
 'LibRaw-Wasm 1.6.0: ISC wrapper; LibRaw has its own LGPL/CDDL licenses. https://github.com/ybouane/LibRaw-Wasm',
].join('\n')+'\n');
async function walk(dir){const files=[];for(const entry of await readdir(dir,{withFileTypes:true})){const full=path.join(dir,entry.name);files.push(...(entry.isDirectory()?await walk(full):[`/${full.replace(/^public\//,'')}`]));}return files;}
await writeFile('public/ocr/assets/files.json',JSON.stringify(await walk(root)));
// The native-free v2 package replaces the old Tesseract assets.
await rm('public/ocr/assets/v1',{recursive:true,force:true});
console.log('Prepared pinned offline PaddleOCR models, matching WASM runtime and RAW decoder');
