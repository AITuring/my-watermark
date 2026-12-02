import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');

// Load asset-url + relics model in Node without bundler
const assetUrlSource = await readFile(new URL('../src/utils/asset-url.ts', import.meta.url), 'utf8');
const assetUrlJs = ts.transpileModule(assetUrlSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const assetUrlDataUri = `data:text/javascript;base64,${Buffer.from(assetUrlJs).toString('base64')}`;

const modelSource = (await readFile(new URL('../src/pages/relics/model.ts', import.meta.url), 'utf8')).replace(
    '../../utils/asset-url',
    assetUrlDataUri
);
const modelJs = ts.transpileModule(modelSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const model = await import(`data:text/javascript;base64,${Buffer.from(modelJs).toString('base64')}`);

const sampleEntries = [
    {
        id: 'Ru4O0bOYo',
        section: 'artifact',
        title: '东汉·“魏武王常所用挌虎大戟”圭形石牌',
        dynasty: '秦汉',
        dynastyExact: '东汉',
        category: '造像石刻',
        museums: ['曹操高陵遗址博物馆'],
        collectionMuseum: '曹操高陵遗址博物馆',
        provenance: '安阳曹操高陵出土',
        excerpt: '圭形石牌阴刻九字',
        paragraphs: ['图1~图3为全景，图4为铭文细节，#魏武王# 极珍贵。'],
        tags: ['曹操高陵'],
        publishedAt: '2026-12-02',
        year: 2026,
        weiboUrl: 'https://weibo.com/7734200964/Ru4O0bOYo',
        stats: { likes: 42, comments: 5, reposts: 3 },
        imageCount: 9,
        readyImageCount: 9,
        images: Array.from({ length: 9 }, (_, i) => ({ p: `pic_${i + 1}`, w: 1200, h: 1600, r: 1 })),
    },
    {
        id: 'RsI3bgOH6',
        section: 'exhibition',
        title: '琮谱-良渚遗址发现九十周年特展',
        seriesBadge: '2026看展 · NO 23',
        dynasty: '史前/新石器',
        category: '玉器',
        museums: ['良渚博物院', '南京博物院'],
        exhibitedAt: '良渚博物院',
        excerpt: '良渚玉琮九十周年特展',
        paragraphs: ['展览分起合承转四个单元。'],
        tags: ['琮谱'],
        publishedAt: '2026-11-23',
        year: 2026,
        weiboUrl: 'https://weibo.com/7734200964/RsI3bgOH6',
        stats: { likes: 120, comments: 18, reposts: 20 },
        imageCount: 18,
        readyImageCount: 18,
        images: Array.from({ length: 18 }, (_, i) => ({ p: `ex_${i + 1}`, w: 1680, h: 1120, r: 1 })),
    },
    {
        id: 'Old001',
        section: 'heritage',
        title: '开封祐国寺塔（铁塔）',
        seriesBadge: '国保第一批',
        dynasty: '宋辽金西夏',
        dynastyExact: '北宋',
        category: '造像石刻',
        museums: [],
        isForbiddenAbroad: true,
        excerpt: '中国现存最早琉璃砖塔',
        paragraphs: ['始建于北宋皇祐元年。'],
        tags: ['国保'],
        publishedAt: '2022-05-01',
        year: 2022,
        weiboUrl: 'https://weibo.com/7734200964/Old001',
        stats: { likes: 15, comments: 2, reposts: 1 },
        imageCount: 6,
        readyImageCount: 0,
        images: Array.from({ length: 6 }, (_, i) => ({ p: `old_${i + 1}`, w: 1000, h: 1500 })),
    },
];

test('filterAndSortRelics filters by readiness, section, museum, forbidden flag, and query', () => {
    const readyOnly = model.filterAndSortRelics(sampleEntries, model.DEFAULT_FILTERS);
    assert.deepEqual(
        readyOnly.map((e) => e.id),
        ['Ru4O0bOYo', 'RsI3bgOH6']
    );

    const allArchive = model.filterAndSortRelics(sampleEntries, {
        ...model.DEFAULT_FILTERS,
        onlyReady: false,
    });
    assert.equal(allArchive.length, 3);

    const forbidden = model.filterAndSortRelics(sampleEntries, {
        ...model.DEFAULT_FILTERS,
        onlyReady: false,
        onlyForbidden: true,
    });
    assert.deepEqual(
        forbidden.map((e) => e.id),
        ['Old001']
    );

    const byPopular = model.filterAndSortRelics(sampleEntries, {
        ...model.DEFAULT_FILTERS,
        onlyReady: false,
        sort: 'popular',
    });
    assert.equal(byPopular[0].id, 'RsI3bgOH6');

    const byQuery = model.filterAndSortRelics(sampleEntries, {
        ...model.DEFAULT_FILTERS,
        onlyReady: false,
        query: '曹操 挌虎',
    });
    assert.deepEqual(
        byQuery.map((e) => e.id),
        ['Ru4O0bOYo']
    );
});

test('computeRelicFacets orders dynasties chronologically and museums by frequency', () => {
    const facets = model.computeRelicFacets(sampleEntries);
    assert.deepEqual(
        facets.dynasties.map((d) => d.value),
        ['史前/新石器', '秦汉', '宋辽金西夏']
    );
    assert.equal(facets.forbiddenCount, 1);
    assert.equal(facets.years[0].value, '2026');
});

test('parseCuratorParagraph turns valid 图N citations into clickable figure jumps', () => {
    const segs = model.parseCuratorParagraph('图1~图3为全景，图4为铭文细节，图99无效，#魏武王#', 9);
    const figures = segs.filter((s) => s.kind === 'figure');
    assert.deepEqual(
        figures.map((f) => [f.text, f.figureIndex]),
        [
            ['图1~图3', 0],
            ['图4', 3],
        ]
    );
    const tags = segs.filter((s) => s.kind === 'hashtag');
    assert.deepEqual(
        tags.map((t) => t.text),
        ['魏武王']
    );
});

test('getPrimaryMuseum prioritizes exhibitedAt for exhibitions and collectionMuseum for artifacts', () => {
    assert.equal(model.getPrimaryMuseum(sampleEntries[0]), '曹操高陵遗址博物馆');
    assert.equal(model.getPrimaryMuseum(sampleEntries[1]), '良渚博物院');
});

test('public/relics/catalog.json exists and conforms to schema', async () => {
    const raw = await readFile(new URL('../public/relics/catalog.json', import.meta.url), 'utf8');
    const catalog = JSON.parse(raw);
    assert.equal(catalog.schemaVersion, 1);
    assert(Array.isArray(catalog.entries));
    assert(catalog.entries.length > 500, 'Expected full curated Weibo catalog (>500 entries)');
    assert(catalog.summary.sections.artifact > 0);
    assert(catalog.summary.sections.exhibition > 0);
    assert(catalog.summary.sections.heritage > 0);
});
