import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { appCatalog } from '@/app/catalog';
import './usage.css';

type Counts = Record<string, number | string>;
interface UsageData {
    totals: Counts;
    lastOpened: Record<string, string>;
    days: { date: string; counts: Counts }[];
    updatedAt: string;
}
const pages = [{ url: '/', label: '应用库首页' }, ...appCatalog];
const sum = (counts: Counts) => Object.values(counts).reduce<number>((total, count) => total + Number(count), 0);
const number = (value: number) => value.toLocaleString('zh-CN');
const timestamp = (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }) : '—';

export default function Usage() {
    const [data, setData] = useState<UsageData | null>(null);
    const [range, setRange] = useState('7');
    const [query, setQuery] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [refresh, setRefresh] = useState(0);
    useEffect(() => {
        const controller = new AbortController();
        setLoading(true);
        setError('');
        void (async () => {
            try {
                const response = await fetch('/api/usage', { signal: controller.signal, cache: 'no-store' });
                if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('当前预览没有统计接口，请在部署并配置存储后查看。');
                const body = await response.json();
                if (!response.ok) throw new Error(body.error || '统计加载失败');
                setData(body);
            } catch (reason) {
                if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : '统计加载失败');
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        })();
        return () => controller.abort();
    }, [refresh]);

    const rows = useMemo(() => {
        if (!data) return [];
        const counts: Counts = range === 'all' ? data.totals : {};
        if (range !== 'all') for (const day of data.days.slice(-Number(range))) {
            for (const [path, count] of Object.entries(day.counts)) counts[path] = Number(counts[path] || 0) + Number(count);
        }
        return pages.map(page => ({ ...page, count: Number(counts[page.url] || 0) }))
            .filter(page => `${page.label} ${page.url}`.toLowerCase().includes(query.toLowerCase()))
            .sort((a, b) => b.count - a.count);
    }, [data, range, query]);
    const trend = data?.days.slice(-14) || [];
    const peak = Math.max(1, ...trend.map(day => sum(day.counts)));
    return <main className="usage-page">
        <header className="usage-header">
            <div><Link className="usage-back" to="/"><ArrowLeft size={16} />应用库</Link><h1>使用统计</h1><p>全站页面打开情况 · 北京时间</p></div>
            <button type="button" className="usage-button" disabled={loading} onClick={() => setRefresh(value => value + 1)}><RefreshCw size={15} />{loading ? '加载中…' : '刷新'}</button>
        </header>
        <p className="usage-note">页面成功加载并停留至少 0.3 秒计一次，刷新、重新进入也计数；不代表独立访客人数。从接入统计后开始记录。</p>
        {error && <div className="usage-error" role="alert">{error}{data && '（下方保留上次成功加载的数据）'}</div>}
        {loading && !data && <p role="status">正在读取全站统计…</p>}
        {data && <>
            <section className="usage-summary" aria-label="打开次数概览">
                {[['今日打开', sum(data.days.at(-1)?.counts || {})], ['近 7 天', data.days.slice(-7).reduce((n, day) => n + sum(day.counts), 0)], ['近 30 天', data.days.reduce((n, day) => n + sum(day.counts), 0)], ['累计打开', sum(data.totals)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{number(Number(value))}</strong></div>)}
            </section>
            <section className="usage-trend" aria-labelledby="usage-trend-title">
                <h2 id="usage-trend-title">近 14 天</h2>
                <div className="usage-bars">{trend.map(day => {
                    const total = sum(day.counts);
                    return <div className="usage-day" key={day.date} title={`${day.date}：${total} 次`}><span>{number(total)}</span><div className="usage-bar-track"><div style={{ height: `${total / peak * 100}%` }} /></div><small>{day.date.slice(5)}</small></div>;
                })}</div>
            </section>
            <section aria-labelledby="usage-ranking-title">
                <div className="usage-controls"><h2 id="usage-ranking-title">应用排行</h2><div><label className="sr-only" htmlFor="usage-search">搜索应用</label><input id="usage-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索应用或路径" /><label className="sr-only" htmlFor="usage-range">统计范围</label><select id="usage-range" value={range} onChange={event => setRange(event.target.value)}><option value="1">今日</option><option value="7">近 7 天</option><option value="30">近 30 天</option><option value="all">累计</option></select></div></div>
                <div className="usage-table-wrap"><table><thead><tr><th scope="col">页面 / 应用</th><th scope="col">打开次数</th><th scope="col">最近打开</th></tr></thead><tbody>{rows.map(row => <tr key={row.url}><td><Link to={row.url}>{row.label}</Link><small>{row.url}</small></td><td>{number(row.count)}</td><td>{timestamp(data.lastOpened[row.url])}</td></tr>)}</tbody></table></div>
                {rows.length === 0 && <p className="usage-note">没有匹配的应用。</p>}
            </section>
            <p className="usage-note">更新于 {timestamp(data.updatedAt)}。统计页与首页也包含在打开次数中；未产生访问的应用显示为 0。</p>
        </>}
    </main>;
}
