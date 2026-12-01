import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Copy, Download, ScanText, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { FILE_ACCEPT, validateFile, textBundle, type OcrItem } from './model';

const button = 'inline-flex items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed';
const statusLabel = { pending: '待识别', running: '识别中', done: '已完成', error: '失败' };
function OcrResultRow({ item, busy, available, update, retry, remove, copy, download }: {
    item: OcrItem; busy: boolean; available: boolean | null;
    update: (id: string, changes: Partial<OcrItem>) => void;
    retry: (layout?: 'auto' | 'horizontal' | 'vertical') => void; remove: () => void; copy: () => void; download: () => void;
}) {
    const [preview, setPreview] = useState('');
    const [previewFailed, setPreviewFailed] = useState(false);
    const [boxes, setBoxes] = useState(false);
    useEffect(() => {
        setPreviewFailed(false);
        if (item.preview) { setPreview(item.preview); return; }
        const url = URL.createObjectURL(item.file);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [item.file, item.preview]);
    return <li className="rounded-2xl border border-border p-4 md:p-5">
        <div className="mb-4 flex items-center gap-3">
            <h2 className="min-w-0 flex-1 break-all font-medium">{item.file.name}</h2>
            <span className="shrink-0 text-xs text-muted-foreground" role="status">{item.status === 'running' && item.progress ? item.progress : statusLabel[item.status]}</span>
            <button className="rounded p-2 hover:bg-accent disabled:opacity-40" disabled={busy} aria-label={`移除 ${item.file.name}`} onClick={remove}><X size={16} /></button>
        </div>
        <div className="grid gap-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)]">
            <div className="min-w-0">
                <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-xl bg-muted/50 p-2">
                    {preview && !previewFailed ? <div className="relative w-full max-w-sm"><img src={preview} alt={item.file.name} loading="lazy" className="block h-auto w-full rounded" onError={() => setPreviewFailed(true)} />
                        {boxes && item.preview && item.lines.length > 0 && <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">{item.lines.map((line, index) => <rect key={index} {...line.box} fill="rgba(59,130,246,.12)" stroke={line.confidence < .8 ? "#f59e0b" : "#3b82f6"} strokeWidth=".0015" />)}</svg>}
                    </div> : <p className="p-6 text-center text-xs text-muted-foreground">{item.status === 'error' ? '无法生成预览，可重试识别' : '识别后显示浏览器解码预览'}</p>}
                </div>
                <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span>{(item.file.size / 1024 / 1024).toFixed(1)} MB</span><label className="flex items-center gap-2"><input type="checkbox" checked={boxes} onChange={event => setBoxes(event.target.checked)} />显示文字位置</label></div>
            </div>
            <div className="flex min-w-0 flex-col">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="mr-auto text-sm text-muted-foreground">{item.layout === 'vertical' ? '竖排 · ' : ''}{item.lines.length} 行 · {item.text.length} 字符{item.elapsedMs !== undefined ? ` · ${(item.elapsedMs / 1000).toFixed(1)} 秒` : ''}</span>
                    <button className={button} disabled={!item.text} onClick={copy}><Copy size={14} />复制</button>
                    <button className={button} disabled={!item.text} onClick={download}><Download size={14} />TXT</button>
                    <button className={button} disabled={busy || available !== true} onClick={() => retry()}>重新识别</button>
                    <button className={button} disabled={busy || available !== true} onClick={() => retry('vertical')}>竖排识别</button>
                </div>
                <textarea aria-label={`${item.file.name} 的识别文字`} value={item.text} disabled={item.status === 'running'} onChange={event => update(item.id, { text: event.target.value })} placeholder={item.status === 'running' ? '正在浏览器中识别…' : item.status === 'pending' ? '已加入识别队列，结果会自动显示在这里。' : '可在此校对或补充文字。'} rows={Math.min(14, Math.max(6, item.text.split('\n').length + 1))} className="min-h-48 w-full flex-1 resize-y rounded-lg border border-border bg-background p-4 text-sm leading-7 focus:outline-none focus:ring-2 focus:ring-ring" />
                {item.lines.some(line => line.confidence < .8) && <p className="mt-3 text-xs text-muted-foreground">有低置信度文字，请重点核对；位置框以橙色标注。置信度不代表准确率。</p>}
                {item.error && <p role="alert" className="mt-3 text-sm text-destructive">{item.error}</p>}
                {item.status === 'done' && !item.text && <p className="mt-3 text-sm text-muted-foreground">没有识别到文字，请切换自动暗图增强后重试。</p>}
            </div>
        </div>
    </li>;
}

export default function OcrPage() {
    const [items, setItems] = useState<OcrItem[]>([]);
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
                    const data = await engine.recognizeBrowser(item.file, requestedLayout, enhance, message => update(item.id, { progress: message }));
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
    return <main className="mx-auto w-full max-w-7xl px-4 py-8 md:px-8"
        onDragOver={event => event.preventDefault()}
        onDrop={event => { event.preventDefault(); selectFiles(Array.from(event.dataTransfer.files)); }}
        onPaste={event => { const files = Array.from(event.clipboardData.files); if (files.length) { event.preventDefault(); selectFiles(files); } }}>

        <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft size={16} />应用库</Link>
        <header className="mb-8 mt-6"><h1 className="flex items-center gap-3 text-3xl font-semibold"><ScanText />图片文字提取</h1>
            <p className="mt-3 text-sm text-muted-foreground">批量提取照片、RAW 和截图中的中英文。图片仅在当前浏览器处理，无需本机服务；支持离线识别、逐张校对和统一导出。</p></header>
        {!available && <p role="alert" className="mb-5 rounded-lg border border-border bg-muted p-4 text-sm">当前浏览器不支持 WebAssembly 或 Web Worker，请使用支持这些功能的现代浏览器。</p>}
        <div className="mb-5 flex flex-wrap items-center gap-3 text-sm" role="status"><span>{offlineStatus}</span>{!offlineReady && <button className={button} disabled={offlinePreparing} onClick={() => void prepareOfflineCopy()}>{offlinePreparing ? '正在保存…' : '重试离线准备'}</button>}</div>
        <section aria-label="批量识别队列" className="mb-6 rounded-2xl border border-border p-5">
            <div className="flex flex-wrap items-center gap-3">
                <button className={button} onClick={() => input.current?.click()}><Upload size={16} />添加图片 / RAW</button>
                <input ref={input} type="file" multiple accept={FILE_ACCEPT} className="hidden" aria-label="选择识别图片" onChange={event => { selectFiles(Array.from(event.target.files || [])); event.target.value = ''; }} />
                <label className="flex items-center gap-2 text-sm">文字排版<select aria-label="文字排版" value={layout} disabled={busy} onChange={event => setLayout(event.target.value as 'auto' | 'horizontal' | 'vertical')} className="rounded-lg border border-border bg-background px-3 py-2"><option value="auto">自动</option><option value="horizontal">横排</option><option value="vertical">竖排（从右到左）</option></select></label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enhance} disabled={busy} onChange={event => setEnhance(event.target.checked)} />自动暗图增强</label>
                <button className={`${button} bg-primary text-primary-foreground hover:bg-primary hover:opacity-90`} disabled={!items.length || busy || available !== true} onClick={() => { setAutoRun(true); void recognize(remaining ? items.filter(item => item.status !== 'done') : items); }}><ScanText size={16} />{busy ? '正在批量识别…' : !items.length ? '开始批量识别' : remaining ? `开始识别（${remaining} 张）` : '重新识别全部'}</button>
                {busy && <button className={button} disabled={stopping} onClick={() => { stop.current = true; setAutoRun(false); setStopping(true); }}> {stopping ? '完成当前图片后停止…' : '停止队列'}</button>}
                {!busy && items.length > 0 && <button className={button} onClick={() => { setItems([]); setError(''); }}>清空列表</button>}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">导入后自动识别，处理中可继续添加。支持 JPG、PNG、HEIC、TIFF、WebP 等，以及 ARW、NEF、CR2/CR3、DNG、RAF、ORF、RW2 等 RAW。每张最大 256 MB；RAW 兼容性取决于浏览器解码器与设备内存；不依赖操作系统的 RAW 支持。</p>
            <p role="status" aria-live="polite" className="mt-3 text-sm">共 {items.length} 张 · 已完成 {completed} · 失败 {failed}{busy ? ' · 按顺序处理，失败后继续下一张' : ''}</p>
            {items.length > 0 && <div className="mt-4 flex flex-wrap gap-2"><button className={button} disabled={!completed || busy} onClick={() => void copy(textBundle(items))}>复制汇总</button><button className={button} disabled={!completed || busy} onClick={() => download(textBundle(items), '图片文字汇总.txt')}>汇总 TXT</button><button className={button} disabled={!completed || busy} onClick={() => void exportZip()}>逐图 TXT 打包 ZIP</button></div>}
        </section>
        {items.length ? <ul className="space-y-5" aria-label="图片与识别结果列表">{items.map(item => <OcrResultRow
            key={item.id} item={item} busy={busy} available={available} update={update}
            retry={mode => void recognize([item], mode || layout)} remove={() => remove(item.id)}
            copy={() => void copy(item.text)} download={() => download(item.text, `${item.file.name}.txt`)}
        />)}</ul> : <div className="rounded-2xl border border-dashed border-border px-6 py-16 text-center" tabIndex={0} aria-label="拖入或粘贴图片">
            <ScanText className="mx-auto mb-4 text-muted-foreground" size={36} />
            <p>拖入多张图片，自动识别并逐行展示图文</p>
            <p className="mt-2 text-sm text-muted-foreground">也可以粘贴截图，或点击“添加图片 / RAW”</p>
        </div>}
        {items.length > 0 && <p className="mt-5 text-xs text-muted-foreground">竖排按列从右到左、列内从上到下读取；漏识别时可点该图的“竖排识别”。采用 PP-OCRv5 检测及透视校正。文字可直接编辑，修改后的内容会用于复制和导出。专名、年代和标点建议对照原图校对。</p>}
        {error && <p role="alert" className="mt-5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{error}</p>}
    </main>;
}
