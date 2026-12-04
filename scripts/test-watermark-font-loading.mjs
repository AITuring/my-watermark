import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const root=new URL('../',import.meta.url);
const catalog=JSON.parse(await readFile(new URL('src/pages/watermark/fonts/catalog.json',root),'utf8'));
const readCss=url=>readFile(new URL(`public${url}`,root),'utf8');

function faces(css){
    return [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].map(([,body])=>{
        const codes=new Set();
        for(const part of (body.match(/unicode-range\s*:\s*([^;]+)/i)?.[1]||'').split(',')){
            const [first,last=first]=part.trim().replace(/^U\+/i,'').split('-');
            for(let code=parseInt(first.replaceAll('?','0'),16);code<=parseInt(last.replaceAll('?','F'),16);code++)codes.add(code);
        }
        return {codes,url:body.match(/url\("([^"]+)"/)[1]};
    });
}

test('bundled local open-source Song font partitions every codepoint with valid woff2 subsets',async()=>{
    const kesong=catalog.find(font=>font.id==='kesong');
    assert.ok(kesong,'kesong must remain bundled in public catalog');
    const optimized=faces(await readCss(kesong.metadataUrl));
    assert.ok(optimized.length>=50);
    const seen=new Set();
    for(const face of optimized){
        assert.ok(face.codes.size>0,`kesong: empty face ${face.url}`);
        for(const code of face.codes){assert.ok(!seen.has(code),`kesong: duplicate U+${code.toString(16)}`);seen.add(code);}
        const bytes=await readFile(new URL(`public${face.url}`,root));
        assert.equal(bytes.subarray(0,4).toString(),'wOF2',face.url);
    }
    assert.ok(seen.size>=5000,`kesong: unexpectedly few codepoints (${seen.size})`);
});

test('a real museum caption downloads only the needed subsets of bundled Song font',async()=>{
    const text='《江山放牧图卷》·北宋·祁序·故宫博物院藏 / 笑谈间气吐霓虹摄';
    const kesong=catalog.find(font=>font.id==='kesong');
    const allFaces=faces(await readCss(kesong.metadataUrl));
    const selected=allFaces.filter(face=>[...text].some(char=>face.codes.has(char.codePointAt(0))));
    assert.ok(selected.length>0 && selected.length<allFaces.length/2);
    let bytes=0;
    for(const face of selected)bytes+=(await stat(new URL(`public${face.url}`,root))).size;
    assert.ok(bytes<2*1024*1024,`selected subsets unexpectedly large: ${bytes}`);
});

test('settled downloads release memory and subsequent requests use persistent cache (including custom private cache)',async()=>{
    const code=ts.transpileModule(await readFile(new URL('src/pages/watermark/fonts/resources.ts',root),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
    const api={},saved=new Map();let fetches=0,hits=0;const authSeen=[];
    vm.runInNewContext(code,{exports:api,Promise,Map,Set,AbortController,Error,setTimeout,clearTimeout,Response,
        caches:{async open(name){return {
            async match(url){const k=`${name}:${url}`;if(saved.has(k)){hits++;return saved.get(k).clone();}},
            async put(url,response){saved.set(`${name}:${url}`,response);},
        };}},
        async fetch(_url,init){fetches++;authSeen.push(init?.headers?.Authorization);return new Response(new Uint8Array([1,2,3]));}
    });
    await api.loadFontResource(['/font-test.woff2']);
    await api.loadFontResource(['/font-test.woff2']);
    await api.loadFontResource(['https://fonts.example.test/custom/a.woff2'],{headers:{Authorization:'Bearer secret'},cacheName:'watermark-private-font-subsets-v1'});
    await api.loadFontResource(['https://fonts.example.test/custom/a.woff2'],{headers:{Authorization:'Bearer secret'},cacheName:'watermark-private-font-subsets-v1'});
    assert.equal(fetches,2);assert.equal(hits,2);
    assert.deepEqual(authSeen,[undefined,'Bearer secret']);
});

test('all mirrored descriptors are versioned, remain on R2 for glyph bytes and include the default font',async()=>{
    const index=JSON.parse(await readFile(new URL('src/pages/watermark/fonts/extended-metadata.json',root),'utf8'));
    assert.ok(Object.keys(index).length>=70);
    assert.ok(Object.keys(index).some(url=>url.includes('/fzxijinljw-')));
    for(const [remote,local] of Object.entries(index)){
        assert.ok(remote.startsWith('https://fonts-private.aituring.xyz/'));
        assert.match(local,/^\/fonts\/watermark\/extended-[a-zA-Z0-9_-]+-[a-f0-9]{12}\.css$/);
        const css=await readCss(local);
        assert.ok(css.includes('@font-face'));
        const urls=[...css.matchAll(/url\("([^"]+)"\)/g)].map(match=>match[1]);
        assert.ok(urls.length>0);
        assert.ok(urls.every(url=>url.startsWith('https://fonts-private.aituring.xyz/')&&url.endsWith('.woff2')));
    }
});

test('cached glyphs resolve even when all network download slots are busy',async()=>{
    const code=ts.transpileModule(await readFile(new URL('src/pages/watermark/fonts/resources.ts',root),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
    const api={},release=[];
    vm.runInNewContext(code,{exports:api,Promise,Map,Set,AbortController,Error,setTimeout,clearTimeout,Response,
        caches:{async open(){return {async match(url){if(url==='/cached.woff2')return new Response(new Uint8Array([1,2]));},async put(){}};}},
        async fetch(){await new Promise(resolve=>release.push(resolve));return new Response(new Uint8Array([3]));},
    });
    const slow=Array.from({length:4},(_,i)=>api.loadFontResource([`/slow-${i}.woff2`]));
    while(release.length<4)await new Promise(resolve=>setImmediate(resolve));
    try{
        const result=await Promise.race([api.loadFontResource(['/cached.woff2']),new Promise((_,reject)=>setTimeout(()=>reject(Error('cached font blocked by network')),100))]);
        assert.equal(result.byteLength,2);
    }finally{release.forEach(resolve=>resolve());await Promise.all(slow);}
});

test('production fonts prefer the same-origin cache while retaining R2 fallback and existing browser cache keys',async()=>{
    const code=ts.transpileModule(await readFile(new URL('src/pages/watermark/fonts/resources.ts',root),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
    const api={},calls=[],cached=[];
    vm.runInNewContext(code,{exports:api,Promise,Map,Set,AbortController,Error,setTimeout:(fn,ms)=>setTimeout(fn,ms<1000?1:ms),clearTimeout,Response,URL,
        window:{location:{href:'https://mark.aituring.xyz/watermark'}},
        caches:{async open(){return {async match(){},async put(url){cached.push(url);}};}},
        async fetch(url,init){calls.push(url);if(url.startsWith('/api/')){assert.equal(init.credentials,'omit');return new Response('<html>static hosting fallback</html>',{headers:{'Content-Type':'text/html'}});}return new Response(new Uint8Array([1]));},
    });
    const direct='https://fonts-private.aituring.xyz/fonts/watermark/founder/fzxijinljw-common-123456789abc.woff2';
    await api.loadFontResource([direct]);
    assert.deepEqual(calls,['/api/watermark-font/fzxijinljw-common-123456789abc.woff2',direct]);
    assert.deepEqual(cached,[direct]);
});
