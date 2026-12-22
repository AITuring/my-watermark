import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Check,ChevronDown,Loader2,Search,Plus,ExternalLink,X} from 'lucide-react';
import {Root as Dialog,Portal,Content,Close,Description as DialogDescription,Title as DialogTitle} from '@radix-ui/react-dialog';
import {
    DEFAULT_FONT_ID,
    FONT_PREVIEW_TEXT,
    ensureWatermarkFont,
    fontFamily,
    fontName,
    getAllWatermarkFonts,
    importWatermarkFont,
    missingFontCharacters,
    prepareWatermarkFontMetadata,
    restorePrivateFonts,
    subscribeFonts,
} from '../fonts/registry';
import {isPrivateFontServiceConfigured} from '../fonts/private-fonts';
import {FONT_GROUPS,fontGroup} from '../fonts/groups';

export default function WatermarkFontPicker({value=DEFAULT_FONT_ID,onChange,text,label='统一字体',scopeNote}:{value?:string;onChange:(id:string)=>void;text:string;label?:string;scopeNote?:string}){
    const [open,setOpen]=useState(false),[category,setCategory]=useState('全部'),[query,setQuery]=useState('');
    const [pending,setPending]=useState(''),[error,setError]=useState('');
    const input=useRef<HTMLInputElement>(null),sequence=useRef(0);
    const warmTimer=useRef<ReturnType<typeof setTimeout>>();
    const [gallery,setGallery]=useState<HTMLDivElement|null>(null);
    const all=useSyncExternalStore(subscribeFonts,getAllWatermarkFonts,getAllWatermarkFonts);
    const hasPrivateService=isPrivateFontServiceConfigured();
    const sample=text||'秋声赋卷 山川清远';
    const current=all.find(font=>font.id===value);
    const fonts=all.filter(font=>(category==='全部'||fontGroup(font)===category)&&`${font.name} ${font.category} ${font.tags}`.toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a,b)=>Number(b.id===DEFAULT_FONT_ID)-Number(a.id===DEFAULT_FONT_ID));
    const stopWarming=()=>{if(warmTimer.current)clearTimeout(warmTimer.current);};
    const warm=(id:string,delay=120)=>{
        stopWarming();
        warmTimer.current=setTimeout(()=>{void ensureWatermarkFont(id,sample).catch(()=>{});},delay);
    };
    const changeOpen=(next:boolean)=>{if(!next){stopWarming();sequence.current++;setPending('');}setOpen(next);};
    useEffect(()=>()=>{if(warmTimer.current)clearTimeout(warmTimer.current);},[]);
    useEffect(()=>{
        if(!hasPrivateService)return;
        void restorePrivateFonts();
    },[hasPrivateService]);
    useEffect(()=>{
        // Retry the extended catalog each time the picker opens if an earlier attempt failed.
        if(open&&hasPrivateService)void restorePrivateFonts();
    },[open,hasPrivateService]);
    useEffect(()=>{
        if(!open)return;
        let cancelled=false;
        const request=sequence.current;
        void ensureWatermarkFont(value,sample).catch(reason=>{if(!cancelled&&request===sequence.current)setError(reason instanceof Error?reason.message:'字体加载失败');});
        return()=>{cancelled=true;};
    },[open,value,sample]);
    useEffect(()=>{
        if(!open||!gallery)return;
        const images=gallery.querySelectorAll<HTMLImageElement>('img[data-preview-src]');
        const load=(image:HTMLImageElement)=>{
            if(!image.dataset.previewSrc)return;
            image.src=image.dataset.previewSrc;
            delete image.dataset.previewSrc;
            const id=image.closest<HTMLElement>('[data-font-id]')?.dataset.fontId;
            if(id)void prepareWatermarkFontMetadata(id).catch(()=>{});
        };
        if(!('IntersectionObserver' in window)){images.forEach(load);return;}
        // Native lazy images may preload thousands of pixels beyond a modal's viewport.
        const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
            if(entry.isIntersecting){load(entry.target as HTMLImageElement);observer.unobserve(entry.target);}
        }),{root:gallery,rootMargin:'80px 0px'});
        images.forEach(image=>observer.observe(image));
        return()=>observer.disconnect();
    },[open,category,query,all,value,gallery]);
    const choose=async(id:string)=>{
        stopWarming();
        const request=++sequence.current;setPending(id);setError('');
        try{
            await ensureWatermarkFont(id,sample);if(request!==sequence.current)return;
            onChange(id);const missing=missingFontCharacters(id,sample);
            if(missing)setError(`缺少「${missing}」，这些字会由系统宋体补齐。`);
        }catch(reason){if(request===sequence.current)setError(reason instanceof Error?reason.message:'字体加载失败');}
        finally{if(request===sequence.current)setPending('');}
    };
    return <div className="wm-font-field">
        <span className="wm-label">{label}{scopeNote && <span className="wm-scope-all">{scopeNote}</span>}</span>
        <button type="button" className="wm-font-trigger" onClick={()=>{setError('');setOpen(true);}} aria-label={`选择${label}`}>
            <span className="wm-font-glyph" style={{fontFamily:fontFamily(value)}}>永</span><span className="min-w-0 flex-1 truncate text-left">{fontName(value)}</span><ChevronDown size={14}/>
        </button>
        <Dialog modal={false} open={open} onOpenChange={changeOpen}>
            <Portal><Content className="wm-font-dialog wm-font-dialog-compact wm-font-preview-panel" onInteractOutside={event=>event.preventDefault()}>
                <Close className="wm-font-panel-close" aria-label="关闭字体选择"><X size={16}/></Close>
                <div className="wm-font-heading"><div><DialogTitle>字体</DialogTitle><DialogDescription className="sr-only">搜索字体或作者，点击字体即可应用。</DialogDescription></div>
                    <div className="wm-font-heading-actions">
                        <button type="button" className="wm-font-import" onClick={()=>input.current?.click()}><Plus size={13}/>导入字体</button>
                    </div>
                </div>
                <input ref={input} type="file" accept=".ttf,.otf,.woff,.woff2" className="hidden" aria-label="导入本地字体" onChange={async event=>{
                    const file=event.target.files?.[0];if(!file)return;
                    const request=++sequence.current;setError('');setPending('import');
                    try{const font=await importWatermarkFont(file);if(request!==sequence.current)return;setCategory('全部');setQuery('');onChange(font.id);}
                    catch(reason){if(request===sequence.current)setError(reason instanceof Error?reason.message:'导入失败');}
                    finally{if(request===sequence.current)setPending('');event.target.value='';}
                }}/>
                <label className="wm-font-search"><Search size={15}/><input aria-label="搜索字体或书法家" value={query} onChange={event=>setQuery(event.target.value)} placeholder="搜索字体 / 书法家"/></label>
                <div className="wm-font-categories" aria-label="字体分类">{FONT_GROUPS.map(group=><button key={group} type="button" aria-pressed={category===group} onClick={()=>setCategory(group)}>{group}</button>)}</div>
                <div ref={setGallery} className="wm-font-results"><div className="wm-font-grid">
                    {fonts.map(font=><button type="button" className={`wm-font-card wm-font-choice ${font.id===value?'is-selected':''}`} key={font.id} data-font-id={font.id} aria-pressed={font.id===value} aria-busy={pending===font.id} aria-label={`使用${font.name}`} title={font.name} onPointerEnter={()=>warm(font.id)} onPointerLeave={stopWarming} onFocus={()=>warm(font.id,0)} onPointerDown={()=>warm(font.id,0)} onClick={()=>void choose(font.id)}>
                        <span className="wm-font-card-heading"><strong className="flex items-center gap-1.5 min-w-0"><span className="truncate">{font.name}</span>{font.private&&<span className="wm-font-private-badge">扩展</span>}</strong>{pending===font.id?<Loader2 size={14} className="animate-spin"/>:font.id===value?<Check size={14}/>:null}</span>
                        {!font.localSource&&!font.id.startsWith('imported-')?(
                            <span className="wm-font-image-sample"><img data-preview-src={font.private&&font.previewUrl?font.previewUrl:`/fonts/watermark/preview-${font.id}.png`} crossOrigin={font.private&&font.previewUrl?'anonymous':undefined} alt="字体真实字形预览" width={180} height={55} decoding="async"/></span>
                        ):<span className="wm-font-sample" style={{fontFamily:fontFamily(font.id)}}>{FONT_PREVIEW_TEXT}</span>}
                    </button>)}
                </div>{!fonts.length&&<p className="wm-help py-6 text-center">没有匹配字体，可换个关键词或导入字体。</p>}</div>
                <div className="wm-font-footer"><span role="status" className={error?'text-amber-600 dark:text-amber-300':'wm-help'}>{error||(pending?`正在加载${pending==='import'?'字体':`「${fontName(pending)}」`}…`:'点击即预览')}</span>{current?.source&&<a className="wm-font-source" href={current.source} target="_blank" rel="noreferrer">来源与许可<ExternalLink size={10}/></a>}</div>
            </Content></Portal>
        </Dialog>
    </div>;
}
