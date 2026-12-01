declare module "chroma-js" {
    interface ChromaColor {
        darken(value?: number): ChromaColor;
        brighten(value?: number): ChromaColor;
        desaturate(value?: number): ChromaColor;
        saturate(value?: number): ChromaColor;
        alpha(value: number): ChromaColor;
        hex(): string;
        css(): string;
        rgb(): [number, number, number];
    }

    function chroma(color: string | number | [number, number, number]): ChromaColor;

    export default chroma;
}

declare module "colorthief" {
    export default class ColorThief {
        getColor(sourceImage: HTMLImageElement, quality?: number): [number, number, number] | null;
        getPalette(
            sourceImage: HTMLImageElement,
            colorCount?: number,
            quality?: number
        ): Array<[number, number, number]> | null;
    }
}
