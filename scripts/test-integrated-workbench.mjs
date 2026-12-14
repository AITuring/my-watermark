import assert from 'node:assert/strict';
import test from 'node:test';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const model = createTypeScriptLoader()('src/pages/batch-workbench/model.ts');

test('per-image values inherit new batch defaults except fields explicitly overridden', () => {
  const defaults = { ...model.DEFAULT_RECIPE, watermarkText: '旧署名', quality: 0.9 };
  const overrides = { watermarkX: 0.2, watermarkText: '单张标题' };
  const nextDefaults = { ...defaults, quality: 0.72, watermarkColor: '#333333' };
  const result = model.resolveRecipe(nextDefaults, overrides);
  assert.equal(result.watermarkText, '单张标题');
  assert.equal(result.watermarkX, 0.2);
  assert.equal(result.quality, 0.72);
  assert.equal(result.watermarkColor, '#333333');
});

test('a quarter turn carries the crop to the same source pixels', () => {
  const transformed = model.transformCropForRotation({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 },
    400, 300, 0, 90);
  assert.ok(Math.abs(transformed.x - 0.4) < 0.005);
  assert.ok(Math.abs(transformed.y - 0.1) < 0.005);
  assert.ok(Math.abs(transformed.w - 0.4) < 0.005);
  assert.ok(Math.abs(transformed.h - 0.3) < 0.005);
});

test('fixed output size and versioned names remain stable across a crop', () => {
  const recipe = { ...model.DEFAULT_RECIPE, rotation: 90, cropMode: 'fixed',
    fixedWidth: 1080, fixedHeight: 1350 };
  const geometry = model.getGeometry(4000, 3000, recipe);
  assert.deepEqual([geometry.rotatedWidth, geometry.rotatedHeight], [3000, 4000]);
  assert.deepEqual([geometry.outputWidth, geometry.outputHeight], [1080, 1350]);
  assert.equal(model.outputName('DSC00123.ARW', 'jpeg', 2), 'DSC00123-edited-v2.jpg');
});
