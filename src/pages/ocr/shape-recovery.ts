import type { OcrResultItem } from '@paddleocr/paddleocr-js/dist/index';

// Only retry small, dark, horizontally compressed Chinese labels. Normal,
// vertical and already manually corrected images keep their existing pipeline.
export function needsShapeRecovery(items: OcrResultItem[], width: number, height: number, mean: number, layout: string) {
    if(layout==='vertical'||mean>=85||width<160||height<60||width>2400||height>1600||width/height<1.5) return false;
    if(items.reduce((sum,item)=>sum+item.text.length,0)>350)return false;
    return items.some(item=>{
        const han=item.text.match(/\p{Script=Han}/gu)?.length||0;
        if(han<3||han<item.text.length*.6)return false;
        const [a,b,,d]=item.poly;
        const lineWidth=Math.hypot(b[0]-a[0],b[1]-a[1]),lineHeight=Math.hypot(d[0]-a[0],d[1]-a[1]);
        return lineHeight>0 && lineWidth/(lineHeight*han)>1.5;
    });
}
export function shapeRecoverySize(width: number, height: number, stretch: number) {
    const upsample=width<960?2:1;
    const w=width*upsample,h=height*upsample*stretch;
    const scale=Math.min(1,4096/Math.max(w,h),Math.sqrt(6_000_000/(w*h)));
    return {width:Math.max(1,Math.floor(w*scale)),height:Math.max(1,Math.floor(h*scale))};
}
export function restoreShapeCoordinates(items: OcrResultItem[], originalWidth: number, originalHeight: number, workWidth: number, workHeight: number): OcrResultItem[] {
    return items.map(item=>({...item,poly:item.poly.map(([x,y])=>[x*originalWidth/workWidth,y*originalHeight/workHeight] as [number,number])}));
}
