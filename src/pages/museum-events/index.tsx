import React, { useContext, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ArrowLeft,
    Bookmark,
    Building2,
    CalendarRange,
    LayoutGrid,
    MoonStar,
    Search,
    SlidersHorizontal,
    Sparkles,
    SunMedium,
    X,
} from "lucide-react";
import { ThemeContext } from "@/context";
import CityRail from "./components/CityRail";
import HeroSpotlight from "./components/HeroSpotlight";
import ExhibitionCard from "./components/ExhibitionCard";
import ArtifactWall from "./components/ArtifactWall";
import TimelineView from "./components/TimelineView";
import MuseumGroupList from "./components/MuseumGroupList";
import ExhibitionDetailDrawer from "./components/ExhibitionDetailDrawer";
import ChecklistDrawer from "./components/ChecklistDrawer";
import {
    DYNASTY_OPTIONS,
    PREFS_STORAGE_KEY,
    buildCitySummaries,
    buildMuseumEventCountMap,
    filterExhibitions,
    getExhibitionTiming,
    getMuseumTier,
    groupExhibitionsByMuseum,
    matchesCuratorialLens,
    toLocalIsoDate,
} from "./model";
import type {
    CuratorialLens,
    DynastyKey,
    ExhibitionFilters,
    ExhibitionItem,
    ExhibitionKindFilter,
    RegionFilter,
    SortMode,
    TimeTab,
    ViewMode,
} from "./types";
import { useMuseumEventsData } from "./useMuseumEventsData";
import { useExhibitionChecklist } from "./useExhibitionChecklist";
import "./museum-events.css";

const PAGE_STEP = 24;

interface SavedPrefs {
    region: RegionFilter;
    city: string;
}

function readInitialPrefs(): SavedPrefs {
    if (typeof window === "undefined") return { region: "domestic", city: "" };
    try {
        const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
        if (!raw) return { region: "domestic", city: "" };
        const parsed = JSON.parse(raw) as Partial<SavedPrefs>;
        const region: RegionFilter =
            parsed.region === "overseas" || parsed.region === "all" ? parsed.region : "domestic";
        const city = typeof parsed.city === "string" ? parsed.city : "";
        return { region, city };
    } catch {
        return { region: "domestic", city: "" };
    }
}

const TIME_TABS: Array<{ key: TimeTab; label: string }> = [
    { key: "ongoing", label: "正在展出" },
    { key: "weekend", label: "本周末" },
    { key: "closing", label: "即将闭幕" },
    { key: "upcoming", label: "即将开展" },
    { key: "archive", label: "往期" },
];

const KIND_FILTERS: Array<{ key: ExhibitionKindFilter; label: string }> = [
    { key: "special", label: "特展" },
    { key: "permanent", label: "常设" },
    { key: "all", label: "全部" },
];

const CURATORIAL_LENSES: Array<{ key: Exclude<CuratorialLens, "all">; label: string }> = [
    { key: "night", label: "夜场延时" },
    { key: "free_flagship", label: "免费大展" },
    { key: "short_run", label: "60天短展" },
    { key: "multi_museum", label: "一馆多展" },
];

const VIEW_MODES: Array<{ key: ViewMode; label: string }> = [
    { key: "grid", label: "看展览" },
    { key: "artifacts", label: "看展品" },
    { key: "timeline", label: "看排期" },
    { key: "museum", label: "大馆" },
];

const MuseumEventRadar: React.FC = () => {
    const { isDark, toggleTheme } = useContext(ThemeContext);
    const {
        loading,
        error,
        reload,
        lastRefresh,
        totalArchiveCount,
        activeEvents,
        archiveEvents,
        allLoadedEvents,
        archiveLoading,
        archiveLoaded,
        archiveError,
        ensureArchiveLoaded,
    } = useMuseumEventsData();

    const todayIso = useMemo(() => toLocalIsoDate(), []);
    const initialPrefs = useMemo(() => readInitialPrefs(), []);
    const [filters, setFilters] = useState<ExhibitionFilters>({
        region: initialPrefs.region,
        city: initialPrefs.city,
        tab: "ongoing",
        kind: "special",
        era: "all",
        lens: "all",
        dynasty: "all",
        museum: "",
        fee: "all",
        query: "",
        customStart: "",
        customEnd: "",
        sort: "priority",
    });
    const [viewMode, setViewMode] = useState<ViewMode>("grid");
    const [filtersExpanded, setFiltersExpanded] = useState(false);
    const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
    const [activeHeroId, setActiveHeroId] = useState("");
    const [selectedEvent, setSelectedEvent] = useState<ExhibitionItem | null>(null);
    const [selectedArtifactUrl, setSelectedArtifactUrl] = useState("");
    const [checklistOpen, setChecklistOpen] = useState(false);

    const {
        wishlistSet,
        visitedSet,
        wishlistEvents,
        visitedEvents,
        hasUnresolvedSavedIds,
        toggleWish,
        addManyWish,
        toggleVisited,
        clearWishlist,
        mergeBackupText,
        exportBackupJson,
    } = useExhibitionChecklist(allLoadedEvents);

    useEffect(() => {
        const previousTitle = document.title;
        document.title = "临展雷达 · 博物馆展览日历";
        return () => {
            document.title = previousTitle;
        };
    }, []);

    useEffect(() => {
        try {
            window.localStorage.setItem(
                PREFS_STORAGE_KEY,
                JSON.stringify({ region: filters.region, city: filters.city }),
            );
        } catch {
            // Ignore storage errors
        }
    }, [filters.region, filters.city]);

    useEffect(() => {
        if (filters.tab === "archive") {
            void ensureArchiveLoaded();
        }
    }, [filters.tab, ensureArchiveLoaded]);

    useEffect(() => {
        if (checklistOpen && hasUnresolvedSavedIds && !archiveLoaded) {
            void ensureArchiveLoaded();
        }
    }, [checklistOpen, hasUnresolvedSavedIds, archiveLoaded, ensureArchiveLoaded]);

    const updateFilters = (patch: Partial<ExhibitionFilters>) => {
        setFilters((prev) => ({ ...prev, ...patch }));
        setVisibleLimit(PAGE_STEP);
    };

    const domesticCities = useMemo(
        () => buildCitySummaries(activeEvents, todayIso, "domestic"),
        [activeEvents, todayIso],
    );
    const overseasCities = useMemo(
        () => buildCitySummaries(activeEvents, todayIso, "overseas"),
        [activeEvents, todayIso],
    );

    useEffect(() => {
        if (!activeEvents.length || !filters.city) return;
        const exists = activeEvents.some((e) => e.city === filters.city);
        if (!exists) {
            setFilters((prev) => ({ ...prev, city: "" }));
        }
    }, [activeEvents, filters.city]);

    const scopeEvents = useMemo(
        () =>
            activeEvents.filter((event) => {
                if (filters.region !== "all" && event.region !== filters.region) return false;
                if (filters.city && event.city !== filters.city) return false;
                return true;
            }),
        [activeEvents, filters.region, filters.city],
    );

    const museumOptions = useMemo(() => {
        const meta = new Map<string, { count: number; tier: number }>();
        const pool = filters.tab === "archive" ? archiveEvents : scopeEvents;
        for (const item of pool) {
            if (filters.region !== "all" && item.region !== filters.region) continue;
            if (filters.city && item.city !== filters.city) continue;
            const prev = meta.get(item.museum);
            const tier = getMuseumTier(item);
            if (prev) {
                prev.count += 1;
                if (tier > prev.tier) prev.tier = tier;
            } else {
                meta.set(item.museum, { count: 1, tier });
            }
        }
        return [...meta.entries()]
            .sort((a, b) => b[1].tier - a[1].tier || b[1].count - a[1].count || a[0].localeCompare(b[0], "zh-CN"))
            .map(([museum, info]) => ({ museum, count: info.count }));
    }, [archiveEvents, filters.city, filters.region, filters.tab, scopeEvents]);

    const tabCounts = useMemo(() => {
        const countFor = (tab: TimeTab) =>
            filterExhibitions(
                tab === "archive" ? allLoadedEvents : activeEvents,
                { ...filters, tab },
                todayIso,
            ).length;

        return {
            ongoing: countFor("ongoing"),
            weekend: countFor("weekend"),
            closing: countFor("closing"),
            upcoming: countFor("upcoming"),
            archive: archiveLoaded ? countFor("archive") : totalArchiveCount,
        };
    }, [activeEvents, allLoadedEvents, archiveLoaded, filters, todayIso, totalArchiveCount]);

    const sourcePool = filters.tab === "archive" ? allLoadedEvents : activeEvents;
    const filteredEvents = useMemo(
        () => filterExhibitions(sourcePool, filters, todayIso),
        [sourcePool, filters, todayIso],
    );

    const showHeroSpotlight =
        !loading &&
        viewMode === "grid" &&
        !filters.query.trim() &&
        !filters.museum &&
        !filters.customStart &&
        !filters.customEnd &&
        filters.tab !== "archive" &&
        filteredEvents.length >= 2;

    const heroCandidates = useMemo(
        () => (showHeroSpotlight ? filteredEvents.slice(0, 5) : []),
        [filteredEvents, showHeroSpotlight],
    );

    const currentHeroId = useMemo(() => {
        if (!showHeroSpotlight || !heroCandidates.length) return "";
        if (heroCandidates.some((e) => e.id === activeHeroId)) return activeHeroId;
        return heroCandidates[0].id;
    }, [activeHeroId, heroCandidates, showHeroSpotlight]);

    // Omit the currently displayed Hero exhibition from the grid below so there is ZERO duplication
    const gridSourceEvents = useMemo(() => {
        if (!currentHeroId) return filteredEvents;
        return filteredEvents.filter((item) => item.id !== currentHeroId);
    }, [currentHeroId, filteredEvents]);

    const visibleEvents = useMemo(
        () => gridSourceEvents.slice(0, visibleLimit),
        [gridSourceEvents, visibleLimit],
    );

    const museumGroups = useMemo(
        () => groupExhibitionsByMuseum(filteredEvents, todayIso),
        [filteredEvents, todayIso],
    );

    const selectedIndex = useMemo(() => {
        if (!selectedEvent) return -1;
        return filteredEvents.findIndex((e) => e.id === selectedEvent.id);
    }, [filteredEvents, selectedEvent]);

    const sameMuseumEvents = useMemo(() => {
        if (!selectedEvent) return [];
        return activeEvents.filter(
            (item) =>
                item.id !== selectedEvent.id &&
                item.museum === selectedEvent.museum &&
                item.city === selectedEvent.city &&
                getExhibitionTiming(item, todayIso).phase !== "ended",
        );
    }, [activeEvents, selectedEvent, todayIso]);

    // Live scenario lens counts within current scope + tab (without the lens itself)
    const lensCounts = useMemo(() => {
        const base = filterExhibitions(
            sourcePool,
            { ...filters, lens: "all", dynasty: "all" },
            todayIso,
        );
        const museumCounts = buildMuseumEventCountMap(scopeEvents);
        return {
            night: base.filter((e) => matchesCuratorialLens(e, "night", museumCounts)).length,
            free_flagship: base.filter((e) => matchesCuratorialLens(e, "free_flagship", museumCounts)).length,
            short_run: base.filter((e) => matchesCuratorialLens(e, "short_run", museumCounts)).length,
            multi_museum: base.filter((e) => matchesCuratorialLens(e, "multi_museum", museumCounts)).length,
        };
    }, [filters, scopeEvents, sourcePool, todayIso]);

    const openExhibitionDetail = (event: ExhibitionItem, artifactUrl = "") => {
        setSelectedEvent(event);
        setSelectedArtifactUrl(artifactUrl);
    };

    const alternateSuggestion = useMemo(() => {
        if (filteredEvents.length > 0 || (!filters.query.trim() && !filters.museum && filters.era === "all")) {
            return null;
        }
        // Check switching kind (e.g. 特展 -> 全部 / 常设) on current tab first
        if ((filters.tab === "ongoing" || filters.tab === "weekend") && filters.kind !== "all") {
            const altKind: ExhibitionKindFilter = filters.kind === "special" ? "permanent" : "special";
            const altCount = filterExhibitions(activeEvents, { ...filters, kind: altKind }, todayIso).length;
            if (altCount > 0) {
                return {
                    label: altKind === "permanent" ? "常设展" : "特展",
                    count: altCount,
                    apply: () => updateFilters({ kind: altKind }),
                };
            }
        }
        const candidates: TimeTab[] = ["ongoing", "upcoming", "weekend"];
        for (const candidate of candidates) {
            if (candidate === filters.tab) continue;
            const count = filterExhibitions(activeEvents, { ...filters, tab: candidate, kind: "all" }, todayIso).length;
            if (count > 0) {
                const label = TIME_TABS.find((t) => t.key === candidate)?.label || candidate;
                return {
                    label,
                    count,
                    apply: () => updateFilters({ tab: candidate, kind: "all" }),
                };
            }
        }
        return null;
    }, [activeEvents, filteredEvents.length, filters, todayIso]);

    const scopeLabel = filters.city
        ? filters.city
        : filters.region === "domestic"
          ? "国内"
          : filters.region === "overseas"
            ? "海外"
            : "全球";

    const scopeStats = useMemo(() => {
        let ongoingTemp = 0;
        let closingSoon = 0;
        let permanentCount = 0;
        for (const event of scopeEvents) {
            const timing = getExhibitionTiming(event, todayIso);
            if (timing.phase === "permanent") {
                permanentCount += 1;
            } else if (timing.phase === "ongoing" || timing.phase === "closing_soon") {
                ongoingTemp += 1;
            }
            if (
                !event.is_permanent &&
                timing.daysRemaining !== null &&
                timing.daysRemaining >= 0 &&
                timing.daysRemaining <= 21
            ) {
                closingSoon += 1;
            }
        }
        return { ongoingTemp, closingSoon, permanentCount };
    }, [scopeEvents, todayIso]);

    const advancedFilterCount =
        (filters.museum ? 1 : 0) +
        (filters.fee === "free" ? 1 : 0) +
        (filters.sort !== "priority" ? 1 : 0) +
        (filters.customStart || filters.customEnd ? 1 : 0);

    const hasActiveSubFilters = Boolean(
        filters.era !== "all" ||
            (filters.lens ?? "all") !== "all" ||
            (filters.dynasty ?? "all") !== "all" ||
            filters.query.trim() ||
            advancedFilterCount > 0,
    );

    const savedTotal = wishlistEvents.length + visitedEvents.length;

    return (
        <main className="ex-page">
            <div className="ex-shell">
                <nav className="ex-topline" aria-label="页面导航">
                    <Link to="/" className="ex-back-link">
                        <ArrowLeft size={15} aria-hidden="true" />
                        应用库
                    </Link>

                    <div className="ex-topline-right">
                        <button
                            type="button"
                            className="ex-checklist-trigger"
                            onClick={() => setChecklistOpen(true)}
                        >
                            <Bookmark size={14} aria-hidden="true" />
                            <span>看展护照</span>
                            {savedTotal > 0 ? (
                                <span className="ex-checklist-count ex-num">{savedTotal}</span>
                            ) : null}
                        </button>
                        <button
                            type="button"
                            className="ex-theme-btn"
                            aria-label={isDark ? "切换浅色主题" : "切换深色主题"}
                            title={isDark ? "切换浅色主题" : "切换深色主题"}
                            onClick={toggleTheme}
                        >
                            {isDark ? <SunMedium size={16} /> : <MoonStar size={16} />}
                        </button>
                    </div>
                </nav>

                <header className="ex-masthead">
                    <h1>{scopeLabel}{filters.kind === "permanent" ? "常设" : "临展"}</h1>
                    <div className="ex-masthead-meta ex-num">
                        <span>
                            {filters.kind === "permanent"
                                ? `${scopeStats.permanentCount} 场常设陈列`
                                : filters.kind === "all"
                                  ? `${scopeStats.ongoingTemp + scopeStats.permanentCount} 场正在展出`
                                  : `${scopeStats.ongoingTemp} 场正在展出`}
                        </span>
                        {filters.kind !== "permanent" && scopeStats.closingSoon > 0 ? (
                            <>
                                <span aria-hidden="true">·</span>
                                <button
                                    type="button"
                                    className="ex-urgent-inline-link"
                                    onClick={() => updateFilters({ tab: "closing", kind: "special" })}
                                >
                                    {scopeStats.closingSoon} 场即将闭幕
                                </button>
                            </>
                        ) : null}
                        {lastRefresh ? (
                            <>
                                <span className="ex-hide-mobile" aria-hidden="true">·</span>
                                <span className="ex-hide-mobile">更新于 {lastRefresh.slice(5)}</span>
                            </>
                        ) : null}
                    </div>
                </header>

                <CityRail
                    region={filters.region}
                    selectedCity={filters.city}
                    domesticCities={domesticCities}
                    overseasCities={overseasCities}
                    onSelectRegion={(region) =>
                        updateFilters({
                            region,
                            city: "",
                            museum: "",
                        })
                    }
                    onSelectCity={(city, nextRegion) =>
                        updateFilters({
                            city,
                            museum: "",
                            ...(nextRegion ? { region: nextRegion } : {}),
                        })
                    }
                />

                {error ? (
                    <div className="ex-empty my-8">
                        <h3>展讯加载失败</h3>
                        <p>{error}</p>
                        <div className="ex-empty-actions">
                            <button type="button" className="ex-btn-primary" onClick={reload}>
                                重新加载
                            </button>
                        </div>
                    </div>
                ) : null}

                <section aria-label="展览列表">
                    <div className="ex-tabs-row">
                        <div className="ex-tabs" role="tablist" aria-label="展期状态">
                            {TIME_TABS.map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    className="ex-tab"
                                    aria-pressed={filters.tab === tab.key}
                                    onClick={() =>
                                        updateFilters({
                                            tab: tab.key,
                                            ...(tab.key !== "ongoing" &&
                                            tab.key !== "weekend" &&
                                            filters.kind === "permanent"
                                                ? { kind: "special" }
                                                : {}),
                                        })
                                    }
                                >
                                    <span>{tab.label}</span>
                                    <span className="ex-tab-count ex-num">{tabCounts[tab.key]}</span>
                                </button>
                            ))}
                        </div>

                        <div className="ex-mode-switch" role="group" aria-label="浏览维度">
                            {VIEW_MODES.map((mode) => (
                                <button
                                    key={mode.key}
                                    type="button"
                                    className="ex-mode-btn"
                                    aria-pressed={viewMode === mode.key}
                                    onClick={() => setViewMode(mode.key)}
                                >
                                    {mode.key === "grid" ? (
                                        <LayoutGrid size={13} aria-hidden="true" />
                                    ) : mode.key === "artifacts" ? (
                                        <Sparkles size={13} aria-hidden="true" />
                                    ) : mode.key === "timeline" ? (
                                        <CalendarRange size={13} aria-hidden="true" />
                                    ) : (
                                        <Building2 size={13} aria-hidden="true" />
                                    )}
                                    <span>{mode.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="ex-toolbar">
                        <label className="ex-search">
                            <Search size={14} aria-hidden="true" />
                            <input
                                type="search"
                                placeholder="搜索展览、文物器名、朝代或博物馆"
                                value={filters.query}
                                onChange={(e) => updateFilters({ query: e.target.value })}
                            />
                            {filters.query ? (
                                <button
                                    type="button"
                                    aria-label="清空搜索"
                                    onClick={() => updateFilters({ query: "" })}
                                >
                                    <X size={14} />
                                </button>
                            ) : null}
                        </label>

                        <div className="ex-toolbar-right">
                            <div className="ex-kind-switch" role="group" aria-label="特展与常设筛选">
                                {KIND_FILTERS.map((item) => (
                                    <button
                                        key={item.key}
                                        type="button"
                                        className="ex-kind-btn"
                                        aria-pressed={
                                            filters.tab === "ongoing" || filters.tab === "weekend"
                                                ? filters.kind === item.key
                                                : item.key === "special"
                                        }
                                        onClick={() =>
                                            updateFilters({
                                                kind: item.key,
                                                ...(item.key !== "special" &&
                                                filters.tab !== "ongoing" &&
                                                filters.tab !== "weekend"
                                                    ? { tab: "ongoing" }
                                                    : {}),
                                            })
                                        }
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </div>

                            <button
                                type="button"
                                className="ex-filter-trigger"
                                aria-expanded={filtersExpanded}
                                aria-pressed={filtersExpanded || advancedFilterCount > 0}
                                onClick={() => setFiltersExpanded((v) => !v)}
                            >
                                <SlidersHorizontal size={13} aria-hidden="true" />
                                <span>筛选</span>
                                {advancedFilterCount > 0 ? (
                                    <span className="ex-filter-dot ex-num">{advancedFilterCount}</span>
                                ) : null}
                            </button>
                        </div>
                    </div>

                    <div className="ex-curatorial-rail" aria-label="场景策展与文明断代">
                        <div className="ex-curatorial-group" role="group" aria-label="场景策展">
                            {CURATORIAL_LENSES.map((item) => {
                                const active = (filters.lens ?? "all") === item.key;
                                const count = lensCounts[item.key];
                                return (
                                    <button
                                        key={item.key}
                                        type="button"
                                        className="ex-lens-pill"
                                        aria-pressed={active}
                                        onClick={() =>
                                            updateFilters({
                                                lens: active ? "all" : item.key,
                                            })
                                        }
                                    >
                                        <span>{item.label}</span>
                                        {count > 0 ? <span className="ex-lens-count ex-num">{count}</span> : null}
                                    </button>
                                );
                            })}
                        </div>

                        <span className="ex-curatorial-sep" aria-hidden="true" />

                        <div className="ex-curatorial-group" role="group" aria-label="文明断代与艺术年代">
                            {DYNASTY_OPTIONS.map((item) => {
                                const active = (filters.dynasty ?? "all") === item.key;
                                return (
                                    <button
                                        key={item.key}
                                        type="button"
                                        className="ex-dynasty-chip"
                                        aria-pressed={active}
                                        onClick={() =>
                                            updateFilters({
                                                dynasty: active ? "all" : (item.key as DynastyKey),
                                                era: "all",
                                            })
                                        }
                                    >
                                        {item.label}
                                    </button>
                                );
                            })}
                            <button
                                type="button"
                                className="ex-dynasty-chip"
                                aria-pressed={filters.era === "contemporary"}
                                onClick={() =>
                                    updateFilters({
                                        era: filters.era === "contemporary" ? "all" : "contemporary",
                                        dynasty: "all",
                                    })
                                }
                            >
                                当代
                            </button>
                            <button
                                type="button"
                                className="ex-dynasty-chip"
                                aria-pressed={filters.era === "modern"}
                                onClick={() =>
                                    updateFilters({
                                        era: filters.era === "modern" ? "all" : "modern",
                                        dynasty: "all",
                                    })
                                }
                            >
                                现代
                            </button>
                        </div>
                    </div>

                    {filtersExpanded ? (
                        <div className="ex-filter-drawer-row">
                            <label className="ex-select-control">
                                <span>场馆</span>
                                <select
                                    aria-label="按场馆筛选"
                                    value={filters.museum}
                                    onChange={(e) => updateFilters({ museum: e.target.value })}
                                >
                                    <option value="">全部场馆（{museumOptions.length}）</option>
                                    {museumOptions.map((item) => (
                                        <option key={item.museum} value={item.museum}>
                                            {item.museum}（{item.count}）
                                        </option>
                                    ))}
                                </select>
                            </label>

                            <label className="ex-select-control">
                                <span>排序</span>
                                <select
                                    aria-label="排序方式"
                                    value={filters.sort}
                                    onChange={(e) => updateFilters({ sort: e.target.value as SortMode })}
                                >
                                    <option value="priority">综合优先（大馆·古代·短展期）</option>
                                    <option value="shortest_run">展期最短优先</option>
                                    <option value="ending_soon">即将闭幕优先</option>
                                    <option value="newest">最新开展优先</option>
                                </select>
                            </label>

                            <button
                                type="button"
                                className="ex-toggle-btn"
                                aria-pressed={filters.fee === "free"}
                                onClick={() =>
                                    updateFilters({ fee: filters.fee === "free" ? "all" : "free" })
                                }
                            >
                                仅看免费
                            </button>

                            <div className="ex-date-inline">
                                <span>日期</span>
                                <input
                                    type="date"
                                    aria-label="开始日期"
                                    value={filters.customStart}
                                    onChange={(e) => updateFilters({ customStart: e.target.value })}
                                />
                                <span>–</span>
                                <input
                                    type="date"
                                    aria-label="结束日期"
                                    value={filters.customEnd}
                                    onChange={(e) => updateFilters({ customEnd: e.target.value })}
                                />
                            </div>

                            {advancedFilterCount > 0 ? (
                                <button
                                    type="button"
                                    className="ex-link-btn ml-auto"
                                    onClick={() =>
                                        updateFilters({
                                            museum: "",
                                            fee: "all",
                                            sort: "priority",
                                            customStart: "",
                                            customEnd: "",
                                        })
                                    }
                                >
                                    重置
                                </button>
                            ) : null}
                        </div>
                    ) : null}

                    {loading || (filters.tab === "archive" && archiveLoading && !archiveLoaded) ? (
                        <div className="ex-skeleton-grid" aria-busy="true" aria-label="正在加载展讯">
                            {Array.from({ length: 6 }).map((_, idx) => (
                                <div key={`skeleton-${idx}`} className="ex-skeleton-card" />
                            ))}
                        </div>
                    ) : filters.tab === "archive" && archiveError ? (
                        <div className="ex-empty">
                            <h3>往期归档暂时无法读取</h3>
                            <p>{archiveError}</p>
                            <div className="ex-empty-actions">
                                <button
                                    type="button"
                                    className="ex-btn-primary"
                                    onClick={() => void ensureArchiveLoaded()}
                                >
                                    重试加载归档
                                </button>
                            </div>
                        </div>
                    ) : filteredEvents.length === 0 ? (
                        <div className="ex-empty">
                            <h3>当前条件下暂无展览</h3>
                            <p>
                                {filters.tab === "closing"
                                    ? `${scopeLabel}近期没有即将闭幕的临展，可以切到「正在展出」看看。`
                                    : "可以放宽筛选条件，或切换到其他城市与展期。"}
                            </p>
                            <div className="ex-empty-actions">
                                {alternateSuggestion ? (
                                    <button
                                        type="button"
                                        className="ex-btn-primary"
                                        onClick={alternateSuggestion.apply}
                                    >
                                        在「{alternateSuggestion.label}」查看 {alternateSuggestion.count} 场
                                    </button>
                                ) : null}
                                {hasActiveSubFilters ? (
                                    <button
                                        type="button"
                                        className="ex-btn-secondary"
                                        onClick={() =>
                                            updateFilters({
                                                era: "all",
                                                lens: "all",
                                                dynasty: "all",
                                                query: "",
                                                museum: "",
                                                fee: "all",
                                                sort: "priority",
                                                customStart: "",
                                                customEnd: "",
                                            })
                                        }
                                    >
                                        重置筛选
                                    </button>
                                ) : null}
                                {filters.city ? (
                                    <button
                                        type="button"
                                        className="ex-btn-secondary"
                                        onClick={() => updateFilters({ city: "", museum: "" })}
                                    >
                                        查看{filters.region === "overseas" ? "全部海外" : "全部国内"}
                                    </button>
                                ) : null}
                            </div>
                        </div>
                    ) : viewMode === "artifacts" ? (
                        <ArtifactWall
                            events={filteredEvents}
                            todayIso={todayIso}
                            dynasty={filters.dynasty ?? "all"}
                            showCity={!filters.city}
                            wishlistSet={wishlistSet}
                            visitedSet={visitedSet}
                            onSelectArtifact={(ev, url) => openExhibitionDetail(ev, url)}
                            onToggleWish={toggleWish}
                        />
                    ) : viewMode === "timeline" ? (
                        <TimelineView
                            events={filteredEvents}
                            todayIso={todayIso}
                            scopeLabel={scopeLabel}
                            showCity={!filters.city}
                            wishlistSet={wishlistSet}
                            visitedSet={visitedSet}
                            onSelectEvent={(ev) => openExhibitionDetail(ev)}
                            onToggleWish={toggleWish}
                        />
                    ) : viewMode === "museum" ? (
                        <>
                            <MuseumGroupList
                                groups={museumGroups}
                                todayIso={todayIso}
                                showCity={!filters.city}
                                wishlistSet={wishlistSet}
                                visitedSet={visitedSet}
                                onSelectEvent={(ev) => openExhibitionDetail(ev)}
                                onToggleWish={toggleWish}
                                onPackMuseum={addManyWish}
                            />
                            <div className="ex-pagination ex-num">
                                <span>
                                    {museumGroups.length} 座场馆 · {filteredEvents.length} 场展览
                                </span>
                            </div>
                        </>
                    ) : (
                        <>
                            {showHeroSpotlight ? (
                                <HeroSpotlight
                                    candidates={heroCandidates}
                                    todayIso={todayIso}
                                    wishlistSet={wishlistSet}
                                    visitedSet={visitedSet}
                                    onSelectEvent={(ev) => openExhibitionDetail(ev)}
                                    onToggleWish={toggleWish}
                                    onActiveEventChange={setActiveHeroId}
                                />
                            ) : null}

                            <div className="ex-editorial-grid">
                                {visibleEvents.map((event, idx) => (
                                    <ExhibitionCard
                                        key={event.id}
                                        event={event}
                                        todayIso={todayIso}
                                        showCity={!filters.city}
                                        wished={wishlistSet.has(event.id)}
                                        visited={visitedSet.has(event.id)}
                                        weekendMode={filters.tab === "weekend"}
                                        featured={idx < 2}
                                        revealIndex={idx}
                                        onSelect={(ev) => openExhibitionDetail(ev)}
                                        onToggleWish={toggleWish}
                                    />
                                ))}
                            </div>

                            <div className="ex-pagination ex-num">
                                <span>
                                    显示 {visibleEvents.length + (showHeroSpotlight ? 1 : 0)} / {filteredEvents.length} 场
                                </span>
                                {visibleEvents.length < gridSourceEvents.length ? (
                                    <button
                                        type="button"
                                        className="ex-load-more-btn"
                                        onClick={() => setVisibleLimit((n) => n + PAGE_STEP)}
                                    >
                                        加载更多（剩余 {gridSourceEvents.length - visibleEvents.length} 场）
                                    </button>
                                ) : null}
                            </div>
                        </>
                    )}
                </section>
            </div>

            <ExhibitionDetailDrawer
                event={selectedEvent}
                todayIso={todayIso}
                wished={selectedEvent ? wishlistSet.has(selectedEvent.id) : false}
                visited={selectedEvent ? visitedSet.has(selectedEvent.id) : false}
                sameMuseumEvents={sameMuseumEvents}
                initialArtifactUrl={selectedArtifactUrl}
                positionLabel={
                    selectedIndex >= 0 ? `${selectedIndex + 1} / ${filteredEvents.length}` : undefined
                }
                hasPrev={selectedIndex > 0}
                hasNext={selectedIndex >= 0 && selectedIndex < filteredEvents.length - 1}
                onPrev={() => {
                    if (selectedIndex > 0) openExhibitionDetail(filteredEvents[selectedIndex - 1]);
                }}
                onNext={() => {
                    if (selectedIndex >= 0 && selectedIndex < filteredEvents.length - 1) {
                        openExhibitionDetail(filteredEvents[selectedIndex + 1]);
                    }
                }}
                onSelectSiblingEvent={(sibling) => openExhibitionDetail(sibling)}
                onClose={() => {
                    setSelectedEvent(null);
                    setSelectedArtifactUrl("");
                }}
                onToggleWish={toggleWish}
                onToggleVisited={toggleVisited}
                onFilterByMuseum={(event) => {
                    updateFilters({
                        region: event.region,
                        city: event.city,
                        museum: event.museum,
                        tab: "ongoing",
                        kind: "all",
                    });
                    setViewMode("museum");
                }}
            />

            <ChecklistDrawer
                open={checklistOpen}
                todayIso={todayIso}
                isDark={isDark}
                wishlistEvents={wishlistEvents}
                visitedEvents={visitedEvents}
                archiveLoading={archiveLoading}
                onClose={() => setChecklistOpen(false)}
                onSelectEvent={(ev) => openExhibitionDetail(ev)}
                onToggleWish={toggleWish}
                onToggleVisited={toggleVisited}
                onClearWishlist={clearWishlist}
                onExportBackup={exportBackupJson}
                onImportBackupText={mergeBackupText}
            />
        </main>
    );
};

export default MuseumEventRadar;
