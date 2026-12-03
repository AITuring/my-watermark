import { useEffect, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { OcrItem } from './model';

export default function ReviewDialog({ item, preview, close, update }: {
    item: OcrItem; preview: string; close: () => void; update: (text: string) => void;
}) {
    const reviewFile=item.sourceFile||item.file;
    const [zoom, setZoom] = useState(1);
    const [source, setSource] = useState(preview);
    const [loading, setLoading] = useState(true);
    const viewport = useRef<HTMLDivElement>(null);
    const drag = useRef<{ id: number; x: number; y: number; left: number; top: number }>();
    useEffect(() => {
        let cancelled = false;
        let url: string | undefined;
        // Browser-native formats retain original detail without another JPEG encode.
        if (/\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(reviewFile.name)) {
            url=URL.createObjectURL(reviewFile);setSource(url);setLoading(false);
            return () => { if (url) URL.revokeObjectURL(url); };
        }
        void import('./browser-engine').then(engine => engine.createReviewImage(reviewFile)).then(blob => {
            if (cancelled) return;
            url = URL.createObjectURL(blob); setSource(url);
        }).catch(() => { /* Keep the already decoded preview if detail decoding fails. */ })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
    }, [reviewFile]);
    function reset() { setZoom(1); viewport.current?.scrollTo(0,0); }
    const control = 'ocr-button';
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent onCloseAutoFocus={event=>{event.preventDefault();close();}} className="ocr-review flex h-[94dvh] w-[96vw] max-w-none flex-col gap-3 overflow-hidden rounded-xl border border-border bg-background p-4 shadow-xl md:p-5">
            <DialogTitle className="truncate pr-12 text-base">对照校正 · {item.file.name}</DialogTitle>
            <DialogDescription>放大、拖动查看图片，对照校正文字；修改自动同步到列表。</DialogDescription>
            <div className="grid min-h-0 flex-1 grid-rows-2 gap-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:grid-rows-1">
                <section className="flex min-h-0 min-w-0 flex-col gap-2" aria-label="图片放大查看">
                    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/30 p-2">
                        <button className={control} aria-label="缩小图片" disabled={zoom<=1} onClick={()=>setZoom(value=>Math.max(1,value-.5))}><Minus size={16}/></button>
                        <span className="w-14 text-center text-sm" aria-live="polite">{Math.round(zoom*100)}%</span>
                        <button className={control} aria-label="放大图片" disabled={zoom>=6} onClick={()=>setZoom(value=>Math.min(6,value+.5))}><Plus size={16}/></button>
                        <button className={`${control} inline-flex items-center gap-2 text-sm`} onClick={reset}><RotateCcw size={14}/>适应窗口</button>
                        {loading && <span role="status" className="text-xs text-muted-foreground">正在加载清晰图片…</span>}
                    </div>
                    <div ref={viewport} tabIndex={0} aria-label="图片区域，可拖动或使用方向键滚动" className="min-h-0 flex-1 touch-none overflow-auto rounded-lg bg-muted/50 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        onPointerDown={event=>{ if(event.button!==0)return;const target=event.currentTarget;drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,left:target.scrollLeft,top:target.scrollTop};target.setPointerCapture(event.pointerId); }}
                        onPointerMove={event=>{const start=drag.current;if(!start||start.id!==event.pointerId)return;event.currentTarget.scrollLeft=start.left-(event.clientX-start.x);event.currentTarget.scrollTop=start.top-(event.clientY-start.y);}}
                        onPointerUp={()=>{drag.current=undefined;}} onPointerCancel={()=>{drag.current=undefined;}}>
                        <div className="flex min-h-full items-center justify-center" style={{width:`${zoom*100}%`,height:`${zoom*100}%`}}>
                            <img src={source} alt={item.file.name} onError={()=>setSource(preview)} draggable={false} className="h-full w-full cursor-grab select-none object-contain active:cursor-grabbing" />
                        </div>
                    </div>
                </section>
                <section className="flex min-h-0 min-w-0 flex-col gap-2">
                    <label htmlFor={`review-${item.id}`} className="text-sm font-medium">识别文字 · 自动保存</label>
                    <textarea id={`review-${item.id}`} value={item.text} disabled={item.status==='running'} onChange={event=>update(event.target.value)} className="min-h-0 flex-1 resize-none rounded-lg border border-border bg-background p-4 text-sm leading-8 outline-none focus:ring-2 focus:ring-ring" />
                </section>
            </div>
        </DialogContent>
    </Dialog>;
}
