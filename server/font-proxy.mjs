const FONT_FILE=/^[a-zA-Z0-9_-]+-[a-f0-9]{12,16}(?:-\d+)?\.woff2$/;
const MAX_BYTES=4*1024*1024;

/** Same-origin CDN cache for the existing public R2 font subsets. */
export default async function handler(req,res){
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='GET'&&req.method!=='HEAD'){
        res.setHeader('Allow','GET, HEAD');res.statusCode=405;res.end('Method Not Allowed');return;
    }
    const file=req.query?.file;
    if(typeof file!=='string'||!FONT_FILE.test(file)){
        res.statusCode=404;res.end('Not Found');return;
    }
    try{
        const upstream=await fetch(`https://fonts-private.aituring.xyz/fonts/watermark/founder/${file}`,{
            method:req.method,signal:AbortSignal.timeout(6000),redirect:'error',
        });
        if(!upstream.ok){res.statusCode=upstream.status===404?404:502;res.end('Font unavailable');return;}
        const bytes=req.method==='HEAD'?null:Buffer.from(await upstream.arrayBuffer());
        if((bytes?.length??Number(upstream.headers.get('Content-Length')))>MAX_BYTES){
            res.statusCode=502;res.end('Font too large');return;
        }
        if(bytes&&bytes.subarray(0,4).toString()!=='wOF2'){
            res.statusCode=502;res.end('Font unavailable');return;
        }
        res.setHeader('Content-Type','font/woff2');
        res.setHeader('Cache-Control','public, max-age=31536000, immutable');
        res.setHeader('CDN-Cache-Control','public, max-age=31536000, immutable');
        res.setHeader('Vercel-CDN-Cache-Control','public, max-age=31536000, immutable');
        const etag=upstream.headers.get('ETag');if(etag)res.setHeader('ETag',etag);
        res.statusCode=200;res.end(bytes);
    }catch{
        res.statusCode=502;res.end('Font unavailable');
    }
}
