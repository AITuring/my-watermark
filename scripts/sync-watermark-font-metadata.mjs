import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {promisify} from 'node:util';

const run=promisify(execFile);
const base=(process.argv[2]||'https://fonts-private.aituring.xyz').replace(/\/+$/,'');
const root=new URL('../',import.meta.url);
const download=async url=>(await run('curl',['--fail','--silent','--show-error','--retry','2','--max-time','30',url],{maxBuffer:4*1024*1024})).stdout;
const fonts=JSON.parse(await download(`${base}/catalog.json`));
if(!Array.isArray(fonts)||!fonts.length)throw Error('Empty font catalog');
const index={};
const directory=new URL('public/fonts/watermark/',root);
await mkdir(directory,{recursive:true});
let cursor=0;
await Promise.all(Array.from({length:4},async()=>{
    while(cursor<fonts.length){
        const font=fonts[cursor++];
        if(!/^[a-zA-Z0-9_-]+$/.test(font.id))throw Error('Invalid font ID');
        const remote=new URL(font.metadataUrl||font.cssUrl,`${base}/`).href;
        const css=await download(remote);
        const faces=[...css.matchAll(/@font-face\s*\{[^}]+\}/g)].map(match=>match[0]);
        if(!faces.length)throw Error(`No font faces in ${remote}`);
        // Only font descriptors are mirrored; font bytes continue to come from R2.
        const local=faces.join('\n').replace(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g,(_match,path)=>`url("${new URL(path,remote).href}")`)+'\n';
        const hash=createHash('sha256').update(local).digest('hex').slice(0,12);
        const filename=`extended-${font.id}-${hash}.css`;
        await writeFile(new URL(filename,directory),local);
        index[remote]=`/fonts/watermark/${filename}`;
    }
}));
const entries=Object.fromEntries(Object.entries(index).sort(([a],[b])=>a.localeCompare(b)));
await writeFile(new URL('src/pages/watermark/fonts/extended-metadata.json',root),JSON.stringify(entries,null,2)+'\n');
console.log(`Mirrored font descriptors for ${Object.keys(entries).length} fonts; no font binaries downloaded.`);
