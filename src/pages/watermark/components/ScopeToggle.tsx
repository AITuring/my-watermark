export type WatermarkEditScope = 'all' | 'current';

export interface WatermarkEditScopes {
    /** 水印类型与素材/图标 */
    mode: WatermarkEditScope;
    /** 主水印位置与大小 */
    position: WatermarkEditScope;
    /** 排版与颜色外观 */
    style: WatermarkEditScope;
    /** 独立透明水印（开关、位置、大小、透明度、颜色） */
    transparent: WatermarkEditScope;
    /** 背景图片旋转 */
    rotate: WatermarkEditScope;
}

export const DEFAULT_WATERMARK_SCOPES: WatermarkEditScopes = {
    mode: 'all',
    position: 'all',
    style: 'all',
    transparent: 'all',
    rotate: 'all',
};

export default function ScopeToggle({
    value,
    onChange,
    label,
}: {
    value: WatermarkEditScope;
    onChange: (scope: WatermarkEditScope) => void;
    label: string;
}) {
    return (
        <span
            className="wm-scope-toggle"
            role="group"
            aria-label={`${label}作用范围`}
            data-scope={value}
            onClick={(event) => event.stopPropagation()}
        >
            <button
                type="button"
                aria-pressed={value === 'all'}
                title={`${label}作用于全部图片`}
                onClick={() => onChange('all')}
            >
                全部
            </button>
            <button
                type="button"
                aria-pressed={value === 'current'}
                title={`${label}仅作用于当前图片`}
                onClick={() => onChange('current')}
            >
                当前
            </button>
        </span>
    );
}
