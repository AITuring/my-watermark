import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';

const source=await readFile(new URL('../src/pages/watermark/font-selection.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const catalog=JSON.parse(await readFile(new URL('../src/pages/watermark/fonts/catalog.json',import.meta.url),'utf8'));

function loadSelection(availableIds){
    const set=new Set(availableIds);
    const api={};
    vm.runInNewContext(code,{exports:api,require:()=>({DEFAULT_FONT_ID:'kesong',hasWatermarkFont:id=>set.has(id)})});
    return api;
}

const publicApi=loadSelection(catalog.map(font=>font.id));
const unlockedApi=loadSelection([
    ...catalog.map(font=>font.id),
    'fzxijinljw','fzzhaomfksjf','fzzhaomfxsjf','fzyanzqxsj','fzyanzqksjf','fzwangxzxsjf','fzmifxsjw','fzsungtcsfu',
]);

test('when private fonts are unlocked, known artists select their matching calligrapher fonts',()=>{
    const cases=[['元-赵孟頫《鹊华秋色图》','fzzhaomfksjf'],['元-赵孟頫《秋声赋卷》','fzzhaomfxsjf'],
        ['唐-颜真卿《祭侄文稿》','fzyanzqxsj'],['唐-颜真卿多宝塔碑','fzyanzqksjf'],
        ['东晋-王羲之兰亭序','fzwangxzxsjf'],['北宋-米芾蜀素帖','fzmifxsjw'],['唐-孙过庭书谱','fzsungtcsfu']];
    for(const [name,id] of cases){assert.equal(unlockedApi.suggestWatermarkFont(name),id);}
    for(const name of ['明-何朝宗德化窑白釉观音.jpg','春秋-四虎蟠龙纹豆.jpg','西汉-玉熊.jpg','DSC01067.jpg']){
        assert.equal(unlockedApi.suggestWatermarkFont(name),'fzxijinljw');
    }
});

test('when private fonts are locked, public mode falls back to bundled open-source calligraphy and Song',()=>{
    assert.equal(publicApi.suggestWatermarkFont('唐-颜真卿多宝塔碑'),'yidianyan');
    assert.equal(publicApi.suggestWatermarkFont('东晋-王羲之兰亭序'),'zqzmxs');
    for(const name of ['北宋-祁序《江山放牧图卷》-故宫博物院藏.jpg','唐-韩休墓北壁《山水图》.jpg']){
        const suggested=publicApi.suggestWatermarkFont(name);
        assert.equal(suggested,'lxgwwenkai');
        assert.ok(catalog.some(font=>font.id===suggested));
    }
    for(const name of ['明-何朝宗德化窑白釉观音.jpg','春秋-四虎蟠龙纹豆.jpg','西汉-玉熊.jpg','DSC01067.jpg']){
        assert.equal(publicApi.suggestWatermarkFont(name),'kesong');
    }
});

test('title and description share one font while manual choices win over automatic suggestions',()=>{
    const automatic=publicApi.resolveWatermarkTypography('明-何朝宗观音.jpg',{});
    assert.equal(automatic.fontId,'kesong');assert.equal(automatic.captionFontId,automatic.fontId);
    const manual=publicApi.resolveWatermarkTypography('北宋-祁序《江山放牧图卷》.jpg',{}, {fontId:'jhlst',captionFontId:'legacy'});
    assert.equal(manual.fontId,'jhlst');assert.equal(manual.captionFontId,'jhlst');
    const disabled=publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》.jpg',{fontId:'jhlst'},{},false);
    assert.equal(disabled.fontId,'jhlst');assert.equal(disabled.captionFontId,'jhlst');
});

test('compact names default to DEFAULT_FONT_ID while a manual name font still wins',()=>{
    assert.equal(publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{compactMode:true}).fontId,'kesong');
    assert.equal(publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{}, {compactMode:true,authorFontId:'calligraphy'}).fontId,'kesong');
    assert.equal(publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{compactMode:true}, {fontId:'custom'}).fontId,'custom');
});

test('batch typography stays shared across filenames and the shared choice wins over legacy per-image entries',()=>{
    const first=publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{});
    const second=publicApi.resolveWatermarkTypography('唐-颜真卿《祭侄文稿》',{});
    assert.equal(first.fontId,'kesong');
    assert.equal(second.fontId,first.fontId);
    const shared=publicApi.resolveWatermarkTypography('x',{fontId:'kesong',authorFontId:'author-font'},{fontId:'other',authorFontId:'legacy-author'});
    assert.equal(shared.fontId,'kesong');
    assert.equal(shared.captionFontId,'kesong');
    assert.equal(shared.authorFontId,'author-font');
});
