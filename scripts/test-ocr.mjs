import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const source = await readFile(new URL('../src/pages/ocr/model.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { validateFile, textBundle, MAX_FILE_BYTES } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
for (const name of ['DSC123.ARW', 'photo.NEF', 'Canon.CR3', 'photo.cr2', 'image.DNG', 'photo.RAF', 'photo.ORF', 'photo.RW2', 'image.HEIC', 'test.png']) {
    assert.equal(validateFile({ name, size: 50 * 1024 * 1024 }), null);
}
assert.match(validateFile({ name: 'x.arw', size: MAX_FILE_BYTES + 1 }), /256/);
assert.match(validateFile({ name: 'x.nef', size: 0 }), /为空/);
assert.match(validateFile({ name: 'image.exe', size: 10 }), /类型/);
const items = [
    { file: { name: 'same.ARW' }, status: 'done', text: '已校对文字' },
    { file: { name: 'same.NEF' }, status: 'error', error: '解码失败' },
    { file: { name: 'pending.png' }, status: 'pending' },
    { file: { name: 'empty.png' }, status: 'done', text: '' },
];
assert.equal(textBundle(items), '【same.ARW】\n已校对文字\n\n【same.NEF】\n识别失败：解码失败\n\n【pending.png】\n尚未识别\n\n【empty.png】\n（未识别到文字）');
console.log('OCR RAW import limits and batch text export checks passed');

const layoutSource = await readFile(new URL('../src/pages/ocr/result-layout.ts', import.meta.url), 'utf8');
const layoutCode = ts.transpileModule(layoutSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { orderLines } = await import(`data:text/javascript;base64,${Buffer.from(layoutCode).toString('base64')}`);
const cases = JSON.parse(await readFile(new URL('./fixtures/ocr/layout-cases.json', import.meta.url), 'utf8'));
const vertical = orderLines(cases.vertical.items, cases.vertical.width, cases.vertical.height, 'auto');
assert.equal(vertical.layout, 'vertical');
assert.equal(vertical.lines[0].text, '飞禽纹黑皮陶贯耳壶');
assert.ok(vertical.lines[1].text.startsWith('昆山市'));
assert.ok(vertical.lines[3].text.startsWith('期出土'));
assert.equal(orderLines(cases.vertical.items, 702, 1632, 'horizontal').layout, 'horizontal');
const horizontal = orderLines(cases.horizontal.items, cases.horizontal.width, cases.horizontal.height, 'auto');
assert.equal(horizontal.layout, 'horizontal');
assert.equal(horizontal.lines[0].text, '三羊首兽面纹铜尊');
for (const line of [...vertical.lines, ...horizontal.lines]) {
    assert.ok(line.box.x >= 0 && line.box.y >= 0 && line.box.width > 0 && line.box.height > 0);
    assert.ok(line.box.x + line.box.width <= 1.001 && line.box.y + line.box.height <= 1.001);
}
console.log('PaddleOCR real-geometry reading order and normalized position checks passed');

const policySource = await readFile(new URL('../src/pages/ocr/recognition-policy.ts', import.meta.url), 'utf8');
const policyCode = ts.transpileModule(policySource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { recognitionQuality, needsDetailedPass, preferDetailedPass } = await import(`data:text/javascript;base64,${Buffer.from(policyCode).toString('base64')}`);
const corpus = JSON.parse(await readFile(new URL('./fixtures/ocr/corpus-cases.json', import.meta.url), 'utf8'));
for (const id of [13,16]) {
    const c = corpus.find(item=>item.id===id);
    const lines = orderLines(c.variants[1280].items,c.width,c.height,'auto').lines;
    const start = lines.findIndex(line=>line.text.startsWith(id===13?'该砖表现':'该服饰'));
    const end = lines.findIndex(line=>line.text===(id===13?'出行场景。':'绣花裙。'));
    assert.equal(end-start,id===13?5:8,'Description must stay contiguous in its column');
    assert.ok(lines.findIndex(line=>line.text.startsWith('收藏单位'))<start);
}
const oblique = corpus.find(item=>item.id===171);
assert.ok(needsDetailedPass(oblique.variants[1280].items,Math.max(oblique.width,oblique.height)));
assert.ok(preferDetailedPass(oblique.variants[1280].items,oblique.variants[2048].items));
assert.equal(needsDetailedPass(oblique.variants[1280].items,1280),false);
const corrected = orderLines(oblique.variants[2048].items,oblique.width,oblique.height,'auto');
assert.equal(corrected.lines[0].text,'冷月栖禽图轴');
assert.ok(corrected.lines[3].text.startsWith('作者：齐白石'));
assert.ok(corrected.lines.at(-1).text==='职。');
for (const id of [38,40,173]) {
    const c=corpus.find(item=>item.id===id);
    assert.equal(preferDetailedPass(c.variants[1280].items,c.variants[2048].items),false,'Do not accept extra border fragments or marginal changes');
}
console.log('Museum corpus: columns, oblique reading order and conservative detailed-pass selection passed');

const shapeSource=await readFile(new URL('../src/pages/ocr/shape-recovery.ts',import.meta.url),'utf8');
const shapeCode=ts.transpileModule(shapeSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const {needsShapeRecovery,shapeRecoverySize,restoreShapeCoordinates}=await import(`data:text/javascript;base64,${Buffer.from(shapeCode).toString('base64')}`);
const compressed=JSON.parse(await readFile(new URL('./fixtures/ocr/compressed-label.json',import.meta.url),'utf8'));
assert.ok(needsShapeRecovery(compressed.before,compressed.width,compressed.height,30,'auto'));
assert.equal(needsShapeRecovery(compressed.before,680,244,150,'auto'),false);
assert.equal(needsShapeRecovery(compressed.before,680,244,30,'vertical'),false);
assert.equal(needsShapeRecovery(cases.vertical.items,cases.vertical.width,cases.vertical.height,30,'auto'),false);
assert.equal(needsShapeRecovery(cases.horizontal.items,cases.horizontal.width,cases.horizontal.height,30,'auto'),false);
assert.deepEqual(shapeRecoverySize(680,244,3),{width:1360,height:1464});
const originalJson=JSON.stringify(compressed.after);
const restored=restoreShapeCoordinates(compressed.after,680,244,compressed.workWidth,compressed.workHeight);
assert.equal(JSON.stringify(compressed.after),originalJson,'Coordinate mapping must not mutate model output');
for(const item of restored)for(const [x,y] of item.poly){assert.ok(x>=0&&x<=680);assert.ok(y>=0&&y<=244);}
assert.ok(restored.some(item=>item.text==='十六国'));
assert.ok(restored.some(item=>item.text==='西安市文物保护考古研究院藏'));
assert.ok(recognitionQuality(compressed.after)>recognitionQuality(compressed.before)*1.1);
assert.ok(restored.some(item=>item.text==='陕西西安焦村十六国墓M34出土'));
const bounded=shapeRecoverySize(2400,1600,3);assert.ok(bounded.width*bounded.height<=6_000_000);assert.ok(Math.max(bounded.width,bounded.height)<=4096);
console.log('Compressed Chinese label retry gating, pixel limits and original-coordinate mapping passed');
