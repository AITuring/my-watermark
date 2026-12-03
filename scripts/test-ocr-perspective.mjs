import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/pages/ocr/perspective.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const {perspectiveMap,perspectiveSize}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const points=[{x:.38,y:.36},{x:.98,y:.48},{x:.89,y:.6},{x:.31,y:.45}];
const map=perspectiveMap(points);
for(const [i,[u,v]] of [[0,0],[1,0],[1,1],[0,1]].entries()){const p=map(u,v);assert.ok(Math.abs(p.x-points[i].x)<1e-9);assert.ok(Math.abs(p.y-points[i].y)<1e-9);}
const rect=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
assert.deepEqual(perspectiveMap(rect)(.25,.75),{x:.25,y:.75});
assert.deepEqual(perspectiveSize(rect,1000,200,3),{width:1000,height:600});
assert.throws(()=>perspectiveMap([points[0],points[2],points[1],points[3]]),/四角/);
assert.throws(()=>perspectiveMap([]),/四角/);
assert.throws(()=>perspectiveMap(rect.map(p=>({...p,x:NaN}))),/四角/);
const large=perspectiveSize(rect,9504,6336,4);assert.ok(large.width*large.height<=6_010_000);assert.ok(Math.max(large.width,large.height)<=4096);
console.log('OCR projective corners, identity, invalid selections and memory bounds passed');
// Exercise the actual bilinear sampler with known pixels, without a DOM runtime.
const {rectifyCanvas}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const originalDocument=globalThis.document;
let captured;
globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:image=>{captured=image.data;}})})};
try {
    const rgba=new Uint8ClampedArray([0,0,0,255,255,0,0,255,0,255,0,255,255,255,0,255]);
    const source={width:2,height:2,getContext:()=>({getImageData:()=>({data:rgba})})};
    const identity=await rectifyCanvas(source,rect,1);
    assert.equal(identity.width,2);assert.equal(identity.height,2);assert.deepEqual(captured,rgba);
    const stretched=await rectifyCanvas(source,rect,2);
    assert.equal(stretched.height,4);assert.deepEqual(Array.from(captured.slice(8,12)),[0,85,0,255]);
} finally {if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;}
console.log('OCR actual pixel sampler preserves identity and interpolates stretched pixels');
const {perspectiveSourceCrop}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const crop=perspectiveSourceCrop(points,9504,6336);
assert.ok(crop.width>4096* (crop.cropWidth/9504),'Source crop must retain more detail than a 4096-wide whole-photo preview');
assert.ok(crop.width*crop.height<=12_000_000);
assert.ok(crop.width<=6144&&crop.height<=6144);
for(let i=0;i<4;i++){
    assert.ok(Math.abs((crop.points[i].x*(crop.cropWidth-1)+crop.left)/9503-points[i].x)<1e-9);
    assert.ok(Math.abs((crop.points[i].y*(crop.cropHeight-1)+crop.top)/6335-points[i].y)<1e-9);
}
const mobileCrop=perspectiveSourceCrop(points,9504,6336,6_000_000);
assert.ok(mobileCrop.width*mobileCrop.height<=6_000_000);
console.log('OCR source-resolution crop preserves corner mapping and bounds desktop/mobile memory');
