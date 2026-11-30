import type { OcrResultItem } from '@paddleocr/paddleocr-js/dist/index';
export const recognitionQuality = (items: OcrResultItem[]) => items.reduce((sum,item)=>sum+item.text.trim().length*item.score*item.score,0);
// Dense, oblique labels can fragment into isolated words at 1280. Only these
// images pay for a second pass. A larger detection image alone is not always better.
export function needsDetailedPass(items: OcrResultItem[], longestEdge: number) {
    if (longestEdge<=1600 || items.length<8) return false;
    const tilted=items.filter(({poly})=>Math.abs(poly[1][1]-poly[0][1])>Math.abs(poly[1][0]-poly[0][0])*.2).length;
    return tilted>=items.length*.6;
}
export function preferDetailedPass(original: OcrResultItem[], detailed: OcrResultItem[]) {
    // Reject extra fragments (including decorative borders recognized as text).
    return detailed.length<=original.length*.75 && recognitionQuality(detailed)>recognitionQuality(original)*1.08;
}
