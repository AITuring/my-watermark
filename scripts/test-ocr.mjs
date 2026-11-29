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
