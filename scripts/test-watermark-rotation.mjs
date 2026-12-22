import assert from "node:assert/strict";
import test from "node:test";
import { createTypeScriptLoader } from "./helpers/load-typescript.mjs";

const load = createTypeScriptLoader({});
const { normalizeImageRotation, getRotatedDimensions } = load("src/utils/image-rotation.ts");
const { buildImagesWithPositions } = load("src/pages/watermark/helpers.ts");

test("normalizeImageRotation snaps and wraps angles to 0/90/180/270", () => {
    assert.equal(normalizeImageRotation(0), 0);
    assert.equal(normalizeImageRotation(90), 90);
    assert.equal(normalizeImageRotation(180), 180);
    assert.equal(normalizeImageRotation(270), 270);
    assert.equal(normalizeImageRotation(360), 0);
    assert.equal(normalizeImageRotation(-90), 270);
    assert.equal(normalizeImageRotation(-180), 180);
    assert.equal(normalizeImageRotation(450), 90);
});

test("getRotatedDimensions swaps width and height only for 90 and 270 degrees", () => {
    assert.deepEqual({ ...getRotatedDimensions(4000, 1200, 0) }, { width: 4000, height: 1200 });
    assert.deepEqual({ ...getRotatedDimensions(4000, 1200, 90) }, { width: 1200, height: 4000 });
    assert.deepEqual({ ...getRotatedDimensions(4000, 1200, 180) }, { width: 4000, height: 1200 });
    assert.deepEqual({ ...getRotatedDimensions(4000, 1200, 270) }, { width: 1200, height: 4000 });
});

test("buildImagesWithPositions forwards per-image rotation and defaults to 0", () => {
    const fileA = { name: "a.jpg" };
    const fileB = { name: "b.jpg" };
    const result = buildImagesWithPositions(
        [
            { id: "a", file: fileA, width: 1200, height: 4000, imageRotation: 90 },
            { id: "b", file: fileB, width: 2000, height: 1500 },
        ],
        []
    );
    assert.equal(result[0].imageRotation, 90);
    assert.equal(result[1].imageRotation, 0);
});
