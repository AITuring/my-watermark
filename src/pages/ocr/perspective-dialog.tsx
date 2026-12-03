import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { Point } from './perspective';
import type { CorrectionSource } from './browser-engine';

export default function PerspectiveDialog({file,close,apply,disabled=false}:{file:File;close:()=>void;apply:(file:File)=>void;disabled?:boolean}) {
    const [sourceSize,setSourceSize]=useState('');
    const [source,setSource]=useState(''),[preview,setPreview]=useState(''),[points,setPoints]=useState<Point[]>([]),[stretch,setStretch]=useState(2),[error,setError]=useState(''),[working,setWorking]=useState(false);
    const image=useRef<CorrectionSource>(),result=useRef<Blob>();
    useEffect(()=>{
        let cancelled=false,url:string|undefined,asset:CorrectionSource|undefined;
        void import('./browser-engine').then(engine=>engine.decodeCorrectionSource(file)).then(async decoded=>{
            asset=decoded;if(cancelled){decoded.dispose();return;}
            image.current=decoded;setSourceSize(`${decoded.width} × ${decoded.height}`);url=decoded.preview.toDataURL('image/jpeg',.95);setSource(url);
        }).catch(cause=>{if(!cancelled)setError(String(cause));});
        return ()=>{cancelled=true;image.current=undefined;asset?.dispose();};
    },[file]);
    useEffect(()=>{
        let cancelled=false,url:string|undefined;result.current=undefined;setPreview('');setError('');
        if(points.length!==4||!image.current)return;
        setWorking(true);
        const timer=setTimeout(()=>{
            const sourceCanvas=image.current;
            if(!sourceCanvas){setWorking(false);return;}
            void sourceCanvas.rectify(points,stretch).then(async canvas=>{
                try{const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));if(cancelled)return;if(!blob)throw new Error('无法生成校正图。');result.current=blob;url=URL.createObjectURL(blob);setPreview(url);}
                finally{canvas.width=canvas.height=1;}
            }).catch(cause=>{if(!cancelled)setError(cause instanceof Error?cause.message:String(cause));}).finally(()=>{if(!cancelled)setWorking(false);});
        },180);
        return ()=>{cancelled=true;clearTimeout(timer);if(url)URL.revokeObjectURL(url);};
    },[points,stretch,source]);
    const corners=['左上','右上','右下','左下'];
    const wholeImage:Point[]=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
    return <Dialog open onOpenChange={open=>{if(!open)close();}}><DialogContent className="ocr-review flex max-h-[94dvh] w-[96vw] max-w-6xl flex-col gap-3 overflow-auto rounded-xl border border-border bg-background p-4 md:p-5">
        <DialogTitle className="pr-10 text-base">展牌透视校正</DialogTitle>
        <DialogDescription>依次点击文字区域的左上、右上、右下、左下四角，尽量贴近展牌。校正后重新识别，不修改原文件。</DialogDescription>
        <div className="grid shrink-0 gap-4 md:grid-cols-2">
            <section className="min-w-0"><p className="mb-2 text-sm">{points.length<4?`请选择${corners[points.length]}角（${points.length}/4）`:'四角已选，可调整拉伸并检查右侧预览'}</p>
                <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-lg bg-muted/40 p-2">
                    {source ? <button type="button" disabled={points.length===4} aria-label={`选择展牌${corners[points.length]||'四'}角`} className="relative inline-block max-w-full cursor-crosshair" onClick={event=>{if(event.detail===0)return;const box=event.currentTarget.getBoundingClientRect();setPoints(current=>[...current,{x:Math.max(0,Math.min(1,(event.clientX-box.left)/box.width)),y:Math.max(0,Math.min(1,(event.clientY-box.top)/box.height))}]);}}>
                        <img src={source} alt="选择展牌四角" className="block h-auto max-h-[52dvh] max-w-full" style={{filter:'brightness(2)'}} draggable={false}/>
                        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true"><polygon points={points.map(p=>`${p.x},${p.y}`).join(' ')} fill="#20b89a22" stroke="#20b89a" strokeWidth=".003"/>{points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r=".012" fill="#20b89a" stroke="white" strokeWidth=".003"/>)}</svg>
                    </button> : <p role="status" className="text-sm text-muted-foreground">正在解码清晰图片…</p>}
                </div><p className="mt-2 text-xs text-muted-foreground">可用图像 {sourceSize || '读取中'} · 选点预览已提亮。识别时从原始像素裁出选区，缩小截图无法补回丢失笔画。</p>
            </section>
            <section className="min-w-0"><p className="mb-2 text-sm">校正预览</p><div className="flex min-h-48 items-center justify-center rounded-lg bg-muted/40 p-2">{preview?<img src={preview} alt="透视校正预览" className="max-h-[52dvh] max-w-full" style={{filter:'brightness(2)'}}/>:<p role="status" className="text-sm text-muted-foreground">{working&&points.length===4?'正在校正…':'选完四角后显示预览'}</p>}</div></section>
        </div>
        <div className="flex flex-wrap items-center gap-3"><button className="ocr-button" disabled={!points.length} onClick={()=>setPoints(current=>current.slice(0,-1))}>撤销一角</button><button className="ocr-button" disabled={!points.length} onClick={()=>setPoints([])}>重新选点</button><label className="flex items-center gap-2 text-sm">恢复字高<input aria-label="恢复字高" type="range" min="1" max="4" step=".25" value={stretch} onChange={event=>setStretch(Number(event.target.value))}/><span className="tabular-nums">{stretch}×</span></label></div>
        <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">精确调整四角（位置百分比，也可使用键盘）</summary><div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4">{corners.map((corner,index)=><div key={corner}><span>{corner}</span><div className="mt-1 flex gap-2">{(['x','y'] as const).map(axis=><label key={axis} className="flex min-w-0 items-center gap-1">{axis.toUpperCase()}<input aria-label={`${corner}${axis.toUpperCase()}百分比`} className="w-full min-w-0 rounded border border-border bg-background p-1" type="number" min="0" max="100" step="0.1" value={Math.round((points[index]?.[axis]??wholeImage[index][axis])*1000)/10} onChange={event=>{const value=Number(event.target.value);if(!Number.isFinite(value))return;setPoints(current=>wholeImage.map((p,i)=>i===index?{...(current[i]||p),[axis]:Math.max(0,Math.min(1,value/100))}:current[i]||p));}}/></label>)}</div></div>)}</div></details>
        <p className="text-xs text-muted-foreground">字被压扁时提高字高；正常比例用 1×。预览提亮不改变识别像素，自动暗图增强仍按原设置执行。</p>
        {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><button className="ocr-button" onClick={close}>取消</button><button className="ocr-button ocr-button-primary" disabled={disabled||!preview||working||points.length!==4} onClick={()=>{if(result.current)apply(new File([result.current],'perspective-corrected.png',{type:'image/png'}));}}>校正并重新识别</button></div>
    </DialogContent></Dialog>;
}
