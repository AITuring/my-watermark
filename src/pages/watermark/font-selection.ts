import type {MixedWatermarkConfig} from '@/types';
import {DEFAULT_FONT_ID, hasWatermarkFont} from './fonts/registry';

const MATCHED_FONTS: [string,string,string][] = [
    ['王羲之','fzwangxzxsjf','zqzmxs'],
    ['王献之','fzwangxzxkjw','lxgwwenkai'],
    ['欧阳询','fzouyxksjf','crgkk'],
    ['褚遂良','fzchuslksjw','crgkk'],
    ['柳公权','fzliugqksjw','crgkk'],
    ['米芾','fzmifxsjw','zqzmxs'],
    ['孙过庭','fzsungtcsfu','yzklct'],
    ['孫過庭','fzsungtcsfu','yzklct'],
    ['苏轼','fzsusxsjf','hlxsjt'],
    ['黄庭坚','fzhuangtjxsjf','hlxsjt'],
    ['文徵明','fzwenzmxkjw','lxgwwenkai'],
    ['文征明','fzwenzmxkjw','lxgwwenkai'],
    ['王铎','fzwangdxcjw','yzklct'],
    ['李邕','fzliyxsjw','hlxsjt'],
    ['杨凝式','fzyangnsxsjw','zqzmxs'],
    ['赵佶','fzzhaojsjsjf','lxgwwenkai'],
    ['智永','fzzhiyksjw','lxgwwenkai'],
    ['钟繇','fzzhongyxkj','lxgwwenkai'],
];

function preferAvailable(primary: string, fallback: string): string {
    return hasWatermarkFont(primary) ? primary : fallback;
}

export function suggestWatermarkFont(filename:string):string {
    if(filename.includes('赵孟頫')) {
        return /行书|帖|赋/.test(filename)
            ? preferAvailable('fzzhaomfxsjf', 'zqzmxs')
            : preferAvailable('fzzhaomfksjf', 'lxgwwenkai');
    }
    if(filename.includes('颜真卿')) {
        return /行书|文稿|祭侄/.test(filename)
            ? preferAvailable('fzyanzqxsj', 'yidianyan')
            : preferAvailable('fzyanzqksjf', 'yidianyan');
    }
    const matched=MATCHED_FONTS.find(([name])=>filename.includes(name));
    if(matched) return preferAvailable(matched[1], matched[2]);
    const artwork=/《[^》]*(?:图|卷|帖|赋|书|诗|经)[^》]*》|书法|碑拓|墨迹|山水|花鸟|壁画/.test(filename);
    // Generic calligraphic treatment for artwork is a fallback, not an asserted
    // attribution/style match. Objects and unknown camera files stay in Song.
    if (artwork) return preferAvailable('fzzhaomfksjf', 'lxgwwenkai');
    return preferAvailable('fzxijinljw', DEFAULT_FONT_ID);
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
