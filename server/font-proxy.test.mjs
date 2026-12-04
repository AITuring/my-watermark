import test from 'node:test';
import assert from 'node:assert/strict';
import handler from './font-proxy.mjs';

const file='fzxijinljw-common-123456789abc.woff2';
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},end(body){this.body=body;}});

test('font proxy only accepts versioned R2 subset filenames and read methods',async()=>{
    for(const filename of ['../private','https://other.example/font.woff2','font.woff2','/a/b-123456789abc.woff2',['a','b'],undefined]){
        const res=response();await handler({method:'GET',query:{file:filename}},res);assert.equal(res.statusCode,404);
    }
    const res=response();await handler({method:'POST',query:{file}},res);assert.equal(res.statusCode,405);
});

test('font proxy preserves font bytes, supports HEAD, forwards no credentials, and enables CDN caching',async t=>{
    const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
    const seen=[];
    globalThis.fetch=async(url,init)=>{seen.push({url,init});return new Response(new Uint8Array([119,79,70,50]),{headers:{ETag:'"v1"'}});};
    const res=response();await handler({method:'GET',query:{file},headers:{Authorization:'secret',Cookie:'private'}},res);
    assert.equal(res.statusCode,200);assert.deepEqual([...res.body],[119,79,70,50]);
    assert.equal(seen[0].url,`https://fonts-private.aituring.xyz/fonts/watermark/founder/${file}`);
    assert.equal(seen[0].init.headers,undefined);
    assert.match(res.headers['Vercel-CDN-Cache-Control'],/immutable/);
    const head=response();await handler({method:'HEAD',query:{file}},head);
    assert.equal(head.statusCode,200);assert.equal(head.body,null);assert.equal(seen[1].init.method,'HEAD');
});

test('upstream failures are not cached and never expose internal errors',async t=>{
    const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
    globalThis.fetch=async()=>new Response('missing',{status:404});
    const missing=response();await handler({method:'GET',query:{file}},missing);
    assert.equal(missing.statusCode,404);assert.equal(missing.headers['Cache-Control'],'no-store');
    globalThis.fetch=async()=>{throw Error('internal details');};
    const failed=response();await handler({method:'GET',query:{file}},failed);
    assert.equal(failed.statusCode,502);assert.equal(failed.body,'Font unavailable');assert.equal(failed.headers['Cache-Control'],'no-store');
});
