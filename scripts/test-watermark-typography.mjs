import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';
import vm from 'node:vm';

const source=await readFile(new URL('../src/pages/watermark/font-selection.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const catalog=JSON.parse(await readFile(new URL('../src/pages/watermark/fonts/catalog.json',import.meta.url),'utf8'));

function loadSelection(fonts){
    const api={};
    vm.runInNewContext(code,{exports:api,require:()=>({DEFAULT_FONT_ID:'fzxijinljw',getAllWatermarkFonts:()=>fonts})});
    return api;
}

const publicApi=loadSelection(catalog);
const extendedApi=loadSelection([
    ...catalog,
    {id:'ext-zhao-kai',name:'赵孟頫楷书',category:'楷书',tags:'赵孟頫 楷书',private:true},
    {id:'ext-zhao-xing',name:'赵孟頫行书',category:'行书',tags:'赵孟頫 行书',private:true},
    {id:'ext-yan-xing',name:'颜真卿行书',category:'行书',tags:'颜真卿 行书',private:true},
    {id:'ext-yan-kai',name:'颜真卿楷书',category:'楷书',tags:'颜真卿 楷书',private:true},
    {id:'ext-wang-xing',name:'王羲之行书',category:'行书',tags:'王羲之 行书',private:true},
    {id:'ext-mi-xing',name:'米芾行书',category:'行书',tags:'米芾 行书',private:true},
    {id:'ext-sun-cao',name:'孙过庭草书',category:'草书',tags:'孙过庭 草书',private:true},
]);

test('when extended fonts are loaded, known artists dynamically match by metadata',()=>{
    const cases=[['元-赵孟頫《鹊华秋色图》','ext-zhao-kai'],['元-赵孟頫《秋声赋卷》','ext-zhao-xing'],
        ['唐-颜真卿《祭侄文稿》','ext-yan-xing'],['唐-颜真卿多宝塔碑','ext-yan-kai'],
        ['东晋-王羲之兰亭序','ext-wang-xing'],['北宋-米芾蜀素帖','ext-mi-xing'],['唐-孙过庭书谱','ext-sun-cao']];
    for(const [name,id] of cases){assert.equal(extendedApi.suggestWatermarkFont(name),id);}
    for(const name of ['明-何朝宗德化窑白釉观音.jpg','春秋-四虎蟠龙纹豆.jpg','西汉-玉熊.jpg','DSC01067.jpg']){
        assert.equal(extendedApi.suggestWatermarkFont(name),'fzxijinljw');
    }
});

test('in default public mode, known artists and artworks fall back to bundled open-source fonts',()=>{
    assert.equal(publicApi.suggestWatermarkFont('唐-颜真卿多宝塔碑'),'yidianyan');
    assert.equal(publicApi.suggestWatermarkFont('东晋-王羲之兰亭序'),'zqzmxs');
    for(const name of ['北宋-祁序《江山放牧图卷》-故宫博物院藏.jpg','唐-韩休墓北壁《山水图》.jpg']){
        const suggested=publicApi.suggestWatermarkFont(name);
        assert.equal(suggested,'lxgwwenkai');
        assert.ok(catalog.some(font=>font.id===suggested));
    }
    for(const name of ['明-何朝宗德化窑白釉观音.jpg','春秋-四虎蟠龙纹豆.jpg','西汉-玉熊.jpg','DSC01067.jpg']){
        assert.equal(publicApi.suggestWatermarkFont(name),'fzxijinljw');
    }
});

test('title and description share one font while manual choices win over automatic suggestions',()=>{
    const automatic=publicApi.resolveWatermarkTypography('明-何朝宗观音.jpg',{});
    assert.equal(automatic.fontId,'fzxijinljw');assert.equal(automatic.captionFontId,automatic.fontId);
    const manual=publicApi.resolveWatermarkTypography('北宋-祁序《江山放牧图卷》.jpg',{}, {fontId:'jhlst',captionFontId:'legacy'});
    assert.equal(manual.fontId,'jhlst');assert.equal(manual.captionFontId,'jhlst');
    const disabled=publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》.jpg',{fontId:'jhlst'},{},false);
    assert.equal(disabled.fontId,'jhlst');assert.equal(disabled.captionFontId,'jhlst');
});

test('compact names default to DEFAULT_FONT_ID while a manual name font still wins',()=>{
    assert.equal(publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{compactMode:true}).fontId,'fzxijinljw');
    assert.equal(publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{}, {compactMode:true,authorFontId:'calligraphy'}).fontId,'fzxijinljw');
    assert.equal(publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{compactMode:true}, {fontId:'custom'}).fontId,'custom');
});

test('batch typography stays shared across filenames and the shared choice wins over legacy per-image entries',()=>{
    const first=publicApi.resolveWatermarkTypography('元-赵孟頫《秋声赋卷》',{});
    const second=publicApi.resolveWatermarkTypography('唐-颜真卿《祭侄文稿》',{});
    assert.equal(first.fontId,'fzxijinljw');
    assert.equal(second.fontId,first.fontId);
    const shared=publicApi.resolveWatermarkTypography('x',{fontId:'fzxijinljw',authorFontId:'author-font'},{fontId:'other',authorFontId:'legacy-author'});
    assert.equal(shared.fontId,'fzxijinljw');
    assert.equal(shared.captionFontId,'fzxijinljw');
    assert.equal(shared.authorFontId,'author-font');
});
