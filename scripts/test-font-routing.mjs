import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

const {routes}=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
const index=routes.findIndex(route=>route.dest?.startsWith('https://fonts-private.aituring.xyz/'));
const route=routes[index];
const pattern=new RegExp(`^${route.src}$`);

test('the static deployment routes versioned font bytes to R2 before the SPA fallback',()=>{
    assert.ok(index>=0&&index<routes.findIndex(route=>route.handle==='filesystem'));
    const file='fzxijinljw-common-123456789abc.woff2';
    const match=pattern.exec(`/api/watermark-font/${file}`);
    assert.equal(match[1],file);
    assert.equal(route.dest.replace('$1',match[1]),`https://fonts-private.aituring.xyz/fonts/watermark/founder/${file}`);
    for(const path of ['/api/watermark-font/font.woff2','/api/watermark-font/../secret','/api/watermark-font/https://other.example/x.woff2','/api/watermark-font/catalog.json']){
        assert.equal(pattern.test(path),false,path);
    }
});

test('every mirrored R2 font subset can use the same-origin cache route',async()=>{
    const metadata=JSON.parse(await readFile(new URL('../src/pages/watermark/fonts/extended-metadata.json',import.meta.url),'utf8'));
    for(const file of Object.values(metadata)){
        const css=await readFile(new URL(`../public${file}`,import.meta.url),'utf8');
        for(const [,url] of css.matchAll(/url\("([^"]+)"\)/g)){
            assert.ok(pattern.test(`/api/watermark-font/${url.split('/').at(-1)}`),url);
        }
    }
});

test('external font rewrites explicitly enable immutable CDN caching in static deployments',()=>{
    assert.equal(route.headers['x-vercel-enable-rewrite-caching'],'1');
    assert.match(route.headers['CDN-Cache-Control'],/immutable/);
    assert.match(route.headers['Vercel-CDN-Cache-Control'],/max-age=31536000/);
});
