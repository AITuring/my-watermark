import assert from 'node:assert/strict';
import test from 'node:test';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const load = createTypeScriptLoader({
    '@/utils/download-files': {},
    '@/utils/image-export': {},
});
const { buildAxisSplitPlan } = load('src/pages/split/utils.ts');

test('ratio splits overlap by the requested share of a tile and reach the far edge', () => {
    for (const orientation of ['vertical', 'horizontal']) {
        const [width, height] = orientation === 'vertical' ? [1000, 300] : [300, 1000];
        const plan = buildAxisSplitPlan(orientation, width, height, 'ratio', 1, 1, 1, 10);

        assert.deepEqual(Array.from(plan.regions, ({ start, end }) => [start, end]), [
            [0, 300], [270, 570], [540, 840], [700, 1000],
        ]);
        assert.deepEqual(Array.from(plan.overlaps, ({ size }) => size), [30, 30, 140]);
    }
});

test('zero overlap preserves the ratio step and count reduction still creates evenly spaced gaps', () => {
    const zeroOverlap = buildAxisSplitPlan('vertical', 1000, 300, 'ratio', 1, 1, 1, 0);
    assert.deepEqual(Array.from(zeroOverlap.regions, ({ start }) => start), [0, 300, 600, 700]);

    const reduced = buildAxisSplitPlan('vertical', 1000, 300, 'ratio', 1, 1, 1, 10, 1);
    assert.deepEqual(Array.from(reduced.regions, ({ start }) => start), [0, 350, 700]);
    assert.equal(reduced.gapSize, 50);
});

test('negative ratio overlap leaves a gap between every pair and keeps both edges', () => {
    for (const orientation of ['vertical', 'horizontal']) {
        const [width, height] = orientation === 'vertical' ? [1290, 300] : [300, 1290];
        const plan = buildAxisSplitPlan(orientation, width, height, 'ratio', 1, 1, 1, -10);

        assert.deepEqual(Array.from(plan.regions, ({ start, end }) => [start, end]), [
            [0, 300], [330, 630], [660, 960], [990, 1290],
        ]);
        assert.equal(plan.gapSize, 30);
        assert.equal(plan.overlaps.length, 0);
    }

    const adjusted = buildAxisSplitPlan('vertical', 1000, 300, 'ratio', 1, 1, 1, -10);
    assert.deepEqual(Array.from(adjusted.regions, ({ start }) => start), [0, 350, 700]);
    assert.equal(adjusted.gapSize, 50);
    assert.equal(adjusted.overlaps.length, 0);

    const tooShort = buildAxisSplitPlan('vertical', 600, 300, 'ratio', 1, 1, 1, -10);
    assert.deepEqual(Array.from(tooShort.regions, ({ start, end }) => [start, end]), [[0, 600]]);
});
