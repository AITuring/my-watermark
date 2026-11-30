// Evaluate saved model output without rerunning inference. References are manual,
// separate from production code. Missing references never become accuracy scores.
import { readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';
const [reportPath, referencePath, outputPath] = process.argv.slice(2);
if (!outputPath) throw new Error('Usage: node scripts/evaluate-ocr-corpus.mjs comparison.json references.json evaluation.json');
async function loadModule(file) {
    const code=ts.transpileModule(await readFile(new URL(file,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
    return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
const {orderLines}=await loadModule('../src/pages/ocr/result-layout.ts');
const {needsDetailedPass,preferDetailedPass}=await loadModule('../src/pages/ocr/recognition-policy.ts');
const report=JSON.parse(await readFile(reportPath,'utf8'));
const references=JSON.parse(await readFile(referencePath,'utf8'));
const normalize=s=>s.normalize('NFKC').replace(/[\p{P}\p{Z}\p{S}\s]/gu,'').toLowerCase();
function errors(a,b){a=Array.from(normalize(a));b=Array.from(normalize(b));let prev=b.map((_,i)=>i+1);prev.unshift(0);for(let i=1;i<=a.length;i++){const row=[i];for(let j=1;j<=b.length;j++)row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=row;}return {edits:prev[b.length],characters:a.length,cer:prev[b.length]/Math.max(1,a.length)};}
const cases=report.cases.filter(c=>!c.error).map(c=>{
    const base=c.variants[1280],detail=c.variants[2048];
    const retried=needsDetailedPass(base.items,Math.max(c.width,c.height));
    const selected=retried&&preferDetailedPass(base.items,detail.items)?detail:base;
    // Exact previous algorithm for a meaningful before/after comparison.
    const old=[...base.items].sort((a,b)=>{const box=x=>{let ys=x.poly.map(p=>p[1]);return {y:Math.min(...ys),height:Math.max(...ys)-Math.min(...ys),x:Math.min(...x.poly.map(p=>p[0]))}};a=box(a);b=box(b);return Math.abs(a.y-b.y)>Math.min(a.height,b.height)*.5?a.y-b.y:a.x-b.x;}).map(x=>x.text).join('\n');
    const current=orderLines(selected.items,c.width,c.height,'auto').lines.map(x=>x.text).join('\n');
    const result={id:c.id,retried,usedDetailed:selected===detail,beforeMs:base.ms,afterMs:base.ms+(retried?detail.ms:0),before:old,after:current};
    if(references[c.id]){result.beforeErrors=errors(references[c.id],old);result.afterErrors=errors(references[c.id],current);}
    return result;
});
const evaluated=cases.filter(c=>c.afterErrors);
const totals=evaluated.reduce((s,c)=>({characters:s.characters+c.afterErrors.characters,beforeEdits:s.beforeEdits+c.beforeErrors.edits,afterEdits:s.afterEdits+c.afterErrors.edits}),{characters:0,beforeEdits:0,afterEdits:0});
await writeFile(outputPath,JSON.stringify({note:'CER includes reading order; ignores punctuation/whitespace. Node timing excludes decode, UI and dark enhancement. A small development set, not a held-out general accuracy estimate.',totals,cases},null,2)+'\n');
console.log(JSON.stringify({count:cases.length,retried:cases.filter(c=>c.retried).length,usedDetailed:cases.filter(c=>c.usedDetailed).map(c=>c.id),totals},null,2));
