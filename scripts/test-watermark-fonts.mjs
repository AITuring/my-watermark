import {createTypeScriptLoader} from './helpers/load-typescript.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const catalog=JSON.parse(await readFile(new URL('../src/pages/watermark/fonts/catalog.json',import.meta.url),'utf8'));
const coverage=JSON.parse(await readFile(new URL('../src/pages/watermark/fonts/aoyagi-coverage.json',import.meta.url),'utf8'));
const extendedMetadata=JSON.parse(await readFile(new URL('../src/pages/watermark/fonts/extended-metadata.json',import.meta.url),'utf8'));
const code=ts.transpileModule(await readFile(new URL('../src/pages/watermark/fonts/registry.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const privateFontsCode=ts.transpileModule(await readFile(new URL('../src/pages/watermark/fonts/private-fonts.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;

function environment({privateBase='https://fonts.example.test',privateCatalog=[]}={}) {
    const faces=new Set(), calls=[], resourceCalls=[], storage=new Map();
    const state={css:'@font-face {src:url(./part.woff2) format("woff2");unicode-range:U+4E00-9FFF;}',loads:0,catalogStatus:200,failedUrls:new Set()};
    class FontFace {constructor(family,source,descriptors){Object.assign(this,{family,source,descriptors});} async load(){return this;}}
    const mockFetch=async(url,init)=>{
        calls.push({url,auth:init?.headers?.Authorization});
        if(state.failedUrls.has(url))return {ok:false,status:503};
        if(url===`${privateBase}/catalog.json`){
            if(state.catalogStatus!==200)return {ok:false,status:state.catalogStatus};
            return {ok:true,status:200,async json(){return privateCatalog;}};
        }
        return {ok:true,status:200,async text(){return state.css;}};
    };
    const privateExports={};
    const patchedPrivate=privateFontsCode.replace('import.meta.env.VITE_PRIVATE_FONT_API_BASE',JSON.stringify(privateBase));
    vm.runInNewContext(patchedPrivate,{
        exports:privateExports,URL,AbortController,Error,Map,Set,Promise,Response,Blob,setTimeout,clearTimeout,
        window:{localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}},
        fetch:mockFetch,
    });
    const exports={};
    vm.runInNewContext(code,{
        exports,
        require(path){
            if(path.includes('resources'))return {async loadFontResource(urls,options){resourceCalls.push({urls,options});return new ArrayBuffer(8);}};
            if(path.includes('private-fonts'))return privateExports;
            if(path.includes('extended-metadata'))return extendedMetadata;
            if(path.includes('aoyagi'))return coverage;
            return catalog;
        },
        FontFace,URL,AbortController,Error,Map,Set,Promise,setTimeout,clearTimeout,
        window:{setTimeout,clearTimeout,location:{href:'http://localhost/watermark'}},
        document:{fonts:{add:face=>faces.add(face),delete:face=>faces.delete(face),[Symbol.iterator]:()=>faces[Symbol.iterator](),async load(){state.loads++;return [...faces];}}},
        fetch:mockFetch,
    });
    return {api:exports,privateApi:privateExports,calls,faces,state,resourceCalls,storage};
}

test('public catalog contains only open-source fonts and covers all five calligraphy scripts',()=>{
    const {api}=environment();
    assert.equal(new Set(api.WATERMARK_FONTS.map(font=>font.id)).size,api.WATERMARK_FONTS.length);
    for(const category of ['篆书','隶书','楷书','行书','草书']) assert.ok(api.WATERMARK_FONTS.some(font=>font.category===category&&(font.cssUrl||font.fontUrl)),category);
    assert.ok(catalog.every(font=>Boolean(font.source)&&font.metadataUrl?.startsWith('/fonts/watermark/')));
    assert.ok(catalog.every(font=>(font.cssUrl.startsWith('https://') || font.cssUrl===font.metadataUrl)&&!font.cssUrl.includes('@latest')));
    for(const master of api.MASTER_FONTS)assert.ok(api.WATERMARK_FONTS.some(font=>font.id===master.id),master.name);
});

test('system font works without network and concurrent requests share font metadata',async()=>{
    const {api,calls,faces,resourceCalls}=environment();
    await api.ensureWatermarkFont('system-song'); assert.equal(calls.length,0);
    await Promise.all([api.ensureWatermarkFont('yidianyan','秋声'),api.ensureWatermarkFont('yidianyan','赵孟頫')]);
    assert.equal(calls.length,1);assert.equal(faces.size,1);
    const face=[...faces][0];
    assert.ok(face.source instanceof ArrayBuffer);
    assert.equal(resourceCalls.length,1);
    assert.ok(calls[0].url.startsWith('/fonts/watermark/'));
    assert.equal(calls[0].auth,undefined);
    assert.ok(resourceCalls[0].urls[0].includes('part.woff2'));
    assert.equal(api.missingFontCharacters('yidianyan','秋声'), '');
});

test('default Song discovers Fangzheng Xi Jinling on R2 and loads its glyphs without a passphrase',async()=>{
    const font={id:'fzxijinljw',name:'方正细金陵简体',category:'宋体',cssUrl:'/fonts/watermark/founder/fzxijinljw-7d6f54fc26b0.css',source:'',tags:'宋体'};
    const {api,calls,resourceCalls}=environment({privateCatalog:[font]});
    assert.equal(api.DEFAULT_FONT_ID,'fzxijinljw');
    assert.equal(api.fontName(),'方正细金陵简体');
    const family=await api.ensureWatermarkFont(undefined,'江山放牧图卷');
    assert.ok(family.includes('WM_fzxijinljw'));
    assert.equal(calls[0].url,'https://fonts.example.test/catalog.json');
    assert.equal(calls[1].url,`https://fonts.example.test${font.cssUrl}`);
    assert.ok(calls.every(call=>call.auth===undefined));
    assert.ok(resourceCalls.length>0);
    assert.equal(api.missingFontCharacters(api.DEFAULT_FONT_ID,'江山放牧图卷'),'');
});

test('extended catalog loads for a new visitor without a passphrase and font bytes stay on demand',async()=>{
    const privateCatalog=[{
        id:'custom-song',name:'自定义宋体',category:'宋体',
        cssUrl:'/fonts/watermark/custom/custom-song-7d6f54fc26b0.css',
        metadataUrl:'/fonts/watermark/custom/custom-song-7d6f54fc26b0.css',
        source:'',tags:'扩展字体 宋体',
    }];
    const {api,calls,resourceCalls,storage}=environment({privateCatalog});
    assert.equal(storage.size,0);
    assert.equal(api.isPrivateFontsLoaded(),false);
    const [loaded,concurrent]=await Promise.all([api.restorePrivateFonts(),api.restorePrivateFonts()]);
    assert.equal(loaded.length,1);
    assert.equal(loaded,concurrent);
    assert.equal(api.isPrivateFontsLoaded(),true);
    assert.equal(api.hasWatermarkFont('custom-song'),true);
    assert.equal(loaded[0].previewUrl,'https://fonts.example.test/previews/preview-custom-song.png');
    assert.equal(calls.length,1);
    assert.equal(resourceCalls.length,0);
    await api.restorePrivateFonts();
    assert.equal(calls.length,1);
    assert.equal(storage.size,0);

    await api.ensureWatermarkFont('custom-song','江山');
    assert.equal(calls.at(-1).url,'https://fonts.example.test/fonts/watermark/custom/custom-song-7d6f54fc26b0.css');
    assert.ok(calls.every(call=>call.auth===undefined));
    assert.equal(resourceCalls.at(-1).urls[0],'https://fonts.example.test/fonts/watermark/custom/part.woff2');
    assert.equal(resourceCalls.at(-1).options,undefined);
});

test('extended catalog removes the legacy saved passphrase and preserves built-in fonts on ID collisions',async()=>{
    const {api,calls,storage}=environment({privateCatalog:[
        {...catalog[0],name:'Duplicate'},
        {id:'custom-song',name:'扩展宋体',category:'宋体',cssUrl:'/founder/song.css',source:'',tags:'宋体'},
    ]});
    storage.set('wm:private-font-passphrase','old-passphrase');
    const fonts=await api.restorePrivateFonts();
    assert.equal(fonts.length,1);
    assert.equal(api.getAllWatermarkFonts().filter(font=>font.id===catalog[0].id).length,1);
    assert.equal(api.getAllWatermarkFonts().find(font=>font.id===catalog[0].id).name,catalog[0].name);
    assert.equal(storage.has('wm:private-font-passphrase'),false);
    assert.equal(calls[0].auth,undefined);
});

test('saved extended font selections discover the catalog automatically',async()=>{
    const {api,calls,resourceCalls}=environment({privateCatalog:[
        {id:'custom-song',name:'扩展宋体',category:'宋体',cssUrl:'/founder/song.css',source:'',tags:'宋体'},
    ]});
    await api.ensureWatermarkFont('custom-song','江山');
    assert.equal(calls[0].url,'https://fonts.example.test/catalog.json');
    assert.equal(calls[1].url,'https://fonts.example.test/founder/song.css');
    assert.equal(resourceCalls.length,1);
    assert.ok(calls.every(call=>call.auth===undefined));
});

test('visible R2 choices prepare same-origin metadata without downloading glyphs; selection shares that work',async()=>{
    const base='https://fonts-private.aituring.xyz';
    const font={id:'fzxijinljw',name:'方正细金陵简体',category:'宋体',cssUrl:'/fonts/watermark/founder/fzxijinljw-7d6f54fc26b0.css',source:'',tags:'宋体'};
    const {api,state,calls,resourceCalls}=environment({privateBase:base,privateCatalog:[font]});
    state.css='@font-face {src:url("https://fonts-private.aituring.xyz/founder/glyphs.woff2");unicode-range:U+4E00-9FFF;}';
    await Promise.all([api.prepareWatermarkFontMetadata(font.id),api.prepareWatermarkFontMetadata(font.id)]);
    assert.equal(calls.length,2);
    assert.equal(calls[1].url,extendedMetadata[`${base}${font.cssUrl}`]);
    assert.equal(resourceCalls.length,0);
    await api.ensureWatermarkFont(font.id,'江山');
    assert.equal(calls.length,2);
    assert.equal(resourceCalls.length,1);
    assert.equal(resourceCalls[0].urls[0],`${base}/founder/glyphs.woff2`);
});

test('preparing a visible unpartitioned font does not load the full font file',async()=>{
    const {api,faces,resourceCalls,calls}=environment();
    assert.equal((await api.prepareWatermarkFontMetadata('aoyagi-lishu')).length,0);
    assert.equal(faces.size,0);assert.equal(resourceCalls.length,0);assert.equal(calls.length,0);
    await api.ensureWatermarkFont('aoyagi-lishu','秋');
    assert.equal(faces.size,1);
});

test('R2 metadata remains a fallback if the local descriptor mirror is unavailable',async()=>{
    const base='https://fonts-private.aituring.xyz';
    const font={id:'fzxijinljw',name:'方正细金陵简体',category:'宋体',cssUrl:'/fonts/watermark/founder/fzxijinljw-7d6f54fc26b0.css',source:'',tags:'宋体'};
    const {api,state,calls}=environment({privateBase:base,privateCatalog:[font]});
    state.failedUrls.add(extendedMetadata[`${base}${font.cssUrl}`]);
    await api.ensureWatermarkFont(font.id,'江山');
    assert.equal(calls[1].url,extendedMetadata[`${base}${font.cssUrl}`]);
    assert.equal(calls[2].url,`${base}${font.cssUrl}`);
});

test('a failed extended catalog can be retried while bundled fonts remain usable',async()=>{
    const {api,state,calls}=environment({privateCatalog:[
        {id:'custom-song',name:'扩展宋体',category:'宋体',cssUrl:'/founder/song.css',source:'',tags:'宋体'},
    ]});
    state.catalogStatus=503;
    assert.equal((await api.restorePrivateFonts()).length,0);
    assert.equal(api.isPrivateFontsLoaded(),false);
    await assert.rejects(api.ensureWatermarkFont('custom-song','江山'),/扩展字库服务返回 503/);
    await api.ensureWatermarkFont('kesong','江山');
    state.catalogStatus=200;
    assert.equal((await api.restorePrivateFonts()).length,1);
    assert.equal(calls.filter(call=>call.url.endsWith('/catalog.json')).length,3);
});

test('default Song falls back to local extended metadata when catalog.json fails',async()=>{
    const base='https://fonts-private.aituring.xyz';
    const {api,state,calls,resourceCalls}=environment({privateBase:base,privateCatalog:[]});
    state.catalogStatus=503;
    state.css='@font-face {src:url("https://fonts-private.aituring.xyz/founder/glyphs.woff2");unicode-range:U+4E00-9FFF;}';
    const family=await api.ensureWatermarkFont(api.DEFAULT_FONT_ID,'江山');
    assert.ok(family.includes('WM_fzxijinljw'));
    assert.equal(calls[0].url,`${base}/catalog.json`);
    assert.equal(calls[1].url,extendedMetadata[`${base}/fonts/watermark/founder/fzxijinljw-7d6f54fc26b0.css`]);
    assert.equal(resourceCalls.length,1);
});

test('an unconfigured extended service does not request a catalog',async()=>{
    const {api,calls}=environment({privateBase:''});
    assert.equal((await api.restorePrivateFonts()).length,0);
    assert.equal(calls.length,0);
});

test('unicode coverage checks ranges, wildcard ranges and missing characters',async()=>{
    const {api,state}=environment();
    assert.equal(api.unicodeRangeIncludes('U+4E??','一'),true);
    assert.equal(api.unicodeRangeIncludes('U+4E00-4E10','秋'),false);
    state.css='@font-face {src:url(./a.woff2);unicode-range:U+79CB;}';
    await api.ensureWatermarkFont('ysbzt','秋声');
    assert.equal(api.missingFontCharacters('ysbzt','秋声声'),'声');
    assert.equal(api.missingFontCharacters('ysbzt','𠮷'),'𠮷');
});

test('failed font metadata can be retried, rather than caching a failed selection',async()=>{
    const {api,state,calls}=environment();state.css='invalid CSS';
    await assert.rejects(api.ensureWatermarkFont('jxzk','秋'),/在线字体加载失败/);
    assert.equal(calls.length,3);
    state.css='@font-face {src:url(./fixed.woff2);unicode-range:U+0-10FFFF;}';
    await api.ensureWatermarkFont('jxzk','秋');assert.equal(calls.length,4);
});

test('local font import rejects invalid files and registers valid session fonts',async()=>{
    const {api,calls}=environment();
    await assert.rejects(api.importWatermarkFont({name:'font.png',size:1}),/请选择/);
    await assert.rejects(api.importWatermarkFont({name:'font.ttf',size:51*1024*1024}),/50 MB/);
    const font=await api.importWatermarkFont({name:'褚遂良授权字体.ttf',size:10,async arrayBuffer(){return new ArrayBuffer(10);}});
    assert.equal(api.fontName(font.id),'褚遂良授权字体');
    await api.ensureWatermarkFont(font.id,'秋声赋');assert.equal(calls.length,0);
    assert.equal(api.getImportedFonts().length,1);
});

const rendererCode=ts.transpileModule(await readFile(new URL('../src/utils/text-watermark.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const presetCode=ts.transpileModule(await readFile(new URL('../src/pages/watermark/layout-presets.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const geometryLayoutCode=ts.transpileModule(await readFile(new URL('../src/utils/text-watermark-layout.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const presets={},layoutGeometry={};vm.runInNewContext(presetCode,{exports:presets});vm.runInNewContext(geometryLayoutCode,{exports:layoutGeometry});
function renderer() {
    const exports={},canvases=[],requested=[];
    const document={fonts:{load:async()=>[]},createElement(){
        const calls=[],fills=[];
        const context={font:'',fillStyle:'',textAlign:'',scale(){},translate(){},rotate(){},save(){},restore(){},fillRect(){fills.push(this.fillStyle);},drawImage(){},
            measureText(text){return {width:Array.from(text).length*40};},
            strokeText(){throw new Error('Text outlines must remain disabled');},
            fillText(text){calls.push({text,font:this.font,color:this.fillStyle});},
        };
        const canvas={width:0,height:0,calls,fills,getContext:()=>context,toDataURL:()=>`data:image/png;${canvas.width}x${canvas.height}`};
        canvases.push(canvas);return canvas;
    }};
    class Image {naturalWidth=50;naturalHeight=100;set src(value){this.onload();}}
    vm.runInNewContext(rendererCode,{exports,document,Image,Error,Promise,require(path){return path.includes('registry')?{async ensureWatermarkFont(id,text){requested.push({id,text});return `"${id || 'song'}"`;}}:path.includes('layout-presets')?presets:path.includes('text-watermark-layout')?layoutGeometry:{getImageOpaqueBounds:()=>({x:5,y:10,width:40,height:80})};}});
    return {render:exports.createTextWatermark,canvases,requested};
}
const baseConfig={enabled:true,textOnly:true,icon:'logo.png',textLine1:'秋声赋',textLine2:'元',fontSize:30,color:'#cc2828',layout:'horizontal',gap:20};

test('title and caption use one loaded font, the same size and selected solid color',async()=>{
    const r=renderer();await r.render({...baseConfig,fontId:'title',captionFontId:'caption'});
    const calls=r.canvases[0].calls;
    assert.equal(calls.length,4);assert.ok(calls.every(call=>call.font.includes('"title"')));assert.equal(new Set(calls.map(call=>call.font)).size,1);
    assert.ok(calls.every(call=>call.color==='#cc2828'));
    assert.equal(r.requested[0].text,'秋声赋·元');assert.equal(r.requested.length,1);
});

test('icon color is independent from text color',async()=>{
    const r=renderer();
    await r.render({...baseConfig,textOnly:false,icon:'logo.png',color:'#ffffff',iconColor:'#00ff00'});
    assert.ok(r.canvases.some(canvas=>canvas.fills.includes('#00ff00')));
    assert.ok(r.canvases[0].calls.length>0&&r.canvases[0].calls.every(call=>call.color==='#ffffff'));
});

test('inline edit regions match rendered title and caption in both directions',async()=>{
    for (const layout of ['horizontal','vertical']) {
        const r=renderer();let regions;
        await r.render({...baseConfig,layout},value=>{regions=value;});
        assert.equal(regions.length,2);
        assert.equal(regions[0].field,'textLine1');assert.equal(regions[1].field,'textLine2');
        assert.ok(regions.every(region=>region.width>0&&region.height>0&&region.fontSize>0));
        assert.ok(regions[0].y+regions[0].height<regions[1].y);
        if(layout==='vertical') assert.ok(Math.abs((regions[0].x+regions[0].width/2)-(regions[1].x+regions[1].width/2))<0.01);
        for(const region of regions) {
            assert.ok(region.x>=0&&region.y>=0);
            assert.ok(region.x+region.width<=r.canvases[0].width);
            assert.ok(region.y+region.height<=r.canvases[0].height);
        }
    }
});

test('inline edit regions preserve caption identity with no title and follow icon offsets and output scaling',async()=>{
    for (const layout of ['horizontal','vertical']) {
        const r=renderer();let regions;
        await r.render({...baseConfig,textOnly:false,layout,textLine1:'',textLine2:'秋'.repeat(150)},value=>{regions=value;});
        assert.equal(regions.length,1);assert.equal(regions[0].field,'textLine2');
        assert.ok(regions[0].x>0&&regions[0].y>0);
        assert.ok(regions[0].x+regions[0].width<=r.canvases[0].width);
        assert.ok(regions[0].y+regions[0].height<=r.canvases[0].height);
        assert.ok(Math.max(r.canvases[0].width,r.canvases[0].height)<=8192);
    }
});

test('spacing changes the watermark footprint; vertical text handles astral characters once',async()=>{
    const a=renderer(),b=renderer();await a.render(baseConfig);await b.render({...baseConfig,letterSpacing:0.3});
    assert.ok(b.canvases[0].width>a.canvases[0].width);
    const vertical=renderer();await vertical.render({...baseConfig,textLine1:'𠮷秋',textLine2:'',layout:'vertical'});
    assert.equal(vertical.canvases[0].calls.length,2);assert.equal(vertical.canvases[0].calls[0].text,'𠮷');
});

test('mixed mode can render an icon without text and its size control changes the footprint',async()=>{
    const a=renderer(),b=renderer();
    const config={...baseConfig,textOnly:false,textLine1:'',textLine2:''};
    assert.ok((await a.render(config)).startsWith('data:image/png'));
    await b.render({...config,iconScale:2});assert.ok(b.canvases[0].height>a.canvases[0].height);
    const empty=renderer();assert.equal(await empty.render({...config,textOnly:true}),'');
});

const helpersCode=ts.transpileModule(await readFile(new URL('../src/pages/watermark/helpers.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const helpers={};vm.runInNewContext(helpersCode,{exports:helpers});
test('editing scope applies explicit style patches while preserving each filename caption',()=>{
    const previous={a:{textLine1:'秋声赋卷',color:'#ffffff'},b:{textLine1:'青花瓷瓶',color:'#171717'}};
    const all=helpers.applyWatermarkConfigPatch(previous,['a','b'],{color:'#ffffff',fontId:'ma-shan-zheng'});
    assert.equal(all.b.color,'#ffffff');assert.equal(all.b.textLine1,'青花瓷瓶');assert.equal(all.a.fontId,'ma-shan-zheng');
    assert.equal(previous.b.color,'#171717');
    const one=helpers.applyWatermarkConfigPatch(previous,['a'],{textLine1:'手动标题'});
    assert.equal(one.a.textLine1,'手动标题');assert.equal(one.b,previous.b);
});

const geometryCode=ts.transpileModule(await readFile(new URL('../src/utils/watermark-editor.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const geometry={};
vm.runInNewContext(geometryCode,{exports:geometry,document:{createElement(){const canvas={width:0,height:0,getContext(){return {drawImage(){},getImageData(){return {width:canvas.width,height:canvas.height,data:new Uint8ClampedArray(canvas.width*canvas.height*4).fill(255)};}};}};return canvas;}}});
test('font and direction changes keep even enlarged watermarks inside the photo',()=>{
    const logo={width:100,height:1800};
    const position={id:'a',x:0.9,y:0.9,scaleX:3,scaleY:3,rotation:0};
    const fit=geometry.fitWatermarkPosition(800,500,logo,position);
    const metrics=geometry.getAdaptiveWatermarkRenderMetrics(800,500,logo,fit.scaleX);
    assert.ok(fit.scaleX<position.scaleX);
    assert.ok(fit.x>=0&&fit.y>=0);
    assert.ok(fit.x*800+metrics.width<=800.00001);
    assert.ok(fit.y*500+metrics.height<=500.00001);
    const normal={...position,x:0.2,y:0.25,scaleX:1,scaleY:1};
    const kept=geometry.fitWatermarkPosition(800,500,{width:100,height:60},normal);
    assert.equal(kept.x,normal.x);assert.equal(kept.y,normal.y);assert.equal(kept.scaleX,normal.scaleX);
});

const names=createTypeScriptLoader()('src/pages/watermark/export-names.ts');
test('exports preserve dotted filenames and ZIP entries never overwrite duplicates',()=>{
    assert.equal(names.watermarkOutputName('作品.v2.detail.jpg','image/jpeg'),'作品.v2.detail-mark.jpg');
    assert.equal(names.watermarkOutputName('作品.webp','image/webp'),'作品-mark.webp');
    const used=new Set();
    assert.equal(names.uniqueArchiveName('作品-mark.jpg',used),'作品-mark.jpg');
    assert.equal(names.uniqueArchiveName('作品-mark.jpg',used),'作品-mark (2).jpg');
    assert.equal(names.uniqueArchiveName('作品-mark.jpg',used),'作品-mark (3).jpg');
});

const resourcesCode=ts.transpileModule(await readFile(new URL('../src/pages/watermark/fonts/resources.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
test('font subset downloads are deduplicated and concurrency remains bounded',async()=>{
    const exports={};let calls=0,active=0,max=0;
    vm.runInNewContext(resourcesCode,{exports,Promise,Map,Set,AbortController,Error,setTimeout,clearTimeout,
        async fetch(){calls++;active++;max=Math.max(active,max);await new Promise(resolve=>setTimeout(resolve,5));active--;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(8)};}});
    await Promise.all(Array.from({length:12},(_,index)=>exports.loadFontResource([`/font-${index%6}.woff2`])));
    assert.equal(calls,6);assert.ok(max<=4);
});
test('persistent cached font bytes avoid a new network request',async()=>{
    const exports={};let calls=0;
    vm.runInNewContext(resourcesCode,{exports,Promise,Map,Set,AbortController,Error,setTimeout,clearTimeout,
        caches:{async open(){return {async match(){return {arrayBuffer:async()=>new ArrayBuffer(8)};}};}},
        async fetch(){calls++;throw Error('network must not be used');}});
    await exports.loadFontResource(['https://fonts.example/cached.woff2']);assert.equal(calls,0);
});

test('a slow font CDN is hedged with a mirror instead of waiting for its timeout',async()=>{
    const exports={};const calls=[];
    vm.runInNewContext(resourcesCode,{exports,Promise,Map,Set,AbortController,Error,clearTimeout,
        setTimeout:(callback,delay)=>setTimeout(callback,delay<1000?5:100),
        async fetch(url,{signal}){
            calls.push(url);
            if(url.includes('slow'))return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('cancelled'))));
            return {ok:true,arrayBuffer:async()=>new ArrayBuffer(8)};
        }});
    await exports.loadFontResource(['https://slow.example/a.woff2','https://fast.example/a.woff2']);
    assert.equal(calls.length,2);
});

test('bundled public font gallery metadata and preview subsets are present locally',async()=>{
    for(const font of catalog){
        assert.ok(font.metadataUrl?.startsWith('/fonts/watermark/'),font.id);
        const css=await readFile(new URL(`../public${font.metadataUrl}`,import.meta.url),'utf8');
        assert.ok(css.includes('@font-face'),font.id);
        const files=[...css.matchAll(/url\("(\/fonts\/watermark\/[^\"]+)"\)/g)].map(match=>match[1]);
        assert.ok(files.length>0,font.id);
        for(const file of files){const data=await readFile(new URL(`../public${file}`,import.meta.url));assert.ok(data.length>100);}
    }
});

test('every built-in public font has an immediate real-glyph gallery image',async()=>{
    const ids=['system-song',...catalog.map(font=>font.id),'aoyagi-lishu'];
    const signatures=new Set();
    const {createHash}=await import('node:crypto');
    for(const id of ids){
        const image=await readFile(new URL(`../public/fonts/watermark/preview-${id}.png`,import.meta.url));
        assert.equal(image.readUInt32BE(16),360,id);assert.equal(image.readUInt32BE(20),110,id);
        signatures.add(createHash('sha256').update(image).digest('hex'));
    }
    assert.ok(signatures.size>=20,'gallery must not show the same fallback font for all entries');
});

const adaptiveCode=ts.transpileModule(await readFile(new URL('../src/pages/watermark/adaptive-color.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
test('adaptive colors use restrained warm/cool ink and remain deterministic',()=>{
 const exports={};vm.runInNewContext(adaptiveCode,{exports});const choose=exports.chooseWatermarkColor;
 const pixels=(rgb)=>Array.from({length:100},()=>[...rgb,255]).flat();
 const warm=choose(pixels([190,163,120])),dark=choose(pixels([22,25,28])),cool=choose(pixels([180,200,212]));
 assert.ok(['#352f28','#4b3b2c'].includes(warm));assert.ok(['#e1e8e7','#f3f5f1'].includes(dark));assert.ok(['#30383b','#3d4548'].includes(cool));assert.equal(choose(pixels([190,163,120])),warm);
});

test('adaptive color matrix covers flat, saturated, patterned and mixed backgrounds',async()=>{
 const {colorCases,casePixels}=await import('./fixtures/watermark-color-cases.js');
 const exports={};vm.runInNewContext(adaptiveCode,{exports});
 for(const item of colorCases){
  const result=exports.analyzeWatermarkColor(casePixels(item));
  assert.match(result.color,/^#[a-f0-9]{6}$/i,item.name);
  assert.ok(Number.isFinite(result.meanContrast),item.name);
  if(!['明暗渐变','彩色花纹','透明区域','天空云层','冷暖拼接','纸上墨纹'].includes(item.name))assert.ok(result.coverage>=.8,`${item.name}: ${result.coverage}`);
 }
 const checker=exports.analyzeWatermarkColor(casePixels(colorCases.find(item=>item.name==='黑白棋盘')));
 assert.ok(checker.coverage>=.95,'middle tone should cover both light and dark squares');
});

test('compact name and author render in independently selected fonts at equal size',async()=>{
    for(const layout of ['horizontal','vertical']){
        const r=renderer();
        await r.render({...baseConfig,layout,compactMode:true,compactAuthor:'笑谈',fontId:'name-font',authorFontId:'author-font'});
        const calls=r.canvases[0].calls;
        assert.ok(calls.filter(call=>'秋声赋元'.includes(call.text)).every(call=>call.font.includes('"name-font"')));
        const signature=calls.filter(call=>'笑谈'.includes(call.text));
        assert.equal(signature.length,2);
        assert.ok(signature.every(call=>call.font.includes('"author-font"')));
        assert.equal(new Set(calls.map(call=>call.font.split('px')[0])).size,1);
        assert.ok(r.requested.some(request=>request.id==='author-font'&&request.text==='笑谈'));
    }
});
