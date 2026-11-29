import type { Line } from './model';
export type Reflow = { image: HTMLCanvasElement; box: Line['box'] };
/** Detect upright glyph columns and reflow them; coordinates remain in the original picture. */
export function verticalReflow(source: HTMLCanvasElement): Reflow[] {
    const scale = Math.min(1,2048/Math.max(source.width,source.height));
    const image=document.createElement('canvas'); image.width=Math.round(source.width*scale); image.height=Math.round(source.height*scale);
    const w=image.width,h=image.height; const context=image.getContext('2d',{willReadFrequently:true})!; context.drawImage(source,0,0,w,h);
    const bytes=context.getImageData(0,0,w,h).data;
    const pixels=new Float32Array(w*h),integral=new Float64Array((w+1)*(h+1));
    for(let y=0;y<h;y++){let sum=0;for(let x=0;x<w;x++){const i=(y*w+x)*4;pixels[y*w+x]=bytes[i]*.2126+bytes[i+1]*.7152+bytes[i+2]*.0722;sum+=pixels[y*w+x];integral[(y+1)*(w+1)+x+1]=integral[y*(w+1)+x+1]+sum;}}
    const mean=(x:number,y:number)=>{const a=Math.max(0,x-24),b=Math.min(w,x+25),c=Math.max(0,y-24),d=Math.min(h,y+25);return (integral[d*(w+1)+b]-integral[c*(w+1)+b]-integral[d*(w+1)+a]+integral[c*(w+1)+a])/((b-a)*(d-c));};
    const mask=new Uint8Array(w*h),counts=new Uint32Array(w);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[y*w+x]<mean(x,y)-6){mask[y*w+x]=1;counts[x]++;}
    const columns:[number,number][]=[];
    for(let x=0;x<w;x++)if(counts[x]>Math.max(25,h/70)){const last=columns[columns.length-1];if(last&&x-last[1]<3)last[1]=x;else columns.push([x,x]);}
    const result:Reflow[]=[];
    for(const [left,right] of columns.reverse()){
        const cw=right-left+1;if(cw<10||cw>w/5)continue;
        const runs:[number,number][]=[];
        for(let y=0;y<h;y++){let ink=0;for(let x=left;x<=right;x++)ink+=mask[y*w+x];if(ink>=Math.max(2,Math.floor(cw/12))){const last=runs[runs.length-1];if(last&&y-last[1]<Math.max(3,Math.floor(cw/14)))last[1]=y;else runs.push([y,y]);}}
        let glyphs=runs.filter(([a,b])=>b-a>=Math.max(3,Math.floor(cw/5))&&b-a<cw*2);
        if(glyphs.length<4)continue;
        if(cw>45){const seeds=glyphs.filter(([a,b])=>b-a>Math.floor(cw/3));const gaps=seeds.slice(1).map((v,i)=>v[0]-seeds[i][0]).filter(g=>g>cw*3/4&&g<cw*8/5).sort((a,b)=>a-b);
            if(gaps.length>=2){const pitch=Math.floor((gaps[Math.floor((gaps.length-1)/2)]+gaps[Math.floor(gaps.length/2)])/2);const grid:[number,number][]=[];let y=Math.max(0,seeds[0][0]-2);
                while(y<Math.min(h-pitch/2,seeds[seeds.length-1][1]+pitch/3)&&grid.length<32){const end=Math.min(h-1,y+pitch-3);let ink=0;for(let row=y;row<=end;row++)for(let x=left;x<=right;x++)ink+=mask[row*w+x];if(ink<2)break;grid.push([y,end]);y+=pitch;}if(grid.length>=4)glyphs=grid;}}
        const continuous:[number,number][]=[];for(const glyph of glyphs){const previous=continuous[continuous.length-1];if(previous&&glyph[0]-previous[1]>cw*4)break;continuous.push(glyph);}glyphs=continuous;
        if(glyphs.length<4||glyphs[glyphs.length-1][1]-glyphs[0][0]<cw*3)continue;
        for(let start=0;start<Math.min(256,glyphs.length);start+=20){const chunk=glyphs.slice(start,start+20),cell=48,margin=64;
            const sheet=document.createElement('canvas');sheet.width=margin*2+cell*chunk.length;sheet.height=256;const ctx=sheet.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,sheet.width,sheet.height);const data=ctx.getImageData(0,0,sheet.width,sheet.height);
            chunk.forEach(([top,bottom],index)=>{const size=Math.max((cw>45?Math.floor(cw*4/5):cw)+4,bottom-top+5);let background=0;for(let y=top;y<=bottom;y++)background=Math.max(background,mean(Math.floor((left+right)/2),y));const factor=Math.min(6,245/Math.max(60,background));
                for(let yy=0;yy<cell;yy++)for(let xx=0;xx<cell;xx++){const sx=left-2+Math.floor(xx*size/cell),sy=top-2+Math.floor(yy*size/cell);if(sx<0||sx>=w||sy<0||sy>=h)continue;const v=pixels[sy*w+sx]*factor,i=((96+yy)*sheet.width+margin+index*cell+xx)*4;data.data[i]=data.data[i+1]=data.data[i+2]=v;}});
            ctx.putImageData(data,0,0);result.push({image:sheet,box:{x:left/w,y:chunk[0][0]/h,width:cw/w,height:(chunk[chunk.length-1][1]-chunk[0][0]+1)/h}});
        }
    }
    image.width=image.height=1;return result;
}

/** Require aligned narrow columns before automatic mode can override horizontal text. */
export function hasVerticalColumns(chunks: Reflow[], width: number, height: number): boolean {
    const columns: Reflow[] = [];
    for (const chunk of chunks) {
        if (columns.some(column => Math.abs(column.box.x-chunk.box.x) < .003)) continue;
        if (chunk.box.height*height > chunk.box.width*width*6) columns.push(chunk);
    }
    return columns.some((column,index) => columns.some((other,j) => index !== j && Math.abs(column.box.y-other.box.y) < .025 && Math.max(column.box.width,other.box.width)/Math.min(column.box.width,other.box.width) < 1.8));
}
