import assert from "node:assert/strict";
import test from "node:test";
import { createTypeScriptLoader } from "./helpers/load-typescript.mjs";

const load = createTypeScriptLoader({});
const {
    resolveTargetImages,
    toggleImageSelection,
    reconcileSelectionAfterDelete,
} = load("src/pages/watermark/selection-scope.ts");

const imgs = [
    { id: "a", width: 100, height: 100, file: { name: "a.jpg" } },
    { id: "b", width: 100, height: 100, file: { name: "b.jpg" } },
    { id: "c", width: 100, height: 100, file: { name: "c.jpg" } },
    { id: "d", width: 100, height: 100, file: { name: "d.jpg" } },
];

test("resolveTargetImages returns selected subset in gallery order or falls back to current", () => {
    const selected = resolveTargetImages(imgs, new Set(["c", "a"]), imgs[1]);
    assert.deepEqual(Array.from(selected, (i) => i.id), ["a", "c"]);

    const fallback = resolveTargetImages(imgs, new Set(), imgs[2]);
    assert.deepEqual(Array.from(fallback, (i) => i.id), ["c"]);
});

test("toggleImageSelection toggles individual ids, never empties selection, and supports shift-range", () => {
    const added = toggleImageSelection(imgs, new Set(["a"]), "c", "a");
    assert.deepEqual([...added], ["a", "c"]);

    const removed = toggleImageSelection(imgs, added, "a", "a");
    assert.deepEqual([...removed], ["c"]);

    const keptLast = toggleImageSelection(imgs, removed, "c", "c");
    assert.deepEqual([...keptLast], ["c"]);

    const ranged = toggleImageSelection(imgs, new Set(["a"]), "d", "b", { shiftKey: true });
    assert.deepEqual([...ranged].sort(), ["a", "b", "c", "d"]);
});

test("reconcileSelectionAfterDelete drops deleted id and falls back to next current if empty", () => {
    const remaining = [imgs[1], imgs[2], imgs[3]];
    const kept = reconcileSelectionAfterDelete(remaining, new Set(["a", "c"]), "a", "b");
    assert.deepEqual([...kept], ["c"]);

    const fallback = reconcileSelectionAfterDelete(remaining, new Set(["a"]), "a", "b");
    assert.deepEqual([...fallback], ["b"]);
});
