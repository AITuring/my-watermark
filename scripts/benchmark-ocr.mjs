// Same official PP-OCRv5 models and pipeline, run on CPU/WASM through a Node-only
// image/fetch adapter. Browser/offline acceptance remains a separate check.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import ts from 'typescript';
import JSZip from 'jszip';
import { PaddleOCR, normalizeOcrPipelineConfig } from '@paddleocr/paddleocr-js';
const options=Object.fromEntries(Array.from({length:Math.floor((process.argv.length-2)/2)},(_,i)=>[process.argv[2+i*2].replace(/^--/,''),process.argv[3+i*2]]));
if(!options.vertical)throw new Error('Usage: node scripts/benchmark-ocr.mjs --vertical image [--tilted image --dark image --sword image --baseline-zip archive --output report.json]');
const references=JSON.parse(await readFile(new URL('./fixtures/ocr/references.json',import.meta.url),'utf8'));
const source=await readFile(new URL('../src/pages/ocr/result-layout.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const {orderLines}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{S}\s]/gu,'');
function cer(reference,actual){const a=Array.from(normalize(reference)),b=Array.from(normalize(actual));let previous=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const row=[i];for(let j=1;j<=b.length;j++)row[j]=Math.min(row[j-1]+1,previous[j]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));previous=row;}return previous[b.length]/Math.max(1,a.length);}
const root=path.resolve('public/ocr/assets/v2/models');
const pipelineConfig=normalizeOcrPipelineConfig({pipeline_name:'OCR',SubModules:{
 TextDetection:{model_name:'PP-OCRv5_mobile_det',model_dir:{url:root+'/PP-OCRv5_mobile_det.tar'}},
 TextRecognition:{model_name:'PP-OCRv5_mobile_rec',model_dir:{url:root+'/PP-OCRv5_mobile_rec.tar'}}
}});
const ocr=new PaddleOCR({pipelineConfig,ortOptions:{backend:'wasm',numThreads:1,wasmPaths:path.resolve('node_modules/onnxruntime-web/dist')+'/'},fetch:async url=>new Response(await readFile(url))});
// The SDK's public browser subclass installs DOM adapters; replace only those
// adapters for this Node test. Recognition code and weights are unchanged.
ocr.ensureServedFromHttp=()=>{};
ocr.sourceToMat=(cv,source)=>{const mat=cv.matFromImageData(source);return{width:source.width,height:source.height,mat,dispose:()=>mat.delete()}};
const initialization=await ocr.initialize();
const report={engine:'PP-OCRv5 mobile',environment:'Node CPU/WASM, 1 thread (not browser latency)',initializationMs:initialization.elapsedMs,cases:{}};
try{
 for(const name of ['tilted','vertical','dark','sword']){
  if(!options[name])continue;
  const {data,info}=await sharp(options[name]).rotate().resize({width:2048,height:2048,fit:'inside',withoutEnlargement:true}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const [result]=await ocr.predict({width:info.width,height:info.height,data:new Uint8ClampedArray(data)},{textDetLimitSideLen:1280,textDetLimitType:'max',textRecScoreThresh:.55});
  const ordered=orderLines(result.items,info.width,info.height,'auto');const text=ordered.lines.map(line=>line.text).join('\n');
  const matches=references[name].phrases.map(phrase=>({phrase,matched:normalize(text).includes(normalize(phrase))}));
  for(const match of matches)assert.ok(match.matched,`${name}: missing ${match.phrase}`);
  report.cases[name]={text,layout:ordered.layout,recognizeMs:result.metrics.totalMs,phrases:matches,items:result.items};
  if(references[name].text)report.cases[name].characterErrorRate=cer(references[name].text,text);
  if(name==='vertical')assert.equal(ordered.layout,'vertical');
  console.log(`${name}: ${matches.filter(x=>x.matched).length}/${matches.length} phrases, ${result.metrics.totalMs.toFixed(0)} ms${references[name].text?`, CER ${(report.cases[name].characterErrorRate*100).toFixed(2)}%`:''}`);
 }
 if(options['baseline-zip']){
  const zip=await JSZip.loadAsync(await readFile(options['baseline-zip']));const name=Object.keys(zip.files).find(name=>name.includes('115d2c46')&&name.endsWith('.txt'));
  if(!name)throw new Error('The supplied archive has no previous vertical sample result');
  const text=await zip.file(name).async('string');report.baseline={source:'previous browser Tesseract run, user sample archive',text,characterErrorRate:cer(references.vertical.text,text)};
  console.log(`Previous browser CER: ${(report.baseline.characterErrorRate*100).toFixed(2)}%`);
 }
 if(options.output)await writeFile(options.output,JSON.stringify(report,null,2)+'\n');
}finally{await ocr.dispose();}
