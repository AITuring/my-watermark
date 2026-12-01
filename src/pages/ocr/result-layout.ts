import type { Line } from './model';
import type { OcrResultItem } from '@paddleocr/paddleocr-js/dist/index';
import type { Layout } from './browser-engine';
function itemBox(item: OcrResultItem, width: number, height: number): Line['box'] {
    const xs=item.poly.map(point=>point[0]/width),ys=item.poly.map(point=>point[1]/height);
    const x=Math.max(0,Math.min(...xs)),y=Math.max(0,Math.min(...ys));
    return {x,y,width:Math.min(1,Math.max(...xs))-x,height:Math.min(1,Math.max(...ys))-y};
}
// Recursive whitespace cuts keep separate label columns together. A gutter must
// remain visible across every box in a section; single words cannot form columns.
function horizontalOrder(lines: Line[], aspect: number, depth = 0): Line[] {
    const rowOrder = () => {
        const rows: Line[][]=[];
        for (const line of [...lines].sort((a,b)=>a.box.y+a.box.height/2-b.box.y-b.box.height/2)) {
            const row=rows[rows.length-1];
            const sameRow=row && row.every(other=>
                Math.abs(line.box.y+line.box.height/2-other.box.y-other.box.height/2)<Math.min(line.box.height,other.box.height)*.5 &&
                (line.box.x+line.box.width<=other.box.x || other.box.x+other.box.width<=line.box.x));
            if (sameRow) row.push(line); else rows.push([line]);
        }
        return rows.flatMap(row=>row.sort((a,b)=>a.box.x-b.box.x));
    };
    if (lines.length < 4 || depth > 16) return rowOrder();
    const heights = lines.map(line=>line.box.height).sort((a,b)=>a-b);
    const textHeight = heights[Math.floor(heights.length/2)];
    const split = (axis: 'x' | 'y', minimum: number) => {
        const size = axis === 'x' ? 'width' : 'height';
        const sorted = [...lines].sort((a,b)=>a.box[axis]-b.box[axis]);
        let end = sorted[0].box[axis]+sorted[0].box[size];
        let best = -1, gap = minimum;
        for (let i=1;i<sorted.length;i++) {
            const distance=sorted[i].box[axis]-end;
            if (distance>gap && (axis==='y'||(i>=2&&sorted.length-i>=2))) { best=i;gap=distance; }
            end=Math.max(end,sorted[i].box[axis]+sorted[i].box[size]);
        }
        return best<0 ? undefined : [sorted.slice(0,best),sorted.slice(best)];
    };
    const columns=split('x',textHeight*.3/aspect);
    if (columns) return columns.flatMap(group=>horizontalOrder(group,aspect,depth+1));
    // Split a spanning heading from body columns before looking for their gutter.
    const bands=split('y',textHeight*.8);
    if (bands) return bands.flatMap(group=>horizontalOrder(group,aspect,depth+1));
    return rowOrder();
}
function verticalOrder(lines: Line[], width: number): Line[] {
    // Group boxes into columns first so sorting is always transitive (strict weak order).
    const sortedByX = [...lines].sort((a, b) => (b.box.x + b.box.width / 2) - (a.box.x + a.box.width / 2));
    const columns: Line[][] = [];
    for (const line of sortedByX) {
        const lineCenterX = line.box.x + line.box.width / 2;
        const column = columns[columns.length - 1];
        const sameColumn = column && column.every((other) => {
            const otherCenterX = other.box.x + other.box.width / 2;
            const tolerance = Math.min(line.box.width, other.box.width) * width * 0.6;
            return Math.abs(lineCenterX - otherCenterX) * width <= tolerance;
        });
        if (sameColumn) column.push(line);
        else columns.push([line]);
    }
    return columns.flatMap((column) => column.sort((a, b) => a.box.y - b.box.y));
}

export function orderLines(items: OcrResultItem[], width: number, height: number, layout: Layout): {lines: Line[]; layout: string} {
    const nonempty=items.filter(item=>item.text.trim());
    const entries=nonempty.map(item=>({text:item.text.trim(),confidence:item.score,box:itemBox(item,width,height)}));
    const verticalCount=entries.filter(line=>line.box.height*height > line.box.width*width*1.6).length;
    const vertical=layout==='vertical'||(layout==='auto'&&verticalCount>=2&&verticalCount>=entries.length/2);
    if (vertical) return {lines:verticalOrder(entries,width),layout:'vertical'};
    else {
        // Sort in a deskewed coordinate space while keeping original overlay boxes.
        const angles=nonempty.map(item=>Math.atan2(item.poly[1][1]-item.poly[0][1],item.poly[1][0]-item.poly[0][0])).filter(angle=>Math.abs(angle)<Math.PI/4).sort((a,b)=>a-b);
        const medianAngle=angles.length ? angles[Math.floor(angles.length/2)] : 0;
        const angle=Math.abs(medianAngle)>.15 ? medianAngle : 0;
        const originals=new Map<Line,Line>();
        const sortedEntries=entries.map((line,index)=>{
            const points=nonempty[index].poly.map(([x,y])=>[x*Math.cos(angle)+y*Math.sin(angle),-x*Math.sin(angle)+y*Math.cos(angle)]);
            const xs=points.map(p=>p[0]/width),ys=points.map(p=>p[1]/height);
            const entry={...line,box:{x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)}};
            originals.set(entry,line);return entry;
        });
        return {lines:horizontalOrder(sortedEntries,width/height).map(line=>originals.get(line)!),layout:'horizontal'};
    }
    return {lines:entries,layout:vertical?'vertical':'horizontal'};
}
