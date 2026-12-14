import assert from 'node:assert/strict';
import test from 'node:test';
import {serveFontAsset} from '../workers/shared/font-assets.js';

function fixture() {
    const saved=new Map(),tasks=[];
    let reads=0;
    const object=()=>({body:'font bytes',size:10,httpEtag:'"font-v1"',writeHttpMetadata(h){h.set('Content-Type','font/woff2');}});
    const bucket={async get(){reads++;return object();},async head(){reads++;return object();}};
    const cache={async match(key){return saved.get(key.url)?.clone();},async put(key,value){saved.set(key.url,value);}};
    const ctx={waitUntil(promise){tasks.push(promise);}};
    const cors=origin=>new Headers(origin&&['https://mark.aituring.xyz','http://localhost:8123'].includes(origin)?{'Access-Control-Allow-Origin':origin,Vary:'Origin'}:{Vary:'Origin'});
    const target={key:'founder/font-v1.woff2',cacheControl:'public, max-age=31536000, immutable'};
    const request=(origin,init={})=>new Request('https://fonts-private.aituring.xyz/fonts/watermark/founder/font-v1.woff2',{...init,headers:{Origin:origin,...init.headers}});
    const serve=(r,t=target)=>serveFontAsset(r,bucket,t,ctx,cors,cache);
    return {serve,request,reads:()=>reads,flush:()=>Promise.all(tasks),saved};
}

test('immutable fonts reuse edge bytes across origins without leaking CORS headers',async()=>{
    const f=fixture();
    const first=await f.serve(f.request('https://mark.aituring.xyz'));
    assert.equal(first.headers.get('X-Font-Cache'),'MISS');
    assert.equal(await first.text(),'font bytes');
    await f.flush();
    const second=await f.serve(f.request('http://localhost:8123'));
    assert.equal(second.headers.get('X-Font-Cache'),'HIT');
    assert.equal(second.headers.get('Access-Control-Allow-Origin'),'http://localhost:8123');
    assert.equal(await second.text(),'font bytes');
    const other=await f.serve(f.request('https://other.example'));
    assert.equal(other.headers.get('Access-Control-Allow-Origin'),null);
    assert.equal(f.reads(),1);
});

test('cached font HEAD and conditional requests avoid R2 while returning no body',async()=>{
    const f=fixture();await f.serve(f.request('https://mark.aituring.xyz'));await f.flush();
    const head=await f.serve(f.request('https://mark.aituring.xyz',{method:'HEAD'}));
    assert.equal(head.status,200);assert.equal(head.headers.get('Content-Length'),'10');assert.equal(await head.text(),'');
    const unchanged=await f.serve(f.request('https://mark.aituring.xyz',{headers:{'If-None-Match':'"font-v1"'}}));
    assert.equal(unchanged.status,304);assert.equal(await unchanged.text(),'');assert.equal(f.reads(),1);
});

test('catalog responses with max-age reuse edge cache across origins while no-store bypasses cache',async()=>{
    const f=fixture(),catalogTarget={key:'catalog.json',cacheControl:'public, max-age=300'};
    const first=await f.serve(f.request('https://mark.aituring.xyz'),catalogTarget);await f.flush();
    const second=await f.serve(f.request('http://localhost:8123'),catalogTarget);
    assert.equal(first.headers.get('X-Font-Cache'),'MISS');
    assert.equal(second.headers.get('X-Font-Cache'),'HIT');
    assert.equal(second.headers.get('Access-Control-Allow-Origin'),'http://localhost:8123');
    assert.equal(f.reads(),1);

    const f2=fixture(),noStoreTarget={key:'catalog.json',cacheControl:'no-store'};
    await f2.serve(f2.request('https://mark.aituring.xyz'),noStoreTarget);await f2.flush();
    await f2.serve(f2.request('https://mark.aituring.xyz'),noStoreTarget);
    assert.equal(f2.saved.size,0);assert.equal(f2.reads(),2);
});

test('a cache failure falls back to R2 without blocking font use',async()=>{
    const request=new Request('https://fonts.example/font.woff2');
    const response=await serveFontAsset(request,{async get(){return {body:'ok',size:2,httpEtag:'"v1"',writeHttpMetadata(){}};}},
        {key:'font.woff2',cacheControl:'public, immutable'}, {waitUntil(){}},()=>new Headers(),
        {async match(){throw Error('unavailable');},async put(){throw Error('unavailable');}});
    assert.equal(response.status,200);assert.equal(await response.text(),'ok');
});
