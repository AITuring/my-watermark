import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const modelSource = await readFile(new URL('../src/pages/wenwu/model.ts', import.meta.url), 'utf8');
const modelJs = ts.transpileModule(modelSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const model = await import(`data:text/javascript;base64,${Buffer.from(modelJs).toString('base64')}`);

const artifacts = JSON.parse(await readFile(new URL('../public/data/195.json', import.meta.url), 'utf8'));

test('195.json maps every era into one of 7 dynasty chapters and every museum into a real province', () => {
    assert.equal(artifacts.length, 195);
    for (const item of artifacts) {
        const chapter = model.getDynastyChapterForEra(item.era);
        assert.ok(chapter && chapter.id, `Unmapped era for #${item.id}: ${item.era}`);
        const museums = model.parseArtifactMuseums(item.collectionLocation);
        assert.ok(museums.length >= 1, `No museum parsed for #${item.id}: ${item.collectionLocation}`);
        for (const m of museums) {
            const prov = model.getMuseumProvince(m);
            assert.notEqual(prov, '其他', `Unmapped province for museum "${m}" (#${item.id})`);
        }
    }
});

test('extractArtifactSpecs extracts clean dimensions, weight, and inscriptions from curatorial essays', () => {
    const hezun = artifacts.find((a) => a.id === 4);
    const hezunSpecs = model.extractArtifactSpecs(hezun.desc);
    assert.ok(hezunSpecs.some((s) => s.label === '高度' && s.value.includes('38.8')));
    assert.ok(hezunSpecs.some((s) => s.label === '铭文' && s.value.includes('122')));

    const jizha = artifacts.find((a) => a.id === 2);
    const jizhaSpecs = model.extractArtifactSpecs(jizha.desc);
    assert.ok(jizhaSpecs.some((s) => s.label === '径围' && s.value.includes('25')));
});

test('filterAndSortArtifacts filters by batch, province, museum, progress, and sorts chronologically', () => {
    const progress = {
        seenIds: new Set([1, 4, 16]),
        wishlistIds: new Set([30, 61]),
    };

    const seenOnly = model.filterAndSortArtifacts(
        artifacts,
        { ...model.DEFAULT_WENWU_FILTERS, progress: 'seen' },
        progress
    );
    assert.deepEqual(seenOnly.map((x) => x.id).sort((a, b) => a - b), [1, 4, 16]);

    const wishOnly = model.filterAndSortArtifacts(
        artifacts,
        { ...model.DEFAULT_WENWU_FILTERS, progress: 'wishlist' },
        progress
    );
    assert.deepEqual(wishOnly.map((x) => x.id).sort((a, b) => a - b), [30, 61]);

    const shaanxi = model.filterAndSortArtifacts(
        artifacts,
        { ...model.DEFAULT_WENWU_FILTERS, province: '陕西', sort: 'era-asc' },
        progress
    );
    assert.ok(shaanxi.length >= 18);
    for (let i = 1; i < shaanxi.length; i++) {
        assert.ok(
            model.getChronologicalRank(shaanxi[i - 1].era) <= model.getChronologicalRank(shaanxi[i].era),
            'Expected ascending chronological order'
        );
    }

    const batch2 = model.filterAndSortArtifacts(
        artifacts,
        { ...model.DEFAULT_WENWU_FILTERS, batch: '第二批' },
        progress
    );
    assert.equal(batch2.length, 37);
});

test('pilgrimage progress serialization and parsing validates IDs safely', () => {
    const validIds = new Set(artifacts.map((a) => a.id));
    const json = model.serializeWenwuProgress({
        seenIds: new Set([61, 4, 1]),
        wishlistIds: new Set([30]),
    });
    const parsed = model.parseWenwuProgress(json, validIds);
    assert.deepEqual(Array.from(parsed.seenIds), [1, 4, 61]);
    assert.deepEqual(Array.from(parsed.wishlistIds), [30]);

    const filteredInvalid = model.parseWenwuProgress(
        JSON.stringify({ seenIds: [1, 999, -5, 'bad'], wishlistIds: [2, 0] }),
        validIds
    );
    assert.deepEqual(Array.from(filteredInvalid.seenIds), [1]);
    assert.deepEqual(Array.from(filteredInvalid.wishlistIds), [2]);
});

test('buildMuseumSummaries and buildProvinceSummaries aggregate counts and seen progress accurately', () => {
    const seenIds = new Set([4, 5, 6, 7]);
    const museums = model.buildMuseumSummaries(artifacts, artifacts, seenIds);
    const baoji = museums.find((m) => m.name === '宝鸡青铜器博物院');
    assert.ok(baoji);
    assert.equal(baoji.total, 3);
    assert.equal(baoji.seenCount, 3);

    const provinces = model.buildProvinceSummaries(artifacts, seenIds);
    const beijing = provinces.find((p) => p.province === '北京');
    assert.ok(beijing && beijing.total >= 65);
});
