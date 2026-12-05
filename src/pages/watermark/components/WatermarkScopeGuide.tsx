import * as Dialog from '@radix-ui/react-dialog';
import {BookOpen, X} from 'lucide-react';

type GuideItem = {name: string; detail?: string};
type GuideGroup = {title: string; tag?: string; note: string; items: GuideItem[]};

// Keep in step with how index.tsx routes each edit. The editScope checks there
// decide the first group; TEXT_CONTENT_KEYS the second; plain setters the third.
const GROUPS: GuideGroup[] = [
    {
        title: '跟着「当前 / 全部」',
        note: '选「当前」只改正在编辑的这张；选「全部」，已添加的图片一起改。',
        items: [
            {name: '水印类型', detail: '图片 / 文字 / 图文。选「全部」时，之后添加的图片也用这个类型'},
            {name: '水印素材和图标', detail: '图片水印的素材（选「全部」时，之后添加的图片也用它）、图文水印的图标'},
            {name: '排版', detail: '方向、方案、精简模式、作者名称、字距、行列间距'},
            {name: '颜色', detail: '文字颜色、Logo 颜色、图片水印颜色'},
            {name: '位置和大小', detail: '拖动、缩放、九宫格：选「全部」时，同一个位置和大小套到每张图。智能位置：选「全部」时，每张图各自分析定位'},
            {name: '恢复自动设置', detail: '外观和位置按范围恢复；文字只恢复当前这张'},
        ],
    },
    {
        title: '永远只改当前这张',
        note: '不受开关影响，避免一处改错覆盖所有图片。',
        items: [
            {name: '水印文字', detail: '标题、说明、单行文字'},
            {name: '水印校对', detail: '每一行的修改只保存到那一行对应的图片'},
            {name: '独立透明水印的大小、透明度和位置', detail: '按图片分别设置，调整 A 不影响 B；新图片使用默认大小、透明度并居中'},
        ],
    },
    {
        title: '永远作用于所有图片',
        tag: '所有图片',
        note: '不受开关影响，界面上标有「所有图片」。',
        items: [
            {name: '字体'},
            {name: '水印透明度'},
            {name: '背景模糊'},
            {name: '独立透明水印', detail: '开关和颜色作用于所有图片'},
            {name: '导出质量、版权声明'},
        ],
    },
];

/** Explains which edits the 当前/全部 switch on the preview toolbar reaches. */
export default function WatermarkScopeGuide({scope}: {scope: 'current' | 'all'}) {
    return <Dialog.Root>
        <Dialog.Trigger className="wm-drawer-help" aria-label="查看「当前 / 全部」的作用范围说明" title="「当前 / 全部」会影响什么">
            <BookOpen size={14}/><span>说明</span>
        </Dialog.Trigger>
        <Dialog.Portal>
            <Dialog.Overlay className="wm-scope-guide-overlay"/>
            <Dialog.Content className="wm-scope-guide">
                <header className="wm-scope-guide-heading">
                    <div>
                        <Dialog.Title>「当前 / 全部」会影响什么</Dialog.Title>
                        <Dialog.Description>预览工具条上的「当前 / 全部」决定之后的修改作用到哪些图片。只切换它，不会改动任何已有水印。</Dialog.Description>
                    </div>
                    <Dialog.Close className="wm-drawer-close" aria-label="关闭说明"><X size={18}/></Dialog.Close>
                </header>
                <p className="wm-scope-guide-now">现在选的是<strong>{scope === 'all' ? '全部' : '当前'}</strong>{scope === 'all' ? '：下面第一组的修改会作用到已添加的所有图片。' : '：下面第一组的修改只作用到正在编辑的这张。'}</p>
                <div className="wm-scope-guide-body">
                    {GROUPS.map(group => <section key={group.title} className="wm-scope-guide-group">
                        <h3>{group.title}{group.tag && <span className="wm-scope-all">{group.tag}</span>}</h3>
                        <p className="wm-scope-guide-note">{group.note}</p>
                        <dl>
                            {group.items.map(item => <div key={item.name}>
                                <dt>{item.name}</dt>
                                {item.detail && <dd>{item.detail}</dd>}
                            </div>)}
                        </dl>
                    </section>)}
                    <p className="wm-scope-guide-footnote">导出哪些图片由「导出」菜单决定（导出当前 / 导出全部 / ZIP 打包），与这个开关无关。</p>
                </div>
            </Dialog.Content>
        </Dialog.Portal>
    </Dialog.Root>;
}
