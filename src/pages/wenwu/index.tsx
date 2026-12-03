import React, {
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ChangeEvent,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
    ArrowLeft,
    ArrowUpRight,
    Bookmark,
    Check,
    Clock,
    Compass,
    Download,
    Landmark,
    LayoutGrid,
    MoonStar,
    RotateCcw,
    Search,
    Shuffle,
    SunMedium,
    Trash2,
    Upload,
    X,
} from "lucide-react";
import { toast } from "sonner";

import { ThemeContext } from "@/context";
import { ArtifactCard } from "./ArtifactCard";
import { ArtifactDetailModal } from "./ArtifactDetailModal";
import { ArtifactImage } from "./ArtifactImage";
import { DynastyTimelineView } from "./DynastyTimelineView";
import { MuseumAtlasView } from "./MuseumAtlasView";
import {
    BATCH_META_LIST,
    BATCH_META_MAP,
    DEFAULT_WENWU_FILTERS,
    buildMuseumSummaries,
    buildProvinceSummaries,
    extractArtifactSpecs,
    filterAndSortArtifacts,
    formatCatalogNumber,
    getChronologicalRank,
    getShortCuratorialLead,
    isDefaultWenwuFilters,
    parseArtifactMuseums,
    parseWenwuProgress,
    pickDailySpotlightIndex,
    serializeWenwuProgress,
    type WenwuFilters,
    type WenwuProgressFilter,
    type WenwuSortKey,
    type WenwuViewMode,
} from "./model";
import type { Artifact } from "./types";
import { useWenwuProgress } from "./useWenwuProgress";
import "./map.css";
import "./wenwu.css";

function downloadJsonFile(content: string, filename: string) {
    const url = URL.createObjectURL(
        new Blob([content + "\n"], { type: "application/json;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const Wenwu: React.FC = () => {
    const { isDark, toggleTheme } = useContext(ThemeContext);
    const [searchParams, setSearchParams] = useSearchParams();

    const [artifacts, setArtifacts] = useState<Artifact[]>([]);
    const [isLoadingArtifacts, setIsLoadingArtifacts] = useState(true);
    const [artifactsError, setArtifactsError] = useState("");
    const [artifactsReloadKey, setArtifactsReloadKey] = useState(0);

    const [viewMode, setViewMode] = useState<WenwuViewMode>("gallery");
    const [filters, setFilters] = useState<WenwuFilters>(DEFAULT_WENWU_FILTERS);
    const [selectedAtlasMuseum, setSelectedAtlasMuseum] = useState<string | null>(null);
    const [spotlightShift, setSpotlightShift] = useState(0);
    const [backupModalOpen, setBackupModalOpen] = useState(false);

    const importInputRef = useRef<HTMLInputElement | null>(null);
    const resultsTopRef = useRef<HTMLDivElement | null>(null);

    const {
        progress,
        toggleSeen,
        toggleWishlist,
        mergeImportedProgress,
        clearAllProgress,
    } = useWenwuProgress();

    useEffect(() => {
        const prevTitle = document.title;
        document.title = "禁止出国（境）展览文物志 · 195 件国宝图录与寻宝地图";
        return () => {
            document.title = prevTitle;
        };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        const dataUrl = `${import.meta.env.BASE_URL}data/195.json`;

        const loadArtifacts = async () => {
            setIsLoadingArtifacts(true);
            setArtifactsError("");
            try {
                const response = await fetch(dataUrl, { signal: controller.signal });
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                const payload = (await response.json()) as Artifact[];
                setArtifacts(payload);
            } catch {
                if (controller.signal.aborted) return;
                setArtifacts([]);
                setArtifactsError("文物名录加载失败，请检查网络后重试");
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoadingArtifacts(false);
                }
            }
        };

        void loadArtifacts();
        return () => controller.abort();
    }, [artifactsReloadKey]);

    const activeArtifactId = useMemo(() => {
        const raw = searchParams.get("id");
        if (!raw) return null;
        const parsed = Number(raw);
        return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
    }, [searchParams]);

    const activeArtifact = useMemo(
        () =>
            activeArtifactId !== null
                ? artifacts.find((a) => a.id === activeArtifactId) || null
                : null,
        [activeArtifactId, artifacts]
    );

    const openArtifact = useCallback(
        (artifact: Artifact) => {
            setSearchParams(
                (prev) => {
                    const next = new URLSearchParams(prev);
                    next.set("id", String(artifact.id));
                    return next;
                },
                { replace: false }
            );
        },
        [setSearchParams]
    );

    const closeArtifact = useCallback(() => {
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                next.delete("id");
                return next;
            },
            { replace: true }
        );
    }, [setSearchParams]);

    // Global bridge for AMap InfoWindow compatibility
    useEffect(() => {
        window.openArtifact = (id: number) => {
            const target = artifacts.find((a) => a.id === id);
            if (target) openArtifact(target);
        };
        return () => {
            delete window.openArtifact;
        };
    }, [artifacts, openArtifact]);

    const updateFilters = useCallback((patch: Partial<WenwuFilters>) => {
        setFilters((prev) => ({ ...prev, ...patch }));
    }, []);

    const resetFilters = useCallback(() => {
        setFilters(DEFAULT_WENWU_FILTERS);
        setSelectedAtlasMuseum(null);
    }, []);

    // Derived facets with real counts
    const batchCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const item of artifacts) {
            counts[item.batch] = (counts[item.batch] || 0) + 1;
        }
        return counts;
    }, [artifacts]);

    const typeFacets = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of artifacts) {
            if (filters.batch !== "all" && item.batch !== filters.batch) continue;
            counts.set(item.type, (counts.get(item.type) || 0) + 1);
        }
        return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    }, [artifacts, filters.batch]);

    const eraFacets = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of artifacts) {
            if (!item.era?.trim()) continue;
            counts.set(item.era, (counts.get(item.era) || 0) + 1);
        }
        return Array.from(counts.entries()).sort((a, b) => {
            const diff = getChronologicalRank(a[0]) - getChronologicalRank(b[0]);
            return diff !== 0 ? diff : a[0].localeCompare(b[0], "zh-CN");
        });
    }, [artifacts]);

    const museumOptions = useMemo(
        () => buildMuseumSummaries(artifacts, artifacts, progress.seenIds),
        [artifacts, progress.seenIds]
    );

    const provinceOptions = useMemo(
        () => buildProvinceSummaries(artifacts, progress.seenIds),
        [artifacts, progress.seenIds]
    );

    const filteredArtifacts = useMemo(
        () => filterAndSortArtifacts(artifacts, filters, progress),
        [artifacts, filters, progress]
    );

    // Pilgrimage Passport metrics
    const seenCount = progress.seenIds.size;
    const wishlistCount = progress.wishlistIds.size;
    const unlockedMuseumCount = useMemo(() => {
        if (seenCount === 0) return 0;
        const unlocked = new Set<string>();
        for (const item of artifacts) {
            if (!progress.seenIds.has(item.id)) continue;
            for (const m of parseArtifactMuseums(item.collectionLocation)) {
                unlocked.add(m);
            }
        }
        return unlocked.size;
    }, [artifacts, progress.seenIds, seenCount]);

    const totalMuseumCount = museumOptions.length;
    const progressPercent =
        artifacts.length > 0 ? Math.round((seenCount / artifacts.length) * 100) : 0;

    // Curatorial Lead Spotlight (shown on clean default Gallery view)
    const showSpotlight =
        viewMode === "gallery" &&
        isDefaultWenwuFilters(filters) &&
        filteredArtifacts.length > 0;

    const spotlightArtifact = useMemo(() => {
        if (!showSpotlight) return null;
        const baseIdx = pickDailySpotlightIndex(filteredArtifacts.length);
        const idx = (baseIdx + spotlightShift) % filteredArtifacts.length;
        return filteredArtifacts[idx];
    }, [filteredArtifacts, showSpotlight, spotlightShift]);

    const spotlightSpecs = useMemo(
        () => (spotlightArtifact ? extractArtifactSpecs(spotlightArtifact.desc) : []),
        [spotlightArtifact]
    );

    const handleFilterMuseumFromElsewhere = useCallback(
        (museum: string) => {
            setFilters((prev) => ({ ...prev, museum, province: "all" }));
            setViewMode("gallery");
            window.requestAnimationFrame(() => {
                resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
        },
        []
    );

    const handleLocateMuseum = useCallback((museum: string) => {
        setSelectedAtlasMuseum(museum);
        setViewMode("atlas");
        window.requestAnimationFrame(() => {
            resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
    }, []);

    const handleExportProgress = () => {
        const stamp = new Date().toISOString().slice(0, 10);
        downloadJsonFile(
            serializeWenwuProgress(progress),
            `wenwu-195-progress-${stamp}.json`
        );
        toast.success("已导出 195 禁出文物打卡备份 JSON");
    };

    const handleImportProgress = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        try {
            if (file.size > 1024 * 1024) {
                throw new Error("备份文件过大");
            }
            const validIds = new Set(artifacts.map((a) => a.id));
            const parsed = parseWenwuProgress(await file.text(), validIds);
            mergeImportedProgress(parsed);
            toast.success(
                `已合并 ${parsed.seenIds.size} 件已见与 ${parsed.wishlistIds.size} 件想去记录`
            );
            setBackupModalOpen(false);
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : "导入失败，请选择有效备份文件"
            );
        }
    };

    const hasActiveFilters = !isDefaultWenwuFilters(filters);

    return (
        <div className="ww-page">
            <div className="ww-shell">
                {/* Top Navigation & Theme Line */}
                <nav className="ww-topline" aria-label="页面导航">
                    <div className="ww-topline-left">
                        <Link to="/" className="ww-back-link">
                            <ArrowLeft size={15} />
                            <span>返回应用库</span>
                        </Link>
                        <span className="ww-crumb-sep">/</span>
                        <span>禁止出境展览文物志</span>
                    </div>

                    <div className="ww-topline-actions">
                        <button
                            type="button"
                            className="ww-icon-btn"
                            onClick={() => setBackupModalOpen(true)}
                            title="导出或恢复个人观展打卡记录"
                        >
                            <Download size={14} />
                            <span className="hidden sm:inline">打卡备份</span>
                        </button>
                        <button
                            type="button"
                            className="ww-icon-btn ww-icon-btn--square"
                            onClick={toggleTheme}
                            aria-label={isDark ? "切换宣纸浅色展厅" : "切换夜游深色展厅"}
                            title={isDark ? "切换宣纸浅色展厅" : "切换夜游深色展厅"}
                        >
                            {isDark ? <SunMedium size={16} /> : <MoonStar size={16} />}
                        </button>
                    </div>
                </nav>

                {/* Editorial Masthead + Pilgrimage Passport */}
                <header className="ww-masthead">
                    <div>
                        <p className="ww-eyebrow">
                            国家文物局三批名录 · 2002 / 2012 / 2013
                        </p>
                        <div className="ww-title-row">
                            <h1 className="ww-title">禁止出国（境）展览文物志</h1>
                            <span className="ww-seal" aria-hidden="true">
                                禁出壹玖伍
                            </span>
                        </div>
                        <p className="ww-subtitle">
                            完整收录三批共计 195 件（组）永久留存境内的国宝重器，横跨七千年华夏器物与丹青脉络，分布于全国{" "}
                            <span className="ww-num">{totalMuseumCount || 58}</span> 座文博机构与{" "}
                            <span className="ww-num">{provinceOptions.length || 24}</span> 个省区市。
                        </p>
                    </div>

                    {/* Personal Pilgrimage Passport */}
                    <section className="ww-passport" aria-label="我的寻宝打卡进度">
                        <div className="ww-passport-top">
                            <span className="ww-passport-label">个人寻宝档案 · 亲眼见过</span>
                            <div className="ww-passport-count">
                                {seenCount}
                                <span>/ {artifacts.length || 195}</span>
                            </div>
                        </div>
                        <div
                            className="ww-passport-bar"
                            role="progressbar"
                            aria-valuenow={seenCount}
                            aria-valuemin={0}
                            aria-valuemax={artifacts.length || 195}
                        >
                            <div
                                className="ww-passport-bar-fill"
                                style={{ width: `${progressPercent}%` }}
                            />
                        </div>
                        <div className="ww-passport-links">
                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    className="ww-passport-chip"
                                    data-active={filters.progress === "seen" ? "true" : "false"}
                                    onClick={() =>
                                        updateFilters({
                                            progress:
                                                filters.progress === "seen" ? "all" : "seen",
                                        })
                                    }
                                >
                                    <Check size={12} />
                                    <span className="ww-num">已见 {seenCount}</span>
                                </button>
                                <button
                                    type="button"
                                    className="ww-passport-chip"
                                    data-active={
                                        filters.progress === "wishlist" ? "true" : "false"
                                    }
                                    onClick={() =>
                                        updateFilters({
                                            progress:
                                                filters.progress === "wishlist"
                                                    ? "all"
                                                    : "wishlist",
                                        })
                                    }
                                >
                                    <Bookmark size={12} />
                                    <span className="ww-num">想去 {wishlistCount}</span>
                                </button>
                            </div>
                            <span className="ww-passport-museums">
                                解锁 {unlockedMuseumCount}/{totalMuseumCount || 58} 馆
                            </span>
                        </div>
                    </section>
                </header>

                {/* View Mode Tabs + Historical Batch Rail */}
                <div className="ww-nav-rail" ref={resultsTopRef}>
                    <div className="ww-view-tabs" role="tablist" aria-label="展览视图切换">
                        <button
                            type="button"
                            role="tab"
                            className="ww-view-tab"
                            aria-pressed={viewMode === "gallery"}
                            aria-selected={viewMode === "gallery"}
                            onClick={() => setViewMode("gallery")}
                        >
                            <LayoutGrid size={15} />
                            <span>图录展厅</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            className="ww-view-tab"
                            aria-pressed={viewMode === "timeline"}
                            aria-selected={viewMode === "timeline"}
                            onClick={() => setViewMode("timeline")}
                        >
                            <Clock size={15} />
                            <span>朝代长卷</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            className="ww-view-tab"
                            aria-pressed={viewMode === "atlas"}
                            aria-selected={viewMode === "atlas"}
                            onClick={() => setViewMode("atlas")}
                        >
                            <Compass size={15} />
                            <span>寻宝地图</span>
                        </button>
                    </div>

                    <div className="ww-batch-tabs" aria-label="按国家文物局公布批次筛选">
                        <button
                            type="button"
                            className="ww-batch-pill"
                            aria-pressed={filters.batch === "all"}
                            onClick={() => updateFilters({ batch: "all" })}
                        >
                            全部名录 <small>{artifacts.length || 195}</small>
                        </button>
                        {BATCH_META_LIST.map((batch) => (
                            <button
                                key={batch.key}
                                type="button"
                                className="ww-batch-pill"
                                aria-pressed={filters.batch === batch.key}
                                onClick={() =>
                                    updateFilters({
                                        batch: filters.batch === batch.key ? "all" : batch.key,
                                    })
                                }
                                title={batch.subtitle}
                            >
                                {batch.shortLabel} · {batch.year}
                                <small>{batchCounts[batch.key] || 0}</small>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Sticky Command & Filter Dock */}
                <section className="ww-controls" aria-label="文物检索与筛选">
                    <div className="ww-filter-row">
                        <div className="ww-search-box">
                            <Search size={15} />
                            <input
                                type="search"
                                value={filters.query}
                                onChange={(e) => updateFilters({ query: e.target.value })}
                                placeholder="搜索文物名、朝代、铭文、出土地或博物馆…"
                                aria-label="搜索文物"
                            />
                            {filters.query && (
                                <button
                                    type="button"
                                    className="ww-search-clear"
                                    onClick={() => updateFilters({ query: "" })}
                                    aria-label="清空搜索"
                                >
                                    <X size={12} />
                                </button>
                            )}
                        </div>

                        <label className="ww-select-wrap">
                            <span>朝代</span>
                            <select
                                value={filters.era}
                                onChange={(e) => updateFilters({ era: e.target.value })}
                                aria-label="按朝代筛选"
                            >
                                <option value="all">全部朝代</option>
                                {eraFacets.map(([era, count]) => (
                                    <option key={era} value={era}>
                                        {era} ({count})
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="ww-select-wrap">
                            <span>馆藏</span>
                            <select
                                value={filters.museum}
                                onChange={(e) => updateFilters({ museum: e.target.value })}
                                aria-label="按馆藏机构筛选"
                            >
                                <option value="all">全部机构 ({totalMuseumCount})</option>
                                {museumOptions.map((m) => (
                                    <option key={m.name} value={m.name}>
                                        {m.name} ({m.total})
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="ww-select-wrap">
                            <span>打卡</span>
                            <select
                                value={filters.progress}
                                onChange={(e) =>
                                    updateFilters({
                                        progress: e.target.value as WenwuProgressFilter,
                                    })
                                }
                                aria-label="按打卡状态筛选"
                            >
                                <option value="all">全部状态</option>
                                <option value="seen">仅看已亲眼见过</option>
                                <option value="unseen">仅看尚未见过</option>
                                <option value="wishlist">仅看想去清单</option>
                            </select>
                        </label>

                        {viewMode === "gallery" && (
                            <label className="ww-select-wrap">
                                <span>排序</span>
                                <select
                                    value={filters.sort}
                                    onChange={(e) =>
                                        updateFilters({
                                            sort: e.target.value as WenwuSortKey,
                                        })
                                    }
                                    aria-label="文物排序方式"
                                >
                                    <option value="batch">默认批次序</option>
                                    <option value="era-asc">朝代由古至今</option>
                                    <option value="era-desc">朝代由近及远</option>
                                    <option value="museum">按馆藏数量</option>
                                </select>
                            </label>
                        )}
                    </div>

                    {/* Category Ribbon */}
                    <div className="ww-type-ribbon" role="group" aria-label="按文物门类筛选">
                        <button
                            type="button"
                            className="ww-type-chip"
                            aria-pressed={filters.type === "all"}
                            onClick={() => updateFilters({ type: "all" })}
                        >
                            全部门类
                        </button>
                        {typeFacets.map(([type, count]) => (
                            <button
                                key={type}
                                type="button"
                                className="ww-type-chip"
                                aria-pressed={filters.type === type}
                                onClick={() =>
                                    updateFilters({
                                        type: filters.type === type ? "all" : type,
                                    })
                                }
                            >
                                {type} <span>{count}</span>
                            </button>
                        ))}
                    </div>

                    {/* Result Summary & Active Filter Chips */}
                    <div className="ww-result-strip">
                        <div className="ww-num">
                            当前展出 <strong>{filteredArtifacts.length}</strong> /{" "}
                            {artifacts.length || 195} 件文物
                        </div>

                        {hasActiveFilters && (
                            <div className="ww-active-tags">
                                {filters.province !== "all" && (
                                    <button
                                        type="button"
                                        className="ww-active-tag"
                                        onClick={() => updateFilters({ province: "all" })}
                                    >
                                        省市：{filters.province} <X size={11} />
                                    </button>
                                )}
                                {filters.museum !== "all" && (
                                    <button
                                        type="button"
                                        className="ww-active-tag"
                                        onClick={() => updateFilters({ museum: "all" })}
                                    >
                                        馆藏：{filters.museum} <X size={11} />
                                    </button>
                                )}
                                {filters.era !== "all" && (
                                    <button
                                        type="button"
                                        className="ww-active-tag"
                                        onClick={() => updateFilters({ era: "all" })}
                                    >
                                        朝代：{filters.era} <X size={11} />
                                    </button>
                                )}
                                {filters.type !== "all" && (
                                    <button
                                        type="button"
                                        className="ww-active-tag"
                                        onClick={() => updateFilters({ type: "all" })}
                                    >
                                        门类：{filters.type} <X size={11} />
                                    </button>
                                )}
                                {filters.progress !== "all" && (
                                    <button
                                        type="button"
                                        className="ww-active-tag"
                                        onClick={() => updateFilters({ progress: "all" })}
                                    >
                                        状态：
                                        {filters.progress === "seen"
                                            ? "已见过"
                                            : filters.progress === "unseen"
                                              ? "未见过"
                                              : "想去清单"}{" "}
                                        <X size={11} />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="ww-reset-btn"
                                    onClick={resetFilters}
                                >
                                    重置全部条件
                                </button>
                            </div>
                        )}
                    </div>
                </section>

                {/* Main Exhibition Stage */}
                <main>
                    {isLoadingArtifacts ? (
                        <div className="ww-empty">
                            <h3>正在布展 195 件禁出文物…</h3>
                            <p>正在载入完整文物档案与馆藏数据</p>
                        </div>
                    ) : artifactsError ? (
                        <div className="ww-empty">
                            <h3>文物名录暂时未能加载</h3>
                            <p>{artifactsError}</p>
                            <button
                                type="button"
                                className="ww-btn-primary"
                                onClick={() => setArtifactsReloadKey((k) => k + 1)}
                            >
                                <RotateCcw size={14} />
                                <span>重新加载</span>
                            </button>
                        </div>
                    ) : filteredArtifacts.length === 0 ? (
                        <div className="ww-empty">
                            <h3>当前条件下暂无匹配文物</h3>
                            <p>可以尝试放宽朝代、门类或打卡状态筛选，重新浏览全部 195 件国宝。</p>
                            <button
                                type="button"
                                className="ww-btn-primary"
                                onClick={resetFilters}
                            >
                                <RotateCcw size={14} />
                                <span>恢复全部 195 件</span>
                            </button>
                        </div>
                    ) : viewMode === "timeline" ? (
                        <DynastyTimelineView
                            artifacts={filteredArtifacts}
                            searchTerm={filters.query}
                            seenIds={progress.seenIds}
                            wishlistIds={progress.wishlistIds}
                            onOpenArtifact={openArtifact}
                            onToggleSeen={toggleSeen}
                            onToggleWishlist={toggleWishlist}
                        />
                    ) : viewMode === "atlas" ? (
                        <MuseumAtlasView
                            allArtifacts={artifacts}
                            filteredArtifacts={filteredArtifacts}
                            selectedProvince={filters.province}
                            selectedMuseum={selectedAtlasMuseum}
                            seenIds={progress.seenIds}
                            onSelectProvince={(province) => updateFilters({ province })}
                            onSelectMuseum={setSelectedAtlasMuseum}
                            onOpenArtifact={openArtifact}
                            onFilterMuseumInGallery={handleFilterMuseumFromElsewhere}
                        />
                    ) : (
                        <>
                            {/* Curatorial Lead Spotlight (Default Gallery View) */}
                            {spotlightArtifact && (
                                <section className="ww-spotlight" aria-label="今日展柜特写">
                                    <div
                                        className="ww-spotlight-media"
                                        onClick={() => openArtifact(spotlightArtifact)}
                                    >
                                        <span className="ww-spotlight-badge">
                                            <span>今日展柜</span>
                                            <span>·</span>
                                            <span className="ww-num">
                                                {formatCatalogNumber(spotlightArtifact.id)}
                                            </span>
                                        </span>
                                        <ArtifactImage
                                            artifact={spotlightArtifact}
                                            alt={spotlightArtifact.name}
                                            eager
                                            className="ww-spotlight-img-box"
                                            imageClassName="ww-spotlight-img"
                                        />
                                    </div>

                                    <div className="ww-spotlight-body">
                                        <div>
                                            <div className="ww-spotlight-meta">
                                                <span className="ww-spotlight-batch">
                                                    {BATCH_META_MAP[spotlightArtifact.batch]
                                                        ? `${BATCH_META_MAP[spotlightArtifact.batch].shortLabel}（${BATCH_META_MAP[spotlightArtifact.batch].year}）`
                                                        : spotlightArtifact.batch}
                                                </span>
                                                <span>·</span>
                                                <span>{spotlightArtifact.era}</span>
                                                <span>·</span>
                                                <span>{spotlightArtifact.type}</span>
                                            </div>

                                            <h2
                                                className="ww-spotlight-title"
                                                onClick={() => openArtifact(spotlightArtifact)}
                                            >
                                                {spotlightArtifact.name}
                                            </h2>

                                            <div className="ww-spotlight-museum">
                                                <Landmark size={14} />
                                                <span>{spotlightArtifact.collectionLocation}</span>
                                            </div>

                                            {spotlightSpecs.length > 0 && (
                                                <div className="ww-spotlight-specs">
                                                    {spotlightSpecs.map((spec) => (
                                                        <span
                                                            key={spec.label}
                                                            className="ww-spec-pill ww-num"
                                                        >
                                                            <span>{spec.label}</span>
                                                            {spec.value}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}

                                            <p className="ww-spotlight-excerpt">
                                                {getShortCuratorialLead(spotlightArtifact.desc, 220)}
                                            </p>
                                        </div>

                                        <div className="ww-spotlight-actions">
                                            <button
                                                type="button"
                                                className="ww-btn-primary"
                                                onClick={() => openArtifact(spotlightArtifact)}
                                            >
                                                <span>品鉴全貌与考据</span>
                                                <ArrowUpRight size={15} />
                                            </button>
                                            <button
                                                type="button"
                                                className="ww-btn-secondary"
                                                data-active={
                                                    progress.seenIds.has(spotlightArtifact.id)
                                                        ? "true"
                                                        : "false"
                                                }
                                                onClick={() => toggleSeen(spotlightArtifact.id)}
                                            >
                                                <Check size={14} strokeWidth={2.5} />
                                                <span>
                                                    {progress.seenIds.has(spotlightArtifact.id)
                                                        ? "已亲眼见过"
                                                        : "标记见过"}
                                                </span>
                                            </button>
                                            <button
                                                type="button"
                                                className="ww-btn-ghost"
                                                onClick={() =>
                                                    setSpotlightShift((s) => s + 13)
                                                }
                                            >
                                                <Shuffle size={14} />
                                                <span>换一件</span>
                                            </button>
                                        </div>
                                    </div>
                                </section>
                            )}

                            {/* Full-Width Museum Exhibition Grid */}
                            <section className="ww-grid" aria-label="禁止出境展览文物图录列表">
                                {filteredArtifacts.map((artifact) => (
                                    <ArtifactCard
                                        key={artifact.id}
                                        artifact={artifact}
                                        searchTerm={filters.query}
                                        isSeen={progress.seenIds.has(artifact.id)}
                                        isWishlisted={progress.wishlistIds.has(artifact.id)}
                                        onOpen={openArtifact}
                                        onToggleSeen={toggleSeen}
                                        onToggleWishlist={toggleWishlist}
                                    />
                                ))}
                            </section>
                        </>
                    )}
                </main>
            </div>

            {/* Full-Stage Curatorial Monograph Modal + HD Lightbox */}
            <ArtifactDetailModal
                artifact={activeArtifact}
                allArtifacts={artifacts}
                filteredArtifacts={filteredArtifacts}
                searchTerm={filters.query}
                isSeen={activeArtifact ? progress.seenIds.has(activeArtifact.id) : false}
                isWishlisted={
                    activeArtifact ? progress.wishlistIds.has(activeArtifact.id) : false
                }
                seenIds={progress.seenIds}
                onClose={closeArtifact}
                onSelectArtifact={openArtifact}
                onToggleSeen={toggleSeen}
                onToggleWishlist={toggleWishlist}
                onFilterMuseum={handleFilterMuseumFromElsewhere}
                onLocateMuseum={handleLocateMuseum}
            />

            {/* Progress Backup / Restore Dialog */}
            {backupModalOpen && (
                <div
                    className="ww-backup-panel"
                    role="dialog"
                    aria-modal="true"
                    aria-label="寻宝打卡数据备份与恢复"
                    onClick={(event) => {
                        if (event.target === event.currentTarget) setBackupModalOpen(false);
                    }}
                >
                    <div className="ww-backup-card">
                        <div className="flex items-start justify-between gap-3">
                            <h3>寻宝打卡档案管理</h3>
                            <button
                                type="button"
                                className="ww-icon-btn ww-icon-btn--square"
                                onClick={() => setBackupModalOpen(false)}
                                aria-label="关闭"
                            >
                                <X size={15} />
                            </button>
                        </div>
                        <p>
                            当前已记录{" "}
                            <strong className="ww-num">{seenCount}</strong> 件亲眼见过、
                            <strong className="ww-num">{wishlistCount}</strong>{" "}
                            件想去清单。数据默认保存在当前浏览器本地，可随时导出 JSON 备份或在换设备时合并恢复。
                        </p>
                        <div className="ww-backup-actions">
                            <button
                                type="button"
                                className="ww-btn-primary justify-center"
                                onClick={handleExportProgress}
                            >
                                <Download size={15} />
                                <span>导出打卡备份 (.json)</span>
                            </button>
                            <button
                                type="button"
                                className="ww-btn-secondary justify-center"
                                onClick={() => importInputRef.current?.click()}
                            >
                                <Upload size={15} />
                                <span>导入并合并备份文件</span>
                            </button>
                            <input
                                ref={importInputRef}
                                type="file"
                                accept="application/json,.json"
                                className="hidden"
                                onChange={handleImportProgress}
                            />
                            {(seenCount > 0 || wishlistCount > 0) && (
                                <button
                                    type="button"
                                    className="ww-btn-secondary justify-center"
                                    style={{ color: "var(--ww-cinnabar)" }}
                                    onClick={() => {
                                        if (window.confirm("确定清空当前浏览器中的全部 195 打卡记录吗？")) {
                                            clearAllProgress();
                                            toast.success("已清空本地打卡记录");
                                        }
                                    }}
                                >
                                    <Trash2 size={14} />
                                    <span>清空本地记录</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Wenwu;
