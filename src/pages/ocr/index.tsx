import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Copy, Download, ScanText, Upload, X, CheckCircle2, Loader2, ShieldCheck, ZoomIn } from 'lucide-react';
import { toast } from 'sonner';
import './ocr.css';
import ScanIllustration from './scan-illustration';
import { FILE_ACCEPT, validateFile, textBundle, type OcrItem } from './model';

const PerspectiveDialog = lazy(() => import('./perspective-dialog'));
const ReviewDialog = lazy(() => import('./review-dialog'));
const button = 'ocr-button';
const statusLabel = { pending: '待识别', running: '识别中', done: '已完成', error: '失败' };
export function OcrResultRow({ item, busy, available, update, retry, remove, copy, download }: {
    item: OcrItem; busy: boolean; available: boolean | null;
    update: (id: string, changes: Partial<OcrItem>) => void;
    retry: (layout?: 'auto' | 'horizontal' | 'vertical', sourceFile?: File | null) => void; remove: () => void; copy: () => void; download: () => void;
}) {
    const [preview, setPreview] = useState('');
    const [previewFailed, setPreviewFailed] = useState(false);
    const [aspect, setAspect] = useState(1);
    const [boxes, setBoxes] = useState(false);
    const [reviewing, setReviewing] = useState(false);
    const [correcting, setCorrecting] = useState(false);
    const previewButton = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        setPreviewFailed(false);
        if (item.preview) { setPreview(item.preview); return; }
        const url = URL.createObjectURL(item.file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [item.file, item.preview]);
    return <li className="ocr-result-card">
        <div className="ocr-result-heading">
            <h2 className="min-w-0 flex-1 truncate font-medium" title={item.file.name}>{item.file.name}</h2>
            <span className={`ocr-status ocr-status-${item.status}`} role="status">{item.status==='done' ? <CheckCircle2 size={13}/> : item.status==='running' ? <Loader2 size={13} className="animate-spin motion-reduce:animate-none"/> : null}{item.status === 'running' && item.progress ? item.progress : statusLabel[item.status]}</span>
            <button className="rounded p-2 hover:bg-accent disabled:opacity-40" disabled={busy} aria-label={`移除 ${item.file.name}`} onClick={remove}><X size={16} /></button>
        </div>
        <div className="ocr-item-actions">
            <span className="mr-auto text-sm text-muted-foreground">{item.layout === 'vertical' ? '竖排 · ' : ''}{item.sourceFile ? '已透视校正 · ' : ''}{item.lines.length} 行 · {item.text.length} 字符{item.elapsedMs !== undefined ? ` · ${(item.elapsedMs / 1000).toFixed(1)} 秒` : ''}</span>
            <button className={button} disabled={!item.text} onClick={copy}><Copy size={14} />复制</button>
            <button className={button} disabled={!item.text} onClick={download}><Download size={14} />TXT</button>
            <button className={button} disabled={busy || available !== true} onClick={() => retry()}>重新识别</button>
            <button className={button} disabled={busy || available !== true} onClick={() => retry('vertical')}>竖排识别</button>
            <button className={button} disabled={busy || available !== true} onClick={()=>setCorrecting(true)}>透视校正</button>
            {item.sourceFile && <button className={button} disabled={busy} onClick={()=>{update(item.id,{sourceFile:undefined});retry(undefined,null);}}>恢复原图识别</button>}
        </div>
        <div className="ocr-result-grid">
            <div className="min-w-0">
                <div className={`ocr-image-stage ${item.status==='running' ? 'is-scanning' : ''}`}>
                    {preview && !previewFailed ? <button ref={previewButton} style={{maxWidth:480*aspect}} type="button" aria-label={`放大并校正 ${item.file.name}`} title="点击放大，对照校正" onClick={()=>setReviewing(true)} className="relative block w-full cursor-zoom-in rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><img src={preview} alt={item.file.name} loading="lazy" onLoad={event=>setAspect(event.currentTarget.naturalWidth/event.currentTarget.naturalHeight)} className="block h-auto w-full rounded" onError={() => setPreviewFailed(true)} />
                        {boxes && item.preview && item.lines.length > 0 && <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">{item.lines.map((line, index) => <rect key={index} {...line.box} fill="rgba(59,130,246,.12)" stroke={line.confidence < .8 ? "#f59e0b" : "#3b82f6"} strokeWidth=".0015" />)}</svg>}
                        <span className="ocr-zoom-hint"><ZoomIn size={14}/>放大校对</span>
                    </button> : <p className="p-6 text-center text-xs text-muted-foreground">{item.status === 'error' ? '无法生成预览，可重试识别' : '识别后显示浏览器解码预览'}</p>}
                    {item.status==='running' && <span className="ocr-image-scan" aria-hidden="true"/>}
                </div>
            </div>
            <div className="ocr-editor-pane">
                <textarea aria-label={`${item.file.name} 的识别文字`} value={item.text} disabled={item.status === 'running'} onChange={event => update(item.id, { text: event.target.value })} placeholder={item.status === 'running' ? '正在浏览器中识别…' : item.status === 'pending' ? '已加入识别队列，结果会自动显示在这里。' : '可在此校对或补充文字。'} rows={Math.min(14, Math.max(6, item.text.split('\n').length + 1))} className="ocr-result-text" />
            </div>
        </div>
        <div className="ocr-item-footer">
            <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span>{(item.file.size / 1024 / 1024).toFixed(1)} MB</span><label className="flex items-center gap-2"><input type="checkbox" checked={boxes} onChange={event => setBoxes(event.target.checked)} />显示文字位置</label></div>
            <div>
                {item.lines.some(line => line.confidence < .8) && <p className="mt-3 text-xs text-muted-foreground">有低置信度文字，请重点核对；位置框以橙色标注。置信度不代表准确率。</p>}
                {item.error && <p role="alert" className="mt-3 text-sm text-destructive">{item.error}</p>}
                {item.status === 'done' && !item.text && <p className="mt-3 text-sm text-muted-foreground">没有识别到文字，请切换自动暗图增强后重试。</p>}
            </div>
        </div>
        {correcting && <Suspense fallback={<p role="status">正在打开透视校正…</p>}><PerspectiveDialog file={item.file} disabled={busy} close={()=>setCorrecting(false)} apply={sourceFile=>{setCorrecting(false);update(item.id,{sourceFile});retry(undefined,sourceFile);}}/></Suspense>}
        {reviewing && <Suspense fallback={<p role="status">正在打开校对视图…</p>}><ReviewDialog item={item} preview={preview} close={()=>{setReviewing(false);previewButton.current?.focus();}} update={text=>update(item.id,{text})}/></Suspense>}
    </li>;
}

export default function OcrPage() {
    const [items, setItems] = useState<OcrItem[]>([]);
    const [dragging, setDragging] = useState(false);
    const dragDepth = useRef(0);
    const [enhance, setEnhance] = useState(true);
    const [layout, setLayout] = useState<'auto' | 'horizontal' | 'vertical'>('auto');
    const [busy, setBusy] = useState(false);
    const [stopping, setStopping] = useState(false);
    const [autoRun, setAutoRun] = useState(true);
    const available = typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined';
    const [offlineStatus, setOfflineStatus] = useState('正在准备离线副本…');
    const [offlineReady, setOfflineReady] = useState(false);
    const [offlinePreparing, setOfflinePreparing] = useState(false);
    const [error, setError] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const dispose = useRef<(() => Promise<void>) | null>(null);
    const stop = useRef(false);
    const mounted = useRef(true);
    const running = useRef(false);
    const offlineAbort = useRef<AbortController | null>(null);
    const completed = items.filter(item => item.status === 'done').length;
    const failed = items.filter(item => item.status === 'error').length;
    const remaining = items.filter(item => item.status === 'pending' || item.status === 'error').length;
    const prepareOfflineCopy = useCallback(async () => {
        offlineAbort.current?.abort();
        const controller = new AbortController();
        offlineAbort.current = controller;
        setOfflinePreparing(true);
        try {
            const { prepareOffline } = await import('./offline');
            await prepareOffline(message => { if (mounted.current && !controller.signal.aborted) setOfflineStatus(message); }, controller.signal);
            if (mounted.current && !controller.signal.aborted) { setOfflineReady(true); setOfflineStatus('离线可用 · 网页、模型和 RAW 解码器已完整保存'); }
        } catch (cause) {
            if (controller.signal.aborted) return;
            if (mounted.current) { setOfflineReady(false); setOfflineStatus(cause instanceof Error ? cause.message : '离线副本未保存完整，请联网重试。'); }
        } finally { if (mounted.current && offlineAbort.current === controller) { offlineAbort.current = null; setOfflinePreparing(false); } }
    }, []);
    useEffect(() => {
        mounted.current = true;
        void prepareOfflineCopy();
        return () => { mounted.current = false; stop.current = true; offlineAbort.current?.abort(); offlineAbort.current = null; void dispose.current?.(); };
    }, [prepareOfflineCopy]);
    function selectFiles(files: File[]) {
        if (!files.length) return;
        const accepted: OcrItem[] = [];
        const rejected: string[] = [];
        for (const next of files) {
            const reason = validateFile(next);
            if (reason) { rejected.push(`${next.name}：${reason}`); continue; }
            accepted.push({ id: crypto.randomUUID(), file: next, status: 'pending', text: '', lines: [] });
        }
        setItems(current => [...current, ...accepted]);
        if (accepted.length) {
            setAutoRun(true);
        }
        setError(rejected.length ? `${rejected.length} 个文件未导入：${rejected.slice(0, 5).join('；')}` : '');
    }
    const update = useCallback((id: string, changes: Partial<OcrItem>) => {
        if (mounted.current) setItems(current => current.map(item => item.id === id ? { ...item, ...changes } : item));
    }, []);
    const recognize = useCallback(async (queue: OcrItem[], requestedLayout = layout) => {
        if (!queue.length || running.current) return;
        running.current = true; setBusy(true); setStopping(false); stop.current = false;
        try {
            // One image at a time bounds native decoding memory and lets failed files continue independently.
            for (const item of queue) {
                if (stop.current || !mounted.current) break;
                update(item.id, { status: 'running', error: undefined });
                try {
                    const engine = await import('./browser-engine');
                    if (!mounted.current) break;
                    dispose.current = engine.disposeBrowserEngine;
                    const data = await engine.recognizeBrowser(item.sourceFile||item.file, requestedLayout, enhance, message => update(item.id, { progress: message }),Boolean(item.sourceFile));
                    update(item.id, { text: data.text, lines: data.lines, preview: data.preview, layout: data.layout, status: 'done', error: undefined, progress: undefined, elapsedMs: data.elapsedMs, engine: data.engine });
                } catch (cause) {
                    if (!mounted.current) break;
                    update(item.id, { status: 'error', error: cause instanceof Error ? cause.message : '识别失败，请重试。' });
                }
            }
        } finally {
            running.current = false;
            if (mounted.current) { setBusy(false); setStopping(false); }
        }
    }, [enhance, layout, update]);
    // Only pending files start automatically; failures remain available for explicit retry.
    useEffect(() => {
        if (available !== true || busy || !autoRun) return;
        const pending = items.filter(item => item.status === 'pending');
        if (pending.length) void recognize(pending);
    }, [available, busy, autoRun, items, recognize]);
    async function copy(value: string) {
        try { await navigator.clipboard.writeText(value); toast.success('文字已复制'); }
        catch { setError('复制失败，请在结果框中选择文字后手动复制。'); }
    }
    function save(value: Blob, name: string) {
        const url = URL.createObjectURL(value);
        const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    function download(value: string, name: string) { save(new Blob(['\uFEFF', value], { type: 'text/plain;charset=utf-8' }), name); }
    async function exportZip() {
        try {
            const { default: JSZip } = await import('jszip');
            const zip = new JSZip();
            items.forEach((item, index) => {
                if (item.status === 'done') zip.file(`${String(index + 1).padStart(3, '0')}_${item.file.name}.txt`, `\uFEFF${item.text}`);
            });
            zip.file('识别汇总.txt', `\uFEFF${textBundle(items)}`);
            save(await zip.generateAsync({ type: 'blob' }), '图片文字提取.zip');
        } catch { setError('打包失败，请尝试下载汇总 TXT。'); }
    }
    function remove(id: string) {
        if (running.current) return;
        setItems(current => current.filter(item => item.id !== id));
    }
    return <main className={`ocr-page ${dragging ? 'is-dragging' : ''}`}
        onDragEnter={event=>{if(event.dataTransfer.types.includes('Files')){dragDepth.current++;setDragging(true);}}}
        onDragLeave={()=>{dragDepth.current=Math.max(0,dragDepth.current-1);if(!dragDepth.current)setDragging(false);}}
        onDragOver={event => event.preventDefault()}
        onDrop={event => { event.preventDefault(); dragDepth.current=0;setDragging(false);selectFiles(Array.from(event.dataTransfer.files)); }}
        onPaste={event => { const files = Array.from(event.clipboardData.files); if (files.length) { event.preventDefault(); selectFiles(files); } }}>

        <nav className="ocr-nav"><Link to="/" className="inline-flex items-center gap-2"><ArrowLeft size={15}/>应用库</Link><span className="inline-flex items-center gap-1.5"><ShieldCheck size={14}/>浏览器本地处理</span></nav>
        <header className="ocr-header">
            <div className="flex items-center gap-4"><span className="ocr-app-icon"><ScanText size={26}/></span><div><h1>图片文字提取</h1><p>把照片里的文字，变成可编辑的内容。</p></div></div>
            <div className={`ocr-offline ${offlineReady ? 'is-ready' : ''}`} role="status">
                {offlineReady ? <CheckCircle2 size={14}/> : offlinePreparing ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none"/> : <ShieldCheck size={14}/>}
                <span title={offlineStatus}>{offlineReady ? '已就绪 · 支持离线' : offlinePreparing ? '正在准备离线副本…' : '离线副本未保存'}</span>
                {!offlineReady && !offlinePreparing && <button onClick={()=>void prepareOfflineCopy()}>重试</button>}
            </div>
        </header>
        {!available && <p role="alert" className="mb-5 rounded-lg border border-border bg-muted p-4 text-sm">当前浏览器不支持 WebAssembly 或 Web Worker，请使用现代浏览器。</p>}
        <section aria-label="批量识别队列" className="ocr-toolbar">
            <div className="flex flex-wrap items-center gap-3">
                <button className={`${button} ocr-button-primary`} onClick={() => input.current?.click()}><Upload size={16} />添加图片 / RAW</button>
                <input ref={input} type="file" multiple accept={FILE_ACCEPT} className="hidden" aria-label="选择识别图片" onChange={event => { selectFiles(Array.from(event.target.files || [])); event.target.value = ''; }} />
                <label className="flex items-center gap-2 text-sm">文字排版<select aria-label="文字排版" value={layout} disabled={busy} onChange={event => setLayout(event.target.value as 'auto' | 'horizontal' | 'vertical')} className="ocr-select"><option value="auto">自动</option><option value="horizontal">横排</option><option value="vertical">竖排（从右到左）</option></select></label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enhance} disabled={busy} onChange={event => setEnhance(event.target.checked)} />自动暗图增强</label>
                {items.length>0 && <button className={button} disabled={!items.length || busy || available !== true} onClick={() => { setAutoRun(true); void recognize(remaining ? items.filter(item => item.status !== 'done') : items); }}><ScanText size={16} />{busy ? '正在批量识别…' : !items.length ? '开始批量识别' : remaining ? `开始识别（${remaining} 张）` : '重新识别全部'}</button>}
                {busy && <button className={button} disabled={stopping} onClick={() => { stop.current = true; setAutoRun(false); setStopping(true); }}> {stopping ? '完成当前图片后停止…' : '停止队列'}</button>}
                {!busy && items.length > 0 && <button className={button} onClick={() => { setItems([]); setError(''); }}>清空列表</button>}
            </div>
            <div className="ocr-toolbar-footer">
                <p role="status" aria-live="polite" className="ocr-queue-summary">{items.length ? <>共 {items.length} 张<span>·</span>已完成 {completed}{failed>0 && <><span>·</span>失败 {failed}</>}</> : '导入即识别 · 支持拖拽和粘贴'}</p>
                {items.length>0 && <div className="ocr-export-actions"><button className={button} disabled={!completed || busy} onClick={()=>void copy(textBundle(items))}><Copy size={13}/>复制汇总</button><button className={button} disabled={!completed || busy} onClick={()=>download(textBundle(items),'图片文字汇总.txt')}>汇总 TXT</button><button className={button} disabled={!completed || busy} onClick={()=>void exportZip()}>打包 ZIP</button></div>}
                <details className="ocr-format-details"><summary>格式与限制</summary><p>JPG、PNG、HEIC、TIFF、WebP 等，以及 ARW、NEF、CR2/CR3、DNG、RAF、ORF、RW2 等 RAW。每张最大 256 MB，RAW 兼容性取决于解码器与设备内存。</p></details>
            </div>
        </section>
        {items.length ? <ul className="space-y-5" aria-label="图片与识别结果列表">{items.map(item => <OcrResultRow
            key={item.id} item={item} busy={busy} available={available} update={update}
            retry={(mode,sourceFile) => void recognize([{...item,sourceFile:sourceFile===undefined?item.sourceFile:sourceFile||undefined}], mode || layout)} remove={() => remove(item.id)}
            copy={() => void copy(item.text)} download={() => download(item.text, `${item.file.name}.txt`)}
        />)}</ul> : <button type="button" className="ocr-dropzone" onClick={()=>input.current?.click()} aria-label="拖入或粘贴图片">
            <ScanIllustration/>
            <strong>{dragging ? '松开，让文字浮现' : '拖入图片，开始提取文字'}</strong>
            <span>点击选择文件，或直接粘贴截图</span>
            <span className="ocr-format-tags"><span>批量图片</span><span>相机 RAW</span><span>横排 / 竖排</span></span>
        </button>}
        {items.length > 0 && <p className="mt-5 text-xs text-muted-foreground">竖排按列从右到左、列内从上到下读取；漏识别时可点该图的“竖排识别”。采用 PP-OCRv5 检测及透视校正。文字可直接编辑，修改后的内容会用于复制和导出。专名、年代和标点建议对照原图校对。</p>}
        {error && <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</p>}
    </main>;
}
