import type {
    ArtifactCardItem,
    ChecklistCityGroup,
    CitySummary,
    CuratorialLens,
    DynastyKey,
    ExhibitionChecklistState,
    ExhibitionEra,
    ExhibitionFilters,
    ExhibitionItem,
    ExhibitionTiming,
    ExternalMapLink,
    MuseumGroup,
    MuseumTier,
    PassportMuseumStamp,
    PassportStats,
    RegionFilter,
    WeekendAvailability,
} from "./types";

export const CHECKLIST_STORAGE_KEY = "museum_events_checklist_v2";
export const LEGACY_FAVORITES_STORAGE_KEY = "museum_favorites";
export const PREFS_STORAGE_KEY = "museum_events_prefs_v2";

// Era ranking strictly follows: 古代 > 当代 > 现代 > 其他
export const ERA_WEIGHT: Record<ExhibitionEra, number> = {
    ancient: 20,
    contemporary: 11,
    modern: 5,
    other: 1,
};

export const ERA_LABELS: Record<ExhibitionEra, string> = {
    ancient: "古代",
    contemporary: "当代",
    modern: "现代",
    other: "",
};

// Museum tier ranking: 4 核心大馆 > 3 重点馆 > 2 常规馆 > 1 商业/画廊空间
export const MUSEUM_TIER_WEIGHT: Record<MuseumTier, number> = {
    4: 44,
    3: 30,
    2: 14,
    1: 2,
};

export function getMuseumTier(event: Pick<ExhibitionItem, "museum_tier">): MuseumTier {
    const t = event.museum_tier;
    if (t === 4 || t === 3 || t === 2 || t === 1) return t;
    return 2;
}

export function getExhibitionEra(event: Pick<ExhibitionItem, "era">): ExhibitionEra {
    const era = event.era;
    if (era === "ancient" || era === "contemporary" || era === "modern" || era === "other") {
        return era;
    }
    return "other";
}

export function getEraLabel(event: Pick<ExhibitionItem, "era">): string {
    return ERA_LABELS[getExhibitionEra(event)];
}

export function getExhibitionDurationDays(
    event: Pick<ExhibitionItem, "start_date" | "end_date" | "is_permanent">,
): number | null {
    if (event.is_permanent) return null;
    const span = diffDays(event.start_date, event.end_date);
    if (span === null || span < 0) return null;
    return span + 1;
}

export function getDurationPriorityBonus(
    event: Pick<ExhibitionItem, "start_date" | "end_date" | "is_permanent">,
): number {
    if (event.is_permanent) return -30;
    const days = getExhibitionDurationDays(event);
    if (days === null) return 0;
    if (days <= 45) return 14;
    if (days <= 100) return 10;
    if (days <= 190) return 6;
    if (days <= 365) return 0;
    if (days <= 730) return -12;
    return -22;
}

export function getExhibitionPriorityScore(event: ExhibitionItem, todayIso: string): number {
    const tierWeight = MUSEUM_TIER_WEIGHT[getMuseumTier(event)];
    const eraWeight = ERA_WEIGHT[getExhibitionEra(event)];
    const durationBonus = getDurationPriorityBonus(event);
    let urgencyBonus = 0;
    if (!event.is_permanent) {
        const timing = getExhibitionTiming(event, todayIso);
        if (timing.daysRemaining !== null && timing.daysRemaining >= 0) {
            if (timing.daysRemaining <= 7) urgencyBonus = 6;
            else if (timing.daysRemaining <= 14) urgencyBonus = 3;
        }
    }
    return tierWeight + eraWeight + durationBonus + urgencyBonus;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const FEATURED_DOMESTIC_CITIES = [
    "北京", "上海", "广州", "深圳", "杭州", "苏州", "南京", "成都", "西安", "武汉",
    "天津", "太原", "合肥", "济南", "郑州", "洛阳", "长沙", "重庆", "宁波", "厦门",
];

export const FEATURED_OVERSEAS_CITIES = [
    "东京", "巴黎", "伦敦", "纽约", "柏林", "大阪", "京都·奈良", "新加坡",
    "华盛顿", "苏黎世", "悉尼", "名古屋", "日内瓦", "温哥华",
];

export function toLocalIsoDate(dt: Date = new Date()): string {
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const d = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function isoToUtcMs(iso: string): number | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || "").trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const ms = Date.UTC(year, month - 1, day);
    const check = new Date(ms);
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
        return null;
    }
    return ms;
}

export function diffDays(fromIso: string, toIso: string): number | null {
    const a = isoToUtcMs(fromIso);
    const b = isoToUtcMs(toIso);
    if (a === null || b === null) return null;
    return Math.round((b - a) / DAY_MS);
}

export function addDaysIso(iso: string, delta: number): string {
    const ms = isoToUtcMs(iso);
    if (ms === null) return iso;
    const dt = new Date(ms + delta * DAY_MS);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

export function getIsoWeekday(iso: string): number {
    const ms = isoToUtcMs(iso);
    if (ms === null) return new Date().getDay();
    return new Date(ms).getUTCDay();
}

export function formatShortDate(iso: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || "").trim());
    if (!match) return iso || "";
    return `${Number(match[2])}.${match[3]}`;
}

export function formatFullDate(iso: string): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || "").trim());
    if (!match) return iso || "";
    return `${match[1]}.${match[2]}.${match[3]}`;
}

export function formatEventDateRange(event: Pick<ExhibitionItem, "start_date" | "end_date" | "is_permanent">): string {
    if (event.is_permanent) return "常设陈列";
    if (!event.start_date && !event.end_date) return "展期待公布";
    const startYear = event.start_date.slice(0, 4);
    const endYear = event.end_date.slice(0, 4);
    if (startYear && endYear && startYear !== endYear) {
        return `${formatFullDate(event.start_date)} – ${formatFullDate(event.end_date)}`;
    }
    return `${formatShortDate(event.start_date)} – ${formatShortDate(event.end_date)}`;
}

export function getUpcomingWeekendRange(todayIso: string): {
    start: string;
    end: string;
    label: string;
    includesSat: boolean;
    includesSun: boolean;
} {
    const weekday = getIsoWeekday(todayIso);
    if (weekday === 0) {
        return {
            start: todayIso,
            end: todayIso,
            label: `今天周日（${formatShortDate(todayIso)}）`,
            includesSat: false,
            includesSun: true,
        };
    }
    if (weekday === 6) {
        const sun = addDaysIso(todayIso, 1);
        return {
            start: todayIso,
            end: sun,
            label: `本周末（${formatShortDate(todayIso)}–${formatShortDate(sun)}）`,
            includesSat: true,
            includesSun: true,
        };
    }
    const sat = addDaysIso(todayIso, 6 - weekday);
    const sun = addDaysIso(todayIso, 7 - weekday);
    return {
        start: sat,
        end: sun,
        label: `本周末（${formatShortDate(sat)}–${formatShortDate(sun)}）`,
        includesSat: true,
        includesSun: true,
    };
}

export function getWeekendAvailability(
    closedWeekdays: number[],
    includesSat = true,
    includesSun = true,
): WeekendAvailability {
    const closedSat = !includesSat || closedWeekdays.includes(6);
    const closedSun = !includesSun || closedWeekdays.includes(0);
    if (closedSat && closedSun) return "closed";
    if (!closedSat && !closedSun) return "both";
    if (!closedSat) return "sat_only";
    return "sun_only";
}

export function getExhibitionTiming(event: ExhibitionItem, todayIso: string): ExhibitionTiming {
    const todayWeekday = getIsoWeekday(todayIso);
    const closedToday = event.closed_weekdays.includes(todayWeekday);
    const weekend = getUpcomingWeekendRange(todayIso);
    const weekendAvailability = getWeekendAvailability(
        event.closed_weekdays,
        weekend.includesSat,
        weekend.includesSun,
    );

    if (event.is_permanent) {
        return {
            phase: "permanent",
            daysRemaining: null,
            daysToStart: null,
            progress: 0.5,
            badgeLabel: "常设陈列",
            isUrgent: false,
            isClosingSoon: false,
            isNewOpening: false,
            closedToday,
            weekendAvailability,
        };
    }

    const daysToStart = diffDays(todayIso, event.start_date);
    const daysRemaining = diffDays(todayIso, event.end_date);

    if (daysRemaining !== null && daysRemaining < 0) {
        return {
            phase: "ended",
            daysRemaining,
            daysToStart,
            progress: 1,
            badgeLabel: "已结束",
            isUrgent: false,
            isClosingSoon: false,
            isNewOpening: false,
            closedToday,
            weekendAvailability,
        };
    }

    if (daysToStart !== null && daysToStart > 0) {
        return {
            phase: "upcoming",
            daysRemaining,
            daysToStart,
            progress: 0,
            badgeLabel: daysToStart === 1 ? "明日开展" : `${daysToStart} 天后开展`,
            isUrgent: false,
            isClosingSoon: false,
            isNewOpening: false,
            closedToday,
            weekendAvailability,
        };
    }

    const totalSpan = diffDays(event.start_date, event.end_date);
    const elapsed = diffDays(event.start_date, todayIso);
    const progress =
        totalSpan !== null && totalSpan > 0 && elapsed !== null
            ? Math.max(0.02, Math.min(1, elapsed / totalSpan))
            : 0.5;
    const isUrgent = daysRemaining !== null && daysRemaining <= 7;
    const isClosingSoon = daysRemaining !== null && daysRemaining <= 14;
    const isNewOpening = elapsed !== null && elapsed >= 0 && elapsed <= 14;

    let badgeLabel = "正在展出";
    if (daysRemaining === 0) badgeLabel = "今日闭幕";
    else if (daysRemaining === 1) badgeLabel = "明日闭幕";
    else if (daysRemaining !== null && daysRemaining <= 7) badgeLabel = `仅剩 ${daysRemaining} 天`;
    else if (daysRemaining !== null && daysRemaining <= 14) badgeLabel = `剩 ${daysRemaining} 天`;
    else if (isNewOpening) badgeLabel = "近期新展";

    return {
        phase: isClosingSoon ? "closing_soon" : "ongoing",
        daysRemaining,
        daysToStart,
        progress,
        badgeLabel,
        isUrgent,
        isClosingSoon,
        isNewOpening,
        closedToday,
        weekendAvailability,
    };
}

export function dateRangeOverlaps(
    event: Pick<ExhibitionItem, "start_date" | "end_date" | "is_permanent">,
    rangeStart: string,
    rangeEnd: string,
): boolean {
    if (!rangeStart && !rangeEnd) return true;
    if (event.is_permanent) {
        if (rangeEnd && event.start_date && event.start_date > rangeEnd) return false;
        return true;
    }
    if (rangeStart && event.end_date && event.end_date < rangeStart) return false;
    if (rangeEnd && event.start_date && event.start_date > rangeEnd) return false;
    return true;
}

export function normalizeQueryTokens(query: string): string[] {
    return (query || "")
        .normalize("NFKC")
        .toLowerCase()
        .trim()
        .split(/\s+/)
        .filter(Boolean);
}

export function matchesSearchQuery(event: ExhibitionItem, tokens: string[]): boolean {
    if (!tokens.length) return true;
    const haystack = [
        event.title,
        event.museum,
        event.hall,
        event.city,
        event.area,
        event.address,
        ...event.highlights,
        ...(event.gallery ?? []).map((g) => g.caption),
    ]
        .join(" ")
        .normalize("NFKC")
        .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
}

export const DYNASTY_OPTIONS: Array<{ key: Exclude<DynastyKey, "all">; label: string; pattern: RegExp }> = [
    {
        key: "shang_zhou",
        label: "商周",
        pattern: /商代|商朝|殷墟|殷商|妇好|西周|东周|春秋|战国|先秦|夏商周|三星堆|良渚|青铜器|甲骨|吴越/,
    },
    {
        key: "qin_han",
        label: "秦汉",
        pattern: /秦代|秦朝|秦始皇|兵马俑|汉代|西汉|东汉|马王堆|两汉|汉画像|海昏侯/,
    },
    {
        key: "wei_tang",
        label: "魏晋唐",
        pattern: /三国|魏晋|南北朝|北魏|北齐|北周|隋代|唐代|盛唐|敦煌|莫高窟|丝绸之路|吐蕃|长安/,
    },
    {
        key: "song_yuan",
        label: "宋元",
        pattern: /五代|宋代|北宋|南宋|两宋|辽代|金代|西夏|元代|宋画|富春山居|永乐宫|黄公望|苏轼/,
    },
    {
        key: "ming_qing",
        label: "明清",
        pattern: /明代|清代|明清|永乐|万历|宣德|康熙|雍正|乾隆|故宫|紫禁城|御窑|景德镇|凤冠|江南/,
    },
    {
        key: "world_classic",
        label: "浮世·欧亚",
        pattern: /江户|室町|镰仓|平安|浮世绘|茶道|茶碗|古埃及|古希腊|古罗马|文艺复兴|巴洛克|印象派|中世纪|波斯|犍陀罗|美索不达米亚/,
    },
];

export function isNightOpenEvent(event: Pick<ExhibitionItem, "open_hours" | "hours_summary">): boolean {
    const raw = `${event.open_hours || ""} ${event.hours_summary || ""}`;
    return /(?:19:30|20:|21:|22:|夜场|延时|延长开放|夜间)/.test(raw);
}

export function getEventDynasties(event: ExhibitionItem): Array<Exclude<DynastyKey, "all">> {
    const text = [
        event.title,
        ...event.highlights,
        ...(event.gallery ?? []).map((g) => g.caption),
    ].join(" ");
    const out: Array<Exclude<DynastyKey, "all">> = [];
    for (const item of DYNASTY_OPTIONS) {
        if (item.pattern.test(text)) {
            out.push(item.key);
        }
    }
    return out;
}

export function matchesDynastyText(text: string, dynasty: DynastyKey): boolean {
    if (dynasty === "all") return true;
    const target = DYNASTY_OPTIONS.find((item) => item.key === dynasty);
    return target ? target.pattern.test(text) : true;
}

export function buildMuseumEventCountMap(events: ExhibitionItem[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const event of events) {
        const key = `${event.city}||${event.museum}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
}

export function matchesCuratorialLens(
    event: ExhibitionItem,
    lens: CuratorialLens | undefined,
    museumCounts?: Map<string, number>,
): boolean {
    if (!lens || lens === "all") return true;
    if (lens === "night") return isNightOpenEvent(event);
    if (lens === "free_flagship") return event.fee_type === "free" && getMuseumTier(event) >= 3;
    if (lens === "short_run") {
        if (event.is_permanent) return false;
        const days = getExhibitionDurationDays(event);
        return days !== null && days >= 0 && days <= 65;
    }
    if (lens === "multi_museum") {
        const key = `${event.city}||${event.museum}`;
        return (museumCounts?.get(key) ?? 0) >= 3;
    }
    return true;
}

export function buildCitySummaries(
    events: ExhibitionItem[],
    todayIso: string,
    regionFilter: RegionFilter = "all",
): CitySummary[] {
    const map = new Map<string, CitySummary>();
    for (const event of events) {
        if (regionFilter !== "all" && event.region !== regionFilter) continue;
        const timing = getExhibitionTiming(event, todayIso);
        if (timing.phase === "ended") continue;
        const key = `${event.region}:${event.city}`;
        const existing = map.get(key) || {
            city: event.city,
            region: event.region,
            area: event.area,
            totalCount: 0,
            temporaryCount: 0,
            closingSoonCount: 0,
        };
        existing.totalCount += 1;
        if (!event.is_permanent) existing.temporaryCount += 1;
        if (timing.isClosingSoon) existing.closingSoonCount += 1;
        map.set(key, existing);
    }

    const orderRank = (item: CitySummary): number => {
        const list = item.region === "overseas" ? FEATURED_OVERSEAS_CITIES : FEATURED_DOMESTIC_CITIES;
        const idx = list.indexOf(item.city);
        return idx === -1 ? 999 : idx;
    };

    return [...map.values()].sort((a, b) => {
        if (b.temporaryCount !== a.temporaryCount) return b.temporaryCount - a.temporaryCount;
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        const rankDelta = orderRank(a) - orderRank(b);
        if (rankDelta !== 0) return rankDelta;
        return a.city.localeCompare(b.city, "zh-CN");
    });
}

export function filterExhibitions(
    events: ExhibitionItem[],
    filters: ExhibitionFilters,
    todayIso: string,
): ExhibitionItem[] {
    const tokens = normalizeQueryTokens(filters.query);
    const weekend = getUpcomingWeekendRange(todayIso);
    const activeLens = filters.lens ?? "all";
    const activeDynasty = filters.dynasty ?? "all";
    const museumCounts =
        activeLens === "multi_museum"
            ? buildMuseumEventCountMap(
                  events.filter((e) => {
                      if (filters.region !== "all" && e.region !== filters.region) return false;
                      if (filters.city && e.city !== filters.city) return false;
                      return getExhibitionTiming(e, todayIso).phase !== "ended";
                  }),
              )
            : undefined;

    const matched = events.filter((event) => {
        if (filters.region !== "all" && event.region !== filters.region) return false;
        if (filters.city && event.city !== filters.city) return false;
        if (filters.era !== "all" && getExhibitionEra(event) !== filters.era) return false;
        if (activeDynasty !== "all" && !getEventDynasties(event).includes(activeDynasty)) return false;
        if (!matchesCuratorialLens(event, activeLens, museumCounts)) return false;
        if (filters.museum && event.museum !== filters.museum) return false;
        if (filters.fee === "free" && event.fee_type !== "free") return false;
        if (!matchesSearchQuery(event, tokens)) return false;
        if ((filters.customStart || filters.customEnd) && !dateRangeOverlaps(event, filters.customStart, filters.customEnd)) {
            return false;
        }

        // Apply 特展 / 常设 filter on tabs that can show both
        if (filters.tab === "ongoing" || filters.tab === "weekend") {
            if (filters.kind === "special" && event.is_permanent) return false;
            if (filters.kind === "permanent" && !event.is_permanent) return false;
        }

        const timing = getExhibitionTiming(event, todayIso);
        switch (filters.tab) {
            case "ongoing":
                if (event.is_permanent) return timing.phase === "permanent";
                return timing.phase === "ongoing" || timing.phase === "closing_soon";
            case "weekend":
                return (
                    timing.phase !== "ended" &&
                    timing.weekendAvailability !== "closed" &&
                    dateRangeOverlaps(event, weekend.start, weekend.end)
                );
            case "closing":
                return !event.is_permanent && timing.daysRemaining !== null && timing.daysRemaining >= 0 && timing.daysRemaining <= 21;
            case "upcoming":
                return timing.phase === "upcoming";
            case "archive":
                return timing.phase === "ended";
            default:
                return true;
        }
    });

    const compareDuration = (a: ExhibitionItem, b: ExhibitionItem): number => {
        const da = getExhibitionDurationDays(a) ?? Number.MAX_SAFE_INTEGER;
        const db = getExhibitionDurationDays(b) ?? Number.MAX_SAFE_INTEGER;
        return da - db;
    };

    const comparePriority = (a: ExhibitionItem, b: ExhibitionItem): number => {
        const scoreDelta = getExhibitionPriorityScore(b, todayIso) - getExhibitionPriorityScore(a, todayIso);
        if (scoreDelta !== 0) return scoreDelta;
        const durationDelta = compareDuration(a, b);
        if (durationDelta !== 0) return durationDelta;
        const tierDelta = getMuseumTier(b) - getMuseumTier(a);
        if (tierDelta !== 0) return tierDelta;
        const eraDelta = ERA_WEIGHT[getExhibitionEra(b)] - ERA_WEIGHT[getExhibitionEra(a)];
        if (eraDelta !== 0) return eraDelta;
        return 0;
    };

    return matched.sort((a, b) => {
        if (filters.tab === "archive") {
            if (filters.sort === "priority") {
                const p = comparePriority(a, b);
                if (p !== 0) return p;
            }
            if (filters.sort === "shortest_run") {
                const d = compareDuration(a, b);
                if (d !== 0) return d;
            }
            return (b.end_date || "").localeCompare(a.end_date || "") || a.title.localeCompare(b.title, "zh-CN");
        }
        if (filters.tab === "upcoming") {
            if (filters.sort === "priority") {
                const p = comparePriority(a, b);
                if (p !== 0) return p;
            }
            if (filters.sort === "shortest_run") {
                const d = compareDuration(a, b);
                if (d !== 0) return d;
            }
            return (a.start_date || "9999-12-31").localeCompare(b.start_date || "9999-12-31") || a.title.localeCompare(b.title, "zh-CN");
        }
        if (filters.tab === "closing") {
            if (filters.sort === "priority") {
                const p = comparePriority(a, b);
                if (p !== 0) return p;
            }
            if (filters.sort === "shortest_run") {
                const d = compareDuration(a, b);
                if (d !== 0) return d;
            }
            return (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31") || a.title.localeCompare(b.title, "zh-CN");
        }

        // For ongoing / weekend: special exhibitions ALWAYS come before permanent ones
        if (a.is_permanent !== b.is_permanent) return a.is_permanent ? 1 : -1;

        if (filters.sort === "shortest_run") {
            return (
                compareDuration(a, b) ||
                comparePriority(a, b) ||
                (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31")
            );
        }
        if (filters.sort === "newest") {
            return (
                (b.start_date || "").localeCompare(a.start_date || "") ||
                comparePriority(a, b) ||
                (a.end_date || "").localeCompare(b.end_date || "")
            );
        }
        if (filters.sort === "ending_soon") {
            return (
                (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31") ||
                comparePriority(a, b)
            );
        }
        // Default: priority (flagship museums, Ancient > Contemporary > Modern, short runs first, long/permanent last)
        return (
            comparePriority(a, b) ||
            (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31") ||
            (b.start_date || "").localeCompare(a.start_date || "")
        );
    });
}

export function getLastCallEvents(
    events: ExhibitionItem[],
    region: RegionFilter,
    city: string,
    todayIso: string,
    limit = 6,
): ExhibitionItem[] {
    return events
        .filter((event) => {
            if (region !== "all" && event.region !== region) return false;
            if (city && event.city !== city) return false;
            if (event.is_permanent) return false;
            const timing = getExhibitionTiming(event, todayIso);
            return timing.daysRemaining !== null && timing.daysRemaining >= 0 && timing.daysRemaining <= 14;
        })
        .sort(
            (a, b) =>
                getExhibitionPriorityScore(b, todayIso) - getExhibitionPriorityScore(a, todayIso) ||
                (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31"),
        )
        .slice(0, limit);
}

export function groupExhibitionsByMuseum(events: ExhibitionItem[], todayIso: string): MuseumGroup[] {
    const groups = new Map<string, MuseumGroup>();
    for (const event of events) {
        const key = `${event.city}|${event.museum}`;
        const timing = getExhibitionTiming(event, todayIso);
        const tier = getMuseumTier(event);
        const eraWeight = ERA_WEIGHT[getExhibitionEra(event)];
        const existing = groups.get(key);
        if (existing) {
            existing.events.push(event);
            if (tier > existing.museumTier) existing.museumTier = tier;
            if (eraWeight > existing.topEraWeight) existing.topEraWeight = eraWeight;
            if (timing.isUrgent) existing.hasUrgent = true;
            if (!event.is_permanent && event.end_date && event.end_date < existing.earliestEndDate) {
                existing.earliestEndDate = event.end_date;
            }
            if (!existing.address && event.address) existing.address = event.address;
            if (!existing.closed_note && event.closed_note) {
                existing.closed_note = event.closed_note;
                existing.closed_weekdays = event.closed_weekdays;
                existing.closedToday = timing.closedToday;
            }
            if (!existing.hours_summary && event.hours_summary) existing.hours_summary = event.hours_summary;
        } else {
            groups.set(key, {
                key,
                museum: event.museum,
                museumTier: tier,
                topEraWeight: eraWeight,
                city: event.city,
                region: event.region,
                area: event.area,
                address: event.address,
                closed_note: event.closed_note,
                closed_weekdays: event.closed_weekdays,
                closedToday: timing.closedToday,
                hours_summary: event.hours_summary,
                events: [event],
                hasUrgent: timing.isUrgent,
                earliestEndDate: event.is_permanent ? "9999-12-31" : (event.end_date || "9999-12-31"),
            });
        }
    }

    // Sort exhibitions within each museum: special first, then shorter runs & Ancient > Contemporary > Modern
    for (const group of groups.values()) {
        group.events.sort((a, b) => {
            if (a.is_permanent !== b.is_permanent) return a.is_permanent ? 1 : -1;
            const scoreDelta = getExhibitionPriorityScore(b, todayIso) - getExhibitionPriorityScore(a, todayIso);
            if (scoreDelta !== 0) return scoreDelta;
            const da = getExhibitionDurationDays(a) ?? Number.MAX_SAFE_INTEGER;
            const db = getExhibitionDurationDays(b) ?? Number.MAX_SAFE_INTEGER;
            if (da !== db) return da - db;
            return (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31");
        });
    }

    return [...groups.values()].sort((a, b) => {
        if (b.museumTier !== a.museumTier) return b.museumTier - a.museumTier;
        if (b.topEraWeight !== a.topEraWeight) return b.topEraWeight - a.topEraWeight;
        if (a.hasUrgent !== b.hasUrgent) return a.hasUrgent ? -1 : 1;
        if (b.events.length !== a.events.length) return b.events.length - a.events.length;
        return a.earliestEndDate.localeCompare(b.earliestEndDate) || a.museum.localeCompare(b.museum, "zh-CN");
    });
}

export function buildExternalMapLinks(
    target: Pick<ExhibitionItem, "museum" | "city" | "address" | "region">,
): ExternalMapLink[] {
    const query = target.address || `${target.city} ${target.museum}`.trim();
    const encodedQuery = encodeURIComponent(query);
    const encodedMuseum = encodeURIComponent(`${target.city} ${target.museum}`.trim());
    const encodedCity = encodeURIComponent(target.city);

    const amap: ExternalMapLink = {
        id: "amap",
        label: "高德地图",
        url: `https://uri.amap.com/search?query=${encodedQuery}`,
    };
    const baidu: ExternalMapLink = {
        id: "baidu",
        label: "百度地图",
        url: `https://api.map.baidu.com/place/search?query=${encodeURIComponent(target.address || target.museum)}&region=${encodedCity}&output=html`,
    };
    const apple: ExternalMapLink = {
        id: "apple",
        label: "Apple 地图",
        url: `https://maps.apple.com/?q=${encodedQuery}`,
    };
    const google: ExternalMapLink = {
        id: "google",
        label: "Google Maps",
        url: `https://www.google.com/maps/search/?api=1&query=${encodedMuseum || encodedQuery}`,
    };

    return target.region === "overseas" ? [google, apple, amap] : [amap, baidu, apple, google];
}

export function groupChecklistByCityAndMuseum(
    events: ExhibitionItem[],
    todayIso: string,
): ChecklistCityGroup[] {
    const cityMap = new Map<string, ChecklistCityGroup>();
    const sorted = events.slice().sort((a, b) => {
        if (a.is_permanent !== b.is_permanent) return a.is_permanent ? 1 : -1;
        return (a.end_date || "9999-12-31").localeCompare(b.end_date || "9999-12-31");
    });

    for (const event of sorted) {
        const timing = getExhibitionTiming(event, todayIso);
        const cityKey = `${event.region}:${event.city}`;
        let cityGroup = cityMap.get(cityKey);
        if (!cityGroup) {
            cityGroup = {
                city: event.city,
                region: event.region,
                area: event.area,
                museums: [],
            };
            cityMap.set(cityKey, cityGroup);
        }
        let museumEntry = cityGroup.museums.find((m) => m.museum === event.museum);
        if (!museumEntry) {
            museumEntry = {
                museum: event.museum,
                address: event.address,
                closed_note: event.closed_note,
                closedToday: timing.closedToday,
                events: [],
            };
            cityGroup.museums.push(museumEntry);
        }
        museumEntry.events.push(event);
    }

    return [...cityMap.values()].sort((a, b) => {
        if (a.region !== b.region) return a.region === "domestic" ? -1 : 1;
        return a.city.localeCompare(b.city, "zh-CN");
    });
}

export function buildChecklistPlainText(
    events: ExhibitionItem[],
    todayIso: string,
    title = "我的看展清单",
): string {
    const groups = groupChecklistByCityAndMuseum(events, todayIso);
    const lines: string[] = [
        `${title}（共 ${events.length} 场 · ${groups.length} 座城市）`,
        `整理于 ${formatFullDate(todayIso)}`,
        "",
    ];

    for (const cityGroup of groups) {
        const cityHeading = cityGroup.area ? `${cityGroup.city} · ${cityGroup.area}` : cityGroup.city;
        lines.push(`【${cityHeading}】`);
        for (const museum of cityGroup.museums) {
            const meta = [museum.closed_note, museum.address].filter(Boolean).join(" · ");
            lines.push(`  ■ ${museum.museum}${meta ? `（${meta}）` : ""}`);
            for (const event of museum.events) {
                const timing = getExhibitionTiming(event, todayIso);
                const urgency = timing.isClosingSoon ? `【${timing.badgeLabel}】` : "";
                const range = formatEventDateRange(event);
                const fee = event.fee_label ? ` · ${event.fee_label}` : "";
                lines.push(`    - ${urgency}${event.title}（${range}${fee}）`);
            }
        }
        lines.push("");
    }
    return lines.join("\n").trim();
}

export function getHdPosterUrl(url: string): string {
    if (!url) return "";
    if (/icity-static\.icitycdn\.com\/.*\/pic_head\/.*\/640x0$/i.test(url)) {
        return url.replace(/\/640x0$/i, "/1280x0");
    }
    return url;
}

export function createChecklistBackup(state: ExhibitionChecklistState) {
    return {
        schemaVersion: 1,
        catalog: "museum-events",
        exportedAt: new Date().toISOString(),
        wishlist: state.wishlist,
        visited: state.visited,
    };
}

export function parseChecklistBackup(rawText: string): ExhibitionChecklistState {
    let parsed: unknown;
    try {
        parsed = JSON.parse(rawText);
    } catch {
        throw new Error("备份文件不是有效的 JSON 格式。");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("备份文件格式不正确。");
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.catalog !== "museum-events" || obj.schemaVersion !== 1) {
        throw new Error("这不是受支持的临展雷达清单备份文件。");
    }
    const readArray = (field: unknown, name: string): string[] => {
        if (!Array.isArray(field)) throw new Error(`备份中的 ${name} 字段格式不正确。`);
        const out: string[] = [];
        const seen = new Set<string>();
        for (const item of field) {
            if (typeof item !== "string" || !item.trim()) {
                throw new Error(`备份中的 ${name} 包含无效编号。`);
            }
            if (!seen.has(item)) {
                seen.add(item);
                out.push(item);
            }
        }
        return out;
    };
    const visited = readArray(obj.visited, "visited");
    const visitedSet = new Set(visited);
    const wishlist = readArray(obj.wishlist, "wishlist").filter((id) => !visitedSet.has(id));
    return { wishlist, visited };
}

const GENERIC_GALLERY_CAPTION_RE = /^(?:展览海报|主视觉|展览现场|展厅现场|展厅一角|美术馆外景|博物馆外景|现场照片)$/i;

export function parseArtifactCaption(
    caption: string,
    fallbackTitle: string,
): { title: string; subtitle: string } {
    const clean = (caption || "").trim();
    if (!clean) return { title: fallbackTitle, subtitle: "" };
    const parts = clean
        .split(/[，,]\s*/)
        .map((p) => p.trim())
        .filter(Boolean);
    if (parts.length <= 1) {
        return { title: clean, subtitle: "" };
    }
    return {
        title: parts[0],
        subtitle: parts.slice(1).join(" · "),
    };
}

export function buildArtifactFeed(
    events: ExhibitionItem[],
    todayIso: string,
    dynasty: DynastyKey = "all",
    maxPerEvent = 6,
): ArtifactCardItem[] {
    const perEventBuckets: ArtifactCardItem[][] = [];

    for (const event of events) {
        const gallery = event.gallery ?? [];
        if (!gallery.length) continue;
        const timing = getExhibitionTiming(event, todayIso);
        const isFlagship = getMuseumTier(event) === 4;
        const seenUrls = new Set<string>();
        const bucket: ArtifactCardItem[] = [];

        // Prefer non-generic artifact captions; fall back to remaining photos if none
        const primary = gallery.filter(
            (g) => g.url && !GENERIC_GALLERY_CAPTION_RE.test((g.caption || "").trim()),
        );
        const ordered = primary.length ? primary : gallery;

        for (const item of ordered) {
            if (!item.url || seenUrls.has(item.url)) continue;
            seenUrls.add(item.url);
            const parsed = parseArtifactCaption(item.caption, event.title);
            bucket.push({
                key: `${event.id}::${item.url}`,
                url: item.url,
                caption: item.caption || event.title,
                title: parsed.title,
                subtitle: parsed.subtitle,
                event,
                timing,
                isFlagship,
            });
            if (bucket.length >= maxPerEvent) break;
        }

        if (bucket.length) {
            if (dynasty !== "all") {
                // Prioritize artifacts whose own caption explicitly names the selected dynasty
                bucket.sort((a, b) => {
                    const am = matchesDynastyText(a.caption, dynasty) ? 1 : 0;
                    const bm = matchesDynastyText(b.caption, dynasty) ? 1 : 0;
                    return bm - am;
                });
            }
            perEventBuckets.push(bucket);
        }
    }

    // Round-robin interleave so crown-jewel #1 artifact of each flagship show appears first
    const feed: ArtifactCardItem[] = [];
    for (let round = 0; round < maxPerEvent; round += 1) {
        let addedAny = false;
        for (const bucket of perEventBuckets) {
            if (round < bucket.length) {
                feed.push(bucket[round]);
                addedAny = true;
            }
        }
        if (!addedAny) break;
    }
    return feed;
}

export function getAvailableDatesInWindow(
    event: ExhibitionItem,
    startIso: string,
    endIso: string,
): { openDays: number; totalDays: number; closedOnAll: boolean } {
    const span = diffDays(startIso, endIso);
    if (span === null || span < 0) {
        return { openDays: 0, totalDays: 0, closedOnAll: false };
    }
    const cappedSpan = Math.min(span, 60);
    let openDays = 0;
    let overlappingDays = 0;
    for (let offset = 0; offset <= cappedSpan; offset += 1) {
        const dayIso = addDaysIso(startIso, offset);
        if (!dateRangeOverlaps(event, dayIso, dayIso)) continue;
        overlappingDays += 1;
        const wd = getIsoWeekday(dayIso);
        if (!event.closed_weekdays.includes(wd)) {
            openDays += 1;
        }
    }
    return {
        openDays,
        totalDays: overlappingDays,
        closedOnAll: overlappingDays > 0 && openDays === 0,
    };
}

function escapeIcsText(value: string): string {
    return (value || "")
        .replace(/\\/g, "\\\\")
        .replace(/\r?\n/g, "\\n")
        .replace(/,/g, "\\,")
        .replace(/;/g, "\\;");
}

function toIcsDateValue(iso: string): string {
    return (iso || "").replace(/-/g, "");
}

export function buildExhibitionIcs(
    events: ExhibitionItem[],
    todayIso: string,
    options?: {
        calendarName?: string;
        tripDateIso?: string;
    },
): string {
    const calName = options?.calendarName || "临展雷达 · 观展提醒";
    const dtStamp = `${toIcsDateValue(todayIso)}T090000Z`;
    const lines: string[] = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//MyWatermark//MuseumEventsRadar//ZH",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        `X-WR-CALNAME:${escapeIcsText(calName)}`,
    ];

    for (const event of events) {
        const timing = getExhibitionTiming(event, todayIso);
        let reminderDate = options?.tripDateIso || "";
        let summaryPrefix = "观展日程";

        if (!reminderDate) {
            if (!event.is_permanent && event.end_date && timing.phase !== "ended") {
                const daysLeft = diffDays(todayIso, event.end_date);
                if (daysLeft !== null && daysLeft > 7) {
                    reminderDate = addDaysIso(event.end_date, -7);
                    summaryPrefix = "闭幕前7天提醒";
                } else if (daysLeft !== null && daysLeft >= 1) {
                    reminderDate = addDaysIso(todayIso, 1);
                    summaryPrefix = "即将闭幕提醒";
                } else {
                    reminderDate = event.end_date;
                    summaryPrefix = "今日闭幕";
                }
            } else if (!event.is_permanent && event.start_date && timing.phase === "upcoming") {
                reminderDate = event.start_date;
                summaryPrefix = "新展开展";
            } else {
                const weekend = getUpcomingWeekendRange(todayIso);
                reminderDate = weekend.start;
                summaryPrefix = "周末观展";
            }
        }

        const nextDate = addDaysIso(reminderDate, 1);
        const location = [event.city, event.museum, event.hall, event.address].filter(Boolean).join(" · ");
        const descParts = [
            `展期：${formatEventDateRange(event)}`,
            event.open_hours ? `开放时间：${event.open_hours}` : "",
            event.fee ? `票务：${event.fee}` : "",
            event.address ? `地址：${event.address}` : "",
            event.source_url ? `详情：${event.source_url}` : "",
        ].filter(Boolean);

        lines.push("BEGIN:VEVENT");
        lines.push(`UID:${escapeIcsText(event.id)}-${toIcsDateValue(reminderDate)}@museum-events`);
        lines.push(`DTSTAMP:${dtStamp}`);
        lines.push(`DTSTART;VALUE=DATE:${toIcsDateValue(reminderDate)}`);
        lines.push(`DTEND;VALUE=DATE:${toIcsDateValue(nextDate)}`);
        lines.push(`SUMMARY:${escapeIcsText(`【${summaryPrefix}】${event.title}`)}`);
        lines.push(`LOCATION:${escapeIcsText(location)}`);
        lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
        if (event.source_url) {
            lines.push(`URL:${event.source_url}`);
        }
        lines.push("BEGIN:VALARM");
        lines.push("TRIGGER:-PT15H");
        lines.push("ACTION:DISPLAY");
        lines.push(`DESCRIPTION:${escapeIcsText(`观展提醒：${event.title}（${event.museum}）`)}`);
        lines.push("END:VALARM");
        lines.push("END:VEVENT");
    }

    lines.push("END:VCALENDAR");
    return `${lines.join("\r\n")}\r\n`;
}

export function downloadIcsFile(icsText: string, fileName: string): void {
    const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName.endsWith(".ics") ? fileName : `${fileName}.ics`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function computePassportStats(
    visitedEvents: ExhibitionItem[],
    wishlistEvents: ExhibitionItem[],
    todayIso: string,
): PassportStats {
    const cities = new Set<string>();
    const stampMap = new Map<string, PassportMuseumStamp>();
    const eraCounts = new Map<string, number>();
    const dynastyCounts = new Map<string, number>();

    for (const event of visitedEvents) {
        cities.add(event.city);
        const key = `${event.city}||${event.museum}`;
        const year = (event.end_date || event.start_date || todayIso).slice(0, 4) || todayIso.slice(0, 4);
        const existing = stampMap.get(key);
        if (existing) {
            existing.count += 1;
            if (year > existing.latestYear) existing.latestYear = year;
        } else {
            stampMap.set(key, {
                key,
                museum: event.museum,
                city: event.city,
                region: event.region,
                count: 1,
                latestYear: year,
                isFlagship: getMuseumTier(event) === 4,
            });
        }

        const eraLabel = getEraLabel(event);
        if (eraLabel) {
            eraCounts.set(eraLabel, (eraCounts.get(eraLabel) ?? 0) + 1);
        }
        for (const dynKey of getEventDynasties(event)) {
            const label = DYNASTY_OPTIONS.find((d) => d.key === dynKey)?.label;
            if (label) {
                dynastyCounts.set(label, (dynastyCounts.get(label) ?? 0) + 1);
            }
        }
    }

    const topEraLabel =
        [...eraCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    const topDynastyLabel =
        [...dynastyCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";

    let urgentWishlistCount = 0;
    for (const event of wishlistEvents) {
        const timing = getExhibitionTiming(event, todayIso);
        if (!event.is_permanent && timing.daysRemaining !== null && timing.daysRemaining >= 0 && timing.daysRemaining <= 21) {
            urgentWishlistCount += 1;
        }
    }

    const stamps = [...stampMap.values()].sort(
        (a, b) =>
            Number(b.isFlagship) - Number(a.isFlagship) ||
            b.count - a.count ||
            a.city.localeCompare(b.city, "zh-CN"),
    );

    return {
        cityCount: cities.size,
        museumCount: stampMap.size,
        exhibitionCount: visitedEvents.length,
        topEraLabel,
        topDynastyLabel,
        urgentWishlistCount,
        stamps,
    };
}
