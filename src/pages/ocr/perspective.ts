export type Point = { x: number; y: number };
export function perspectiveMap(points: Point[]) {
    if (points.length!==4 || points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)) throw new Error('请依次选择展牌的左上、右上、右下、左下四角。');
    const cross=points.map((p,i)=>{const b=points[(i+1)%4],c=points[(i+2)%4];return (b.x-p.x)*(c.y-b.y)-(b.y-p.y)*(c.x-b.x);});
    const area=points.reduce((s,p,i)=>s+p.x*points[(i+1)%4].y-p.y*points[(i+1)%4].x,0)/2;
    if (cross.some(v=>v<=0.00001)||area<.0005) throw new Error('四角不能交叉或过于接近，请按顺时针重新选择。');
    const [p0,p1,p2,p3]=points;
    const dx1=p1.x-p2.x,dx2=p3.x-p2.x,dx3=p0.x-p1.x+p2.x-p3.x;
    const dy1=p1.y-p2.y,dy2=p3.y-p2.y,dy3=p0.y-p1.y+p2.y-p3.y;
    const det=dx1*dy2-dx2*dy1;
    if(Math.abs(det)<1e-10)throw new Error('选区过窄，请重新选择。');
    const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
    return (u:number,v:number):Point=>{const d=g*u+h*v+1;return {x:((p1.x-p0.x+g*p1.x)*u+(p3.x-p0.x+h*p3.x)*v+p0.x)/d,y:((p1.y-p0.y+g*p1.y)*u+(p3.y-p0.y+h*p3.y)*v+p0.y)/d};};
}
export function perspectiveSize(points: Point[], width: number, height: number, stretch: number) {
    perspectiveMap(points);
    const distance=(a:Point,b:Point)=>Math.hypot((a.x-b.x)*width,(a.y-b.y)*height);
    const w=(distance(points[0],points[1])+distance(points[3],points[2]))/2;
    const h=(distance(points[0],points[3])+distance(points[1],points[2]))/2*Math.max(1,Math.min(4,stretch));
    const scale=Math.min(1,4096/Math.max(w,h),Math.sqrt(6_000_000/(w*h)));
    return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};
}
// Inverse projective sampling avoids gaps and keeps the original pixels as the
// only source. Yield periodically so the editor remains responsive on phones.
export async function rectifyCanvas(source: HTMLCanvasElement, points: Point[], stretch: number) {
    const map=perspectiveMap(points),size=perspectiveSize(points,source.width,source.height,stretch);
    const output=document.createElement('canvas');output.width=size.width;output.height=size.height;
    const sourceWidth=source.width,sourceHeight=source.height;
    const input=source.getContext('2d')!.getImageData(0,0,sourceWidth,sourceHeight).data;
    const ctx=output.getContext('2d')!,pixels=ctx.createImageData(size.width,size.height);
    for(let y=0;y<size.height;y++){
        for(let x=0;x<size.width;x++){
            const p=map(x/Math.max(1,size.width-1),y/Math.max(1,size.height-1));
            const sx=Math.max(0,Math.min(sourceWidth-1,p.x*(sourceWidth-1))),sy=Math.max(0,Math.min(sourceHeight-1,p.y*(sourceHeight-1)));
            const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
            const indices=[(iy*sourceWidth+ix)*4,(iy*sourceWidth+Math.min(ix+1,sourceWidth-1))*4,(Math.min(iy+1,sourceHeight-1)*sourceWidth+ix)*4,(Math.min(iy+1,sourceHeight-1)*sourceWidth+Math.min(ix+1,sourceWidth-1))*4];
            for(let c=0;c<3;c++)pixels.data[(y*size.width+x)*4+c]=input[indices[0]+c]*(1-fx)*(1-fy)+input[indices[1]+c]*fx*(1-fy)+input[indices[2]+c]*(1-fx)*fy+input[indices[3]+c]*fx*fy;
            pixels.data[(y*size.width+x)*4+3]=255;
        }
        if(y%64===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    ctx.putImageData(pixels,0,0);return output;
}

// Crop at source resolution before allocating a working canvas. Points remain
// relative to the crop, independent of the small image used for corner picking.
export function perspectiveSourceCrop(points: Point[], width: number, height: number, pixelBudget = 12_000_000) {
    perspectiveMap(points);
    const left=Math.max(0,Math.floor(Math.min(...points.map(p=>p.x*(width-1)))));
    const top=Math.max(0,Math.floor(Math.min(...points.map(p=>p.y*(height-1)))));
    const right=Math.min(width,Math.ceil(Math.max(...points.map(p=>p.x*(width-1))))+1);
    const bottom=Math.min(height,Math.ceil(Math.max(...points.map(p=>p.y*(height-1))))+1);
    const cropWidth=right-left,cropHeight=bottom-top;
    const scale=Math.min(1,6144/Math.max(cropWidth,cropHeight),Math.sqrt(pixelBudget/(cropWidth*cropHeight)));
    return {left,top,cropWidth,cropHeight,width:Math.max(1,Math.floor(cropWidth*scale)),height:Math.max(1,Math.floor(cropHeight*scale)),points:points.map(p=>({x:(p.x*(width-1)-left)/Math.max(1,cropWidth-1),y:(p.y*(height-1)-top)/Math.max(1,cropHeight-1)}))};
}
