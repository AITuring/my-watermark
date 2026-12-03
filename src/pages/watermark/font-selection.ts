import type {MixedWatermarkConfig} from '@/types';
import {DEFAULT_FONT_ID, getAllWatermarkFonts} from './fonts/registry';

const MATCHED_FONTS: [string, string, string?][] = [
    ['王羲之', 'zqzmxs'],
    ['王献之', 'lxgwwenkai'],
    ['欧阳询', 'crgkk'],
    ['褚遂良', 'crgkk'],
    ['柳公权', 'crgkk'],
    ['米芾', 'zqzmxs'],
    ['孙过庭', 'yzklct', '孙过庭'],
    ['孫過庭', 'yzklct', '孙过庭'],
    ['苏轼', 'hlxsjt'],
    ['黄庭坚', 'hlxsjt'],
    ['文徵明', 'lxgwwenkai', '文徵明'],
    ['文征明', 'lxgwwenkai', '文徵明'],
    ['王铎', 'yzklct'],
    ['李邕', 'hlxsjt'],
    ['杨凝式', 'zqzmxs'],
    ['赵佶', 'lxgwwenkai'],
    ['智永', 'lxgwwenkai'],
    ['钟繇', 'lxgwwenkai'],
];

function findExtendedFont(keyword: string, preferredCategory?: string): string | undefined {
    const extended = getAllWatermarkFonts().filter((font) => font.private);
    if (!extended.length) return undefined;
    const matches = extended.filter((font) => `${font.name} ${font.tags}`.includes(keyword));
    if (!matches.length) return undefined;
    if (preferredCategory) {
        const exact = matches.find((font) => font.category === preferredCategory);
        if (exact) return exact.id;
    }
    return matches[0].id;
}

export function suggestWatermarkFont(filename:string):string {
    if(filename.includes('赵孟頫')) {
        const isRunning = /行书|帖|赋/.test(filename);
        return findExtendedFont('赵孟頫', isRunning ? '行书' : '楷书')
            ?? (isRunning ? 'zqzmxs' : 'lxgwwenkai');
    }
    if(filename.includes('颜真卿')) {
        const isRunning = /行书|文稿|祭侄/.test(filename);
        return findExtendedFont('颜真卿', isRunning ? '行书' : '楷书')
            ?? 'yidianyan';
    }
    const matched=MATCHED_FONTS.find(([name])=>filename.includes(name));
    if(matched) return findExtendedFont(matched[2] ?? matched[0]) ?? matched[1];
    const artwork=/《[^》]*(?:图|卷|帖|赋|书|诗|经)[^》]*》|书法|碑拓|墨迹|山水|花鸟|壁画/.test(filename);
    // Generic calligraphic treatment for artwork is a fallback, not an asserted
    // attribution/style match. Objects and unknown camera files stay in Song.
    if (artwork) return findExtendedFont('赵孟頫', '楷书') ?? 'lxgwwenkai';
    return DEFAULT_FONT_ID;
}

export function resolveWatermarkTypography(_filename:string,base:Partial<MixedWatermarkConfig>,manual:Partial<MixedWatermarkConfig>={},_automatic=true) {
    void _filename;
    void _automatic;
    // Typography is a batch-level choice.  Previously the automatic branch
    // selected a different calligrapher from each filename, which meant that
    // switching between images changed the selected font and the exported
    // batch was inconsistent.  Keep the shared/base choice authoritative and
    // only fall back to an image entry for sessions created before the shared
    // setting was introduced.
    const fontId=base.fontId||base.captionFontId||manual.fontId||manual.captionFontId||DEFAULT_FONT_ID;
    const authorFontId=base.authorFontId||manual.authorFontId;
    return authorFontId ? {fontId,captionFontId:fontId,authorFontId} : {fontId,captionFontId:fontId};
}
