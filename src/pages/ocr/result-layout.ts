import type { Line } from './model';
import type { OcrResultItem } from '@paddleocr/paddleocr-js/dist/index';
import type { Layout } from './browser-engine';
function itemBox(item: OcrResultItem, width: number, height: number): Line['box'] {
    const xs=item.poly.map(point=>point[0]/width),ys=item.poly.map(point=>point[1]/height);
    const x=Math.max(0,Math.min(...xs)),y=Math.max(0,Math.min(...ys));
    return {x,y,width:Math.min(1,Math.max(...xs))-x,height:Math.min(1,Math.max(...ys))-y};
}
export function orderLines(items: OcrResultItem[], width: number, height: number, layout: Layout): {lines: Line[]; layout: string} {
    const entries=items.filter(item=>item.text.trim()).map(item=>({text:item.text.trim(),confidence:item.score,box:itemBox(item,width,height)}));
    const verticalCount=entries.filter(line=>line.box.height*height > line.box.width*width*1.6).length;
    const vertical=layout==='vertical'||(layout==='auto'&&verticalCount>=2&&verticalCount>=entries.length/2);
    if (vertical) entries.sort((a,b)=>Math.abs(a.box.x-b.box.x)*width > Math.min(a.box.width,b.box.width)*width*.6 ? b.box.x-a.box.x : a.box.y-b.box.y);
    else entries.sort((a,b)=>{
        const tolerance=Math.min(a.box.height,b.box.height)*.5;
        return Math.abs(a.box.y-b.box.y)>tolerance ? a.box.y-b.box.y : a.box.x-b.box.x;
    });
    return {lines:entries,layout:vertical?'vertical':'horizontal'};
}
