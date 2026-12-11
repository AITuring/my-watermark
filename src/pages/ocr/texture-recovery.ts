// Suppress fine fabric/halftone patterns without changing image geometry.
export function smoothTexture(data: Uint8ClampedArray, width: number, height: number) {
    const radius=4,sigma=1.5;
    const kernel=Array.from({length:radius*2+1},(_,i)=>Math.exp(-((i-radius)**2)/(2*sigma*sigma)));
    const total=kernel.reduce((a,b)=>a+b,0);kernel.forEach((v,i)=>kernel[i]=v/total);
    const horizontal=new Float32Array(width*height*3),output=new Uint8ClampedArray(data.length);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<3;c++){
        let value=0;for(let k=-radius;k<=radius;k++)value+=data[(y*width+Math.max(0,Math.min(width-1,x+k)))*4+c]*kernel[k+radius];
        horizontal[(y*width+x)*3+c]=value;
    }
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        for(let c=0;c<3;c++){
            let value=0;for(let k=-radius;k<=radius;k++)value+=horizontal[(Math.max(0,Math.min(height-1,y+k))*width+x)*3+c]*kernel[k+radius];
            output[(y*width+x)*4+c]=value;
        }
        output[(y*width+x)*4+3]=data[(y*width+x)*4+3];
    }
    return output;
}

export function normalizeTexture(data: Uint8ClampedArray) {
    const histogram=new Uint32Array(256),count=data.length/4;
    for(let i=0;i<data.length;i+=4)histogram[Math.round(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)]++;
    let cumulative=0,low=0,high=255;
    for(let i=0;i<256;i++){
        cumulative+=histogram[i];
        if(cumulative<count*.01)low=i;
        if(cumulative<count*.99)high=i;
    }
    if(high-low<24)return data;
    for(let i=0;i<data.length;i+=4)for(let c=0;c<3;c++)data[i+c]=Math.round((data[i+c]-low)*255/(high-low));
    return data;
}

export function needsTextureRecovery(items: {text: string; score: number}[], width: number, height: number, mean: number, layout: string) {
    return layout!=='vertical' && mean<85 && width*height<=6_000_000 && Math.max(width,height)>=1280 &&
        items.some(item=>(item.text.match(/\p{Script=Han}/gu)?.length||0)>=6 && item.score<.97);
}

export function textureDifference(original: Uint8ClampedArray, smoothed: Uint8ClampedArray) {
    let difference=0,count=0;
    for(let i=0;i<original.length;i+=16){difference+=Math.abs(original[i]-smoothed[i])+Math.abs(original[i+1]-smoothed[i+1])+Math.abs(original[i+2]-smoothed[i+2]);count+=3;}
    return count?difference/count:0;
}
