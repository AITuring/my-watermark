import { useContext, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
    ArrowLeft,
    ArrowUpRight,
    BookOpen,
    Building2,
    Camera,
    Compass,
    ExternalLink,
    Heart,
    Images,
    MoonStar,
    RotateCcw,
    Search,
    Sparkles,
    SunMedium,
    X,
} from "lucide-react";
import { ThemeContext } from "@/context";
import RelicDetailModal from "./RelicDetailModal";
import {
    DEFAULT_FILTERS,
    SECTION_META,
    computeRelicFacets,
    filterAndSortRelics,
    getCardAspectRatio,
    getCoverImage,
    getCuratorAvatarUrl,
    getPrimaryMuseum,
    getRelicFullUrl,
    getRelicThumbUrl,
    isDefaultFilterState,
} from "./model";
import type { RelicEntry, RelicFilters, RelicSection, RelicSortKey } from "./types";
import { useRelicsCatalog } from "./useRelicsCatalog";
import "./relics.css";

const PAGE_BATCH_SIZE = 36;

const SECTION_TABS: Array<{ key: "all" | RelicSection; label: string }> = [
    { key: "all", label: "全部图录" },
    { key: "artifact", label: "文物单品" },
    { key: "exhibition", label: "观展手记" },
    { key: "heritage", label: "访古行迹" },
];

export default function RelicsPage() {
    const { isDark, toggleTheme } = useContext(ThemeContext);
    const { catalog, loading, error, reload } = useRelicsCatalog();
    const [searchParams, setSearchParams] = useSearchParams();
    const [filters, setFilters] = useState<RelicFilters>(DEFAULT_FILTERS);
    const [visibleLimit, setVisibleLimit] = useState(PAGE_BATCH_SIZE);
    const [showMuseumAtlas, setShowMuseumAtlas] = useState(false);

    const activeEntryId = searchParams.get("id") || "";

    useEffect(() => {
        const prevTitle = document.title;
        document.title = "寻古藏珍 · 笑谈间气吐霓虹文物与观展图录";
        return () => {
            document.title = prevTitle;
        };
    }, []);

    // If catalog has zero locally-ready images (e.g. fresh checkout before media sync),
    // automatically show the full archive instead of an empty gallery.
    useEffect(() => {
        if (catalog && catalog.summary.readyEntries === 0 && filters.onlyReady) {
            setFilters((prev) => ({ ...prev, onlyReady: false }));
        }
    }, [catalog, filters.onlyReady]);

    // Reset pagination when filters change
    useEffect(() => {
        setVisibleLimit(PAGE_BATCH_SIZE);
    }, [filters]);

    const entries = useMemo(() => catalog?.entries ?? [], [catalog]);

    // Facets computed over the current readiness scope so counts stay truthful
    const scopeEntries = useMemo(() => {
        if (!filters.onlyReady) return entries;
        return entries.filter((e) => e.readyImageCount > 0);
    }, [entries, filters.onlyReady]);

    const facets = useMemo(() => computeRelicFacets(scopeEntries), [scopeEntries]);
    const allMuseumFacets = useMemo(() => computeRelicFacets(entries).museums, [entries]);

    const sectionCounts = useMemo(() => {
        const counts = { all: scopeEntries.length, artifact: 0, exhibition: 0, heritage: 0 };
        for (const e of scopeEntries) {
            counts[e.section] += 1;
        }
        return counts;
    }, [scopeEntries]);

    const filteredEntries = useMemo(
        () => filterAndSortRelics(entries, filters),
        [entries, filters]
    );

    const showFeaturedLead = useMemo(() => {
        if (!isDefaultFilterState(filters)) return false;
        const first = filteredEntries[0];
        return Boolean(first && first.readyImageCount > 0);
    }, [filteredEntries, filters]);

    const featuredEntry = showFeaturedLead ? filteredEntries[0] : null;
    const gridEntries = useMemo(
        () => (featuredEntry ? filteredEntries.slice(1) : filteredEntries),
        [featuredEntry, filteredEntries]
    );

    const visibleGridEntries = useMemo(
        () => gridEntries.slice(0, visibleLimit),
        [gridEntries, visibleLimit]
    );

    const activeEntry = useMemo(
        () => (activeEntryId ? entries.find((e) => e.id === activeEntryId) || null : null),
        [activeEntryId, entries]
    );

    const activeIndexInFiltered = useMemo(
        () => (activeEntry ? filteredEntries.findIndex((e) => e.id === activeEntry.id) : -1),
        [activeEntry, filteredEntries]
    );

    const openEntry = (id: string) => {
        const next = new URLSearchParams(searchParams);
        next.set("id", id);
        setSearchParams(next, { replace: false });
    };

    const closeEntry = () => {
        const next = new URLSearchParams(searchParams);
        next.delete("id");
        setSearchParams(next, { replace: true });
    };

    const updateFilter = <K extends keyof RelicFilters>(key: K, value: RelicFilters[K]) => {
        setFilters((prev) => ({ ...prev, [key]: value }));
    };

    const resetFilters = () => {
        setFilters((prev) => ({ ...DEFAULT_FILTERS, onlyReady: prev.onlyReady }));
    };

    const hasActiveChips =
        filters.query.trim() !== "" ||
        filters.dynasty !== "all" ||
        filters.category !== "all" ||
        filters.museum !== "all" ||
        filters.year !== "all" ||
        filters.onlyForbidden;

    const curatorAvatarUrl = catalog?.curator.avatar ? getCuratorAvatarUrl(catalog.curator.avatar) : "";

    return (
        <div className="rl-page">
            <div className="rl-shell">
                {/* Editorial Masthead */}
                <header className="rl-masthead">
                    <div className="rl-masthead-left">
                        <div className="rl-top-crumbs">
                            <Link to="/" className="rl-crumb-link">
                                <ArrowLeft size={13} />
                                应用库
                            </Link>
                            <span className="rl-crumb-sep">/</span>
                            <span className="rl-crumb-current">寻古藏珍</span>
                        </div>

                        <div className="rl-brand-row">
                            <span className="rl-seal" aria-hidden="true">藏</span>
                            <div>
                                <h1 className="rl-title">寻古藏珍</h1>
                                <p className="rl-subtitle">
                                    {catalog ? (
                                        <>
                                            <span className="rl-curator-inline">
                                                {curatorAvatarUrl && (
                                                    <img
                                                        src={curatorAvatarUrl}
                                                        alt={catalog.curator.name}
                                                        className="rl-curator-avatar"
                                                    />
                                                )}
                                                <strong>{catalog.curator.name.replace(/·+$/, "")}</strong>
                                            </span>
                                            <span className="rl-dot">·</span>
                                            <span>{catalog.curator.bio}</span>
                                        </>
                                    ) : (
                                        "个人博物馆文物摄影、观展手记与访古行迹图录"
                                    )}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="rl-masthead-right">
                        {catalog && (
                            <div className="rl-ledger rl-num" aria-label="馆藏档案统计">
                                <div className="rl-ledger-item">
                                    <span className="rl-ledger-val">{catalog.summary.totalEntries.toLocaleString()}</span>
                                    <span className="rl-ledger-label">篇图录</span>
                                </div>
                                <div className="rl-ledger-divider" />
                                <div className="rl-ledger-item">
                                    <span className="rl-ledger-val">{catalog.summary.totalImages.toLocaleString()}</span>
                                    <span className="rl-ledger-label">幅影像</span>
                                </div>
                                <div className="rl-ledger-divider" />
                                <div className="rl-ledger-item">
                                    <span className="rl-ledger-val">{allMuseumFacets.length}+</span>
                                    <span className="rl-ledger-label">馆藏地</span>
                                </div>
                            </div>
                        )}
                        <div className="rl-masthead-tools">
                            {catalog && (
                                <a
                                    href={catalog.curator.weiboHome}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rl-weibo-link"
                                    title="访问原微博主页"
                                >
                                    <span>微博主页</span>
                                    <ExternalLink size={13} />
                                </a>
                            )}
                            <button
                                type="button"
                                className="rl-theme-btn"
                                onClick={toggleTheme}
                                aria-label={isDark ? "切换宣纸浅色模式" : "切换展柜深色模式"}
                                title={isDark ? "切换宣纸浅色模式" : "切换展柜深色模式"}
                            >
                                {isDark ? <SunMedium size={14} /> : <MoonStar size={14} />}
                                <span>{isDark ? "浅色宣纸" : "深色展柜"}</span>
                            </button>
                        </div>
                    </div>
                </header>

                {/* Chapter Navigation + Scope Toggle */}
                <nav className="rl-chapters" aria-label="图录分区">
                    <div className="rl-chapter-tabs" role="tablist">
                        {SECTION_TABS.map((tab) => {
                            const active = filters.section === tab.key;
                            return (
                                <button
                                    key={tab.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    className={`rl-chapter-tab${active ? " is-active" : ""}`}
                                    onClick={() => updateFilter("section", tab.key)}
                                >
                                    <span>{tab.label}</span>
                                    <span className="rl-chapter-count rl-num">
                                        {sectionCounts[tab.key]}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    {catalog && catalog.summary.readyEntries > 0 && catalog.summary.readyEntries < catalog.summary.totalEntries && (
                        <div className="rl-scope-switch" role="group" aria-label="图录浏览模式">
                            <button
                                type="button"
                                className={`rl-scope-btn${filters.onlyReady ? " is-active" : ""}`}
                                onClick={() => updateFilter("onlyReady", true)}
                            >
                                <Camera size={13} />
                                <span>高清展廊</span>
                                <em className="rl-num">{catalog.summary.readyEntries}</em>
                            </button>
                            <button
                                type="button"
                                className={`rl-scope-btn${!filters.onlyReady ? " is-active" : ""}`}
                                onClick={() => updateFilter("onlyReady", false)}
                            >
                                <BookOpen size={13} />
                                <span>全量档案</span>
                                <em className="rl-num">{catalog.summary.totalEntries}</em>
                            </button>
                        </div>
                    )}
                </nav>

                {/* Filter Ribbon */}
                <section className="rl-controls" aria-label="检索与筛选">
                    <div className="rl-search-box">
                        <Search size={15} className="rl-search-icon" />
                        <input
                            type="search"
                            value={filters.query}
                            onChange={(e) => updateFilter("query", e.target.value)}
                            placeholder="检索文物名、朝代、博物馆、出土地、题跋或特展…"
                            aria-label="检索图录"
                        />
                        {filters.query && (
                            <button
                                type="button"
                                className="rl-search-clear"
                                onClick={() => updateFilter("query", "")}
                                aria-label="清除关键词"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    <div className="rl-select-row">
                        <select
                            value={filters.dynasty}
                            onChange={(e) => updateFilter("dynasty", e.target.value)}
                            aria-label="按朝代筛选"
                            className="rl-select"
                        >
                            <option value="all">全部朝代</option>
                            {facets.dynasties.map((d) => (
                                <option key={d.value} value={d.value}>
                                    {d.value} ({d.count})
                                </option>
                            ))}
                        </select>

                        <select
                            value={filters.category}
                            onChange={(e) => updateFilter("category", e.target.value)}
                            aria-label="按门类筛选"
                            className="rl-select"
                        >
                            <option value="all">全部门类</option>
                            {facets.categories.map((c) => (
                                <option key={c.value} value={c.value}>
                                    {c.value} ({c.count})
                                </option>
                            ))}
                        </select>

                        <select
                            value={filters.museum}
                            onChange={(e) => updateFilter("museum", e.target.value)}
                            aria-label="按馆藏筛选"
                            className="rl-select"
                        >
                            <option value="all">全部馆藏地</option>
                            {facets.museums.map((m) => (
                                <option key={m.value} value={m.value}>
                                    {m.value} ({m.count})
                                </option>
                            ))}
                        </select>

                        <select
                            value={filters.year}
                            onChange={(e) => updateFilter("year", e.target.value)}
                            aria-label="按年份筛选"
                            className="rl-select rl-num"
                        >
                            <option value="all">全部年份</option>
                            {facets.years.map((y) => (
                                <option key={y.value} value={y.value}>
                                    {y.value} 年 ({y.count})
                                </option>
                            ))}
                        </select>

                        <select
                            value={filters.sort}
                            onChange={(e) => updateFilter("sort", e.target.value as RelicSortKey)}
                            aria-label="排序方式"
                            className="rl-select"
                        >
                            <option value="newest">最新记录</option>
                            <option value="oldest">最早记录</option>
                            <option value="popular">互动热度</option>
                            <option value="photos">图集张数</option>
                        </select>

                        {facets.forbiddenCount > 0 && (
                            <button
                                type="button"
                                className={`rl-pill-toggle${filters.onlyForbidden ? " is-active" : ""}`}
                                onClick={() => updateFilter("onlyForbidden", !filters.onlyForbidden)}
                            >
                                <span>禁止出境</span>
                                <span className="rl-num">{facets.forbiddenCount}</span>
                            </button>
                        )}

                        <button
                            type="button"
                            className={`rl-pill-toggle${showMuseumAtlas ? " is-active" : ""}`}
                            onClick={() => setShowMuseumAtlas((v) => !v)}
                        >
                            <Building2 size={13} />
                            <span>馆藏索引</span>
                        </button>
                    </div>

                    {/* Expandable Top Museum Index Strip */}
                    {showMuseumAtlas && facets.museums.length > 0 && (
                        <div className="rl-museum-atlas">
                            <div className="rl-atlas-head">
                                <span>常访与高频馆藏地</span>
                                <span className="rl-atlas-hint">点击一键聚焦该馆影像</span>
                            </div>
                            <div className="rl-atlas-chips">
                                {facets.museums.slice(0, 24).map((m) => {
                                    const selected = filters.museum === m.value;
                                    return (
                                        <button
                                            key={m.value}
                                            type="button"
                                            className={`rl-atlas-chip${selected ? " is-selected" : ""}`}
                                            onClick={() =>
                                                updateFilter("museum", selected ? "all" : m.value)
                                            }
                                        >
                                            <span>{m.value}</span>
                                            <span className="rl-num">{m.count}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Active Filter Status & Chips */}
                    <div className="rl-result-bar">
                        <p className="rl-result-summary">
                            <span className="rl-result-sec">{SECTION_META[filters.section].subtitle}</span>
                            <span className="rl-dot">·</span>
                            <span className="rl-num">
                                共匹配 <strong>{filteredEntries.length}</strong> 篇
                            </span>
                        </p>

                        {hasActiveChips && (
                            <div className="rl-active-chips">
                                {filters.dynasty !== "all" && (
                                    <button
                                        type="button"
                                        className="rl-active-chip"
                                        onClick={() => updateFilter("dynasty", "all")}
                                    >
                                        朝代：{filters.dynasty} <X size={12} />
                                    </button>
                                )}
                                {filters.category !== "all" && (
                                    <button
                                        type="button"
                                        className="rl-active-chip"
                                        onClick={() => updateFilter("category", "all")}
                                    >
                                        门类：{filters.category} <X size={12} />
                                    </button>
                                )}
                                {filters.museum !== "all" && (
                                    <button
                                        type="button"
                                        className="rl-active-chip"
                                        onClick={() => updateFilter("museum", "all")}
                                    >
                                        馆藏：{filters.museum} <X size={12} />
                                    </button>
                                )}
                                {filters.year !== "all" && (
                                    <button
                                        type="button"
                                        className="rl-active-chip"
                                        onClick={() => updateFilter("year", "all")}
                                    >
                                        {filters.year} 年 <X size={12} />
                                    </button>
                                )}
                                {filters.onlyForbidden && (
                                    <button
                                        type="button"
                                        className="rl-active-chip"
                                        onClick={() => updateFilter("onlyForbidden", false)}
                                    >
                                        禁止出境文物 <X size={12} />
                                    </button>
                                )}
                                <button type="button" className="rl-reset-btn" onClick={resetFilters}>
                                    <RotateCcw size={12} />
                                    重置筛选
                                </button>
                            </div>
                        )}
                    </div>
                </section>

                {/* Loading & Error States */}
                {loading && (
                    <div className="rl-state-box">
                        <p className="rl-state-title">正在展开馆藏图录…</p>
                    </div>
                )}

                {!loading && error && (
                    <div className="rl-state-box">
                        <p className="rl-state-title">图录暂时未能加载</p>
                        <p className="rl-state-desc">{error}</p>
                        <button type="button" className="rl-btn-primary" onClick={reload}>
                            重新加载
                        </button>
                    </div>
                )}

                {/* Featured Editorial Spread (Unfiltered Lead) */}
                {!loading && !error && featuredEntry && (
                    <FeaturedSpread
                        entry={featuredEntry}
                        onOpen={() => openEntry(featuredEntry.id)}
                        onSelectMuseum={(m) => updateFilter("museum", m)}
                    />
                )}

                {/* Main Curatorial Gallery */}
                {!loading && !error && filteredEntries.length === 0 && (
                    <div className="rl-state-box">
                        <Compass size={26} strokeWidth={1.4} className="rl-state-icon" />
                        <p className="rl-state-title">当前筛选条件下暂无对应图录</p>
                        <p className="rl-state-desc">
                            {filters.onlyReady
                                ? "当前仅检索已离线高清图的近期图录，可切换至「全量档案」检索 2022–2026 全部 1,047 篇记录，或放宽筛选条件。"
                                : "试试清除部分筛选标签或更换更宽泛的文物关键词。"}
                        </p>
                        <div className="rl-state-actions">
                            {filters.onlyReady && (
                                <button
                                    type="button"
                                    className="rl-btn-primary"
                                    onClick={() => updateFilter("onlyReady", false)}
                                >
                                    切换到全量 1,047 篇档案
                                </button>
                            )}
                            <button type="button" className="rl-btn-ghost" onClick={resetFilters}>
                                重置全部筛选
                            </button>
                        </div>
                    </div>
                )}

                {!loading && !error && visibleGridEntries.length > 0 && (
                    <main className="rl-masonry" aria-label="图录陈列">
                        {visibleGridEntries.map((entry) => (
                            <RelicPlateCard
                                key={entry.id}
                                entry={entry}
                                onOpen={() => openEntry(entry.id)}
                            />
                        ))}
                    </main>
                )}

                {/* Load More */}
                {!loading && !error && visibleGridEntries.length < gridEntries.length && (
                    <div className="rl-load-more-wrap">
                        <button
                            type="button"
                            className="rl-load-more-btn"
                            onClick={() => setVisibleLimit((n) => n + PAGE_BATCH_SIZE)}
                        >
                            <span>继续翻阅图录</span>
                            <span className="rl-num">
                                （已呈 {visibleGridEntries.length + (featuredEntry ? 1 : 0)} / {filteredEntries.length}）
                            </span>
                        </button>
                    </div>
                )}

                {/* Archival Colophon Footer */}
                {catalog && (
                    <footer className="rl-colophon">
                        <div className="rl-colophon-line" />
                        <p>
                            影像与文字版权归 <strong>{catalog.curator.name}</strong> 所有 · 数据采集自个人微博公开原创记录（
                            {catalog.summary.dateRange.from} 至 {catalog.summary.dateRange.to}）
                        </p>
                        <p className="rl-colophon-sub rl-num">
                            高清图集离线进度：{catalog.summary.readyEntries} / {catalog.summary.totalEntries} 篇（
                            {catalog.summary.readyImages.toLocaleString()} / {catalog.summary.totalImages.toLocaleString()} 幅 WebP）
                        </p>
                    </footer>
                )}
            </div>

            {activeEntry && (
                <RelicDetailModal
                    entry={activeEntry}
                    hasPrevEntry={activeIndexInFiltered > 0}
                    hasNextEntry={
                        activeIndexInFiltered >= 0 && activeIndexInFiltered < filteredEntries.length - 1
                    }
                    onClose={closeEntry}
                    onPrevEntry={() => {
                        if (activeIndexInFiltered > 0) {
                            openEntry(filteredEntries[activeIndexInFiltered - 1].id);
                        }
                    }}
                    onNextEntry={() => {
                        if (activeIndexInFiltered >= 0 && activeIndexInFiltered < filteredEntries.length - 1) {
                            openEntry(filteredEntries[activeIndexInFiltered + 1].id);
                        }
                    }}
                    onSelectMuseum={(m) => updateFilter("museum", m)}
                    onSelectTag={(t) => updateFilter("query", t)}
                />
            )}
        </div>
    );
}

function FeaturedSpread({
    entry,
    onOpen,
    onSelectMuseum,
}: {
    entry: RelicEntry;
    onOpen: () => void;
    onSelectMuseum: (museum: string) => void;
}) {
    const cover = getCoverImage(entry);
    const primaryMuseum = getPrimaryMuseum(entry);
    const previewThumbs = entry.images.filter((i) => i.r === 1).slice(1, 5);

    return (
        <article className="rl-spread">
            <button
                type="button"
                className="rl-spread-media"
                onClick={onOpen}
                aria-label={`细览 ${entry.title}`}
            >
                {cover && cover.r === 1 && (
                    <img
                        src={getRelicFullUrl(cover)}
                        alt={entry.title}
                        className="rl-spread-img"
                        decoding="async"
                    />
                )}
                <span className="rl-spread-badge rl-num">
                    <Images size={13} />
                    共 {entry.imageCount} 幅图版
                </span>
            </button>

            <div className="rl-spread-label">
                <div className="rl-spread-eyebrow">
                    <span className="rl-lead-kicker">
                        <Sparkles size={12} />
                        最新入录 · {SECTION_META[entry.section].label}
                    </span>
                    <span className="rl-num rl-spread-date">{entry.publishedAt}</span>
                </div>

                <h2 className="rl-spread-title">
                    <button type="button" onClick={onOpen}>
                        {entry.title}
                    </button>
                </h2>

                <div className="rl-spread-meta">
                    {(entry.dynastyExact || entry.dynasty) !== "未详/跨朝代" && (
                        <span>{entry.dynastyExact || entry.dynasty}</span>
                    )}
                    <span>{entry.category}</span>
                    {primaryMuseum && (
                        <button
                            type="button"
                            className="rl-inline-link"
                            onClick={() => onSelectMuseum(primaryMuseum)}
                        >
                            {primaryMuseum}
                        </button>
                    )}
                </div>

                {entry.provenance && (
                    <p className="rl-spread-spec">
                        <em>出土</em>
                        <span>{entry.provenance}</span>
                    </p>
                )}

                {entry.dimensions && (
                    <p className="rl-spread-spec">
                        <em>形制</em>
                        <span>{entry.dimensions}</span>
                    </p>
                )}

                <p className="rl-spread-excerpt">{entry.excerpt}</p>

                {previewThumbs.length > 0 && (
                    <div className="rl-spread-strip" aria-hidden="true">
                        {previewThumbs.map((img) => (
                            <button
                                key={img.p}
                                type="button"
                                className="rl-spread-mini"
                                onClick={onOpen}
                                tabIndex={-1}
                            >
                                <img
                                    src={getRelicThumbUrl(img)}
                                    alt=""
                                    loading="lazy"
                                    decoding="async"
                                />
                            </button>
                        ))}
                    </div>
                )}

                <div className="rl-spread-actions">
                    <button type="button" className="rl-btn-primary" onClick={onOpen}>
                        <span>展开完整图录与考据</span>
                        <ArrowUpRight size={15} />
                    </button>
                </div>
            </div>
        </article>
    );
}

function RelicPlateCard({ entry, onOpen }: { entry: RelicEntry; onOpen: () => void }) {
    const cover = getCoverImage(entry);
    const hasPhoto = Boolean(cover && cover.r === 1);
    const primaryMuseum = getPrimaryMuseum(entry);
    const aspectRatio = getCardAspectRatio(cover);

    if (!hasPhoto) {
        return (
            <article className="rl-slip" onClick={onOpen}>
                <div className="rl-slip-top">
                    <span className="rl-slip-sec">{SECTION_META[entry.section].shortLabel}</span>
                    {entry.seriesBadge && (
                        <span className="rl-slip-series rl-num">{entry.seriesBadge}</span>
                    )}
                    {entry.isForbiddenAbroad && <span className="rl-stamp-forbidden">禁出</span>}
                    <span className="rl-slip-pics rl-num">{entry.imageCount} 图</span>
                </div>

                <h3 className="rl-card-title">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onOpen();
                        }}
                    >
                        {entry.title}
                    </button>
                </h3>

                <div className="rl-card-meta">
                    {(entry.dynastyExact || entry.dynasty) !== "未详/跨朝代" && (
                        <span>{entry.dynastyExact || entry.dynasty}</span>
                    )}
                    <span>{entry.category}</span>
                    {primaryMuseum && <span className="rl-card-museum">{primaryMuseum}</span>}
                </div>

                {entry.excerpt && <p className="rl-card-excerpt">{entry.excerpt}</p>}

                <div className="rl-card-foot rl-num">
                    <span>{entry.publishedAt}</span>
                    <span className="rl-slip-status">档案文字 · 影像待离线</span>
                </div>
            </article>
        );
    }

    return (
        <article className="rl-card" onClick={onOpen}>
            <div className="rl-card-frame" style={{ aspectRatio: String(aspectRatio) }}>
                <img
                    src={getRelicThumbUrl(cover!)}
                    alt={entry.title}
                    loading="lazy"
                    decoding="async"
                    className="rl-card-img"
                />

                {(entry.isForbiddenAbroad || entry.seriesBadge) && (
                    <div className="rl-card-badges">
                        {entry.isForbiddenAbroad && <span className="rl-stamp-forbidden">禁出</span>}
                        {entry.seriesBadge && (
                            <span className="rl-badge-overlay rl-num">{entry.seriesBadge}</span>
                        )}
                    </div>
                )}

                {entry.imageCount > 1 && (
                    <span className="rl-card-count rl-num">
                        <Images size={11} />
                        {entry.imageCount}
                    </span>
                )}
            </div>

            <div className="rl-card-body">
                <div className="rl-card-eyebrow">
                    <span className={`rl-sec-dot is-${entry.section}`} />
                    <span>{SECTION_META[entry.section].shortLabel}</span>
                    {(entry.dynastyExact || entry.dynasty) !== "未详/跨朝代" && (
                        <>
                            <span className="rl-dot">·</span>
                            <span>{entry.dynastyExact || entry.dynasty}</span>
                        </>
                    )}
                    <span className="rl-dot">·</span>
                    <span>{entry.category}</span>
                </div>

                <h3 className="rl-card-title">
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onOpen();
                        }}
                    >
                        {entry.title}
                    </button>
                </h3>

                {primaryMuseum && <p className="rl-card-museum-line">{primaryMuseum}</p>}

                {entry.excerpt && <p className="rl-card-excerpt">{entry.excerpt}</p>}

                <div className="rl-card-foot rl-num">
                    <span>{entry.publishedAt}</span>
                    {entry.stats.likes > 0 && (
                        <span className="rl-card-likes">
                            <Heart size={11} />
                            {entry.stats.likes}
                        </span>
                    )}
                </div>
            </div>
        </article>
    );
}
