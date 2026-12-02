import { resolveExternalAssetUrl } from "../../utils/asset-url";
import type { RelicEntry, RelicFilters, RelicImage, RelicSection } from "./types";

export const SECTION_META: Record<
    "all" | RelicSection,
    { label: string; shortLabel: string; subtitle: string }
> = {
    all: {
        label: "全部图录",
        shortLabel: "全部",
        subtitle: "文物单品、观展手记与访古行迹总目",
    },
    artifact: {
        label: "文物单品",
        shortLabel: "文物",
        subtitle: "单件器物、书画特写与考据展签",
    },
    exhibition: {
        label: "观展手记",
        shortLabel: "展览",
        subtitle: "全国博物馆临展长评、专题组图与看展编号档案",
    },
    heritage: {
        label: "访古行迹",
        shortLabel: "访古",
        subtitle: "唐陵石刻、摩崖造像、石窟古建与国保单位实地记录",
    },
};

export const DYNASTY_ORDER: readonly string[] = [
    "史前/新石器",
    "夏商",
    "西周",
    "春秋战国",
    "秦汉",
    "魏晋南北朝",
    "隋唐五代",
    "宋辽金西夏",
    "元",
    "明",
    "清及近代",
    "未详/跨朝代",
];

export const CATEGORY_ORDER: readonly string[] = [
    "书画碑帖",
    "青铜器",
    "玉器",
    "陶瓷器",
    "造像石刻",
    "金银器",
    "漆木竹骨",
    "织绣服饰",
    "古建石刻",
    "特展手记",
    "综合器物",
];

export const DEFAULT_FILTERS: RelicFilters = {
    section: "all",
    query: "",
    dynasty: "all",
    category: "all",
    museum: "all",
    year: "all",
    onlyReady: true,
    onlyForbidden: false,
    sort: "newest",
};

export function getRelicThumbUrl(image: RelicImage): string {
    return resolveExternalAssetUrl(`weibo-relics/thumbs/${image.p}.webp`);
}

export function getRelicFullUrl(image: RelicImage): string {
    return resolveExternalAssetUrl(`weibo-relics/full/${image.p}.webp`);
}

export function getCuratorAvatarUrl(avatarPath: string): string {
    if (!avatarPath) return "";
    return resolveExternalAssetUrl(avatarPath);
}

export function getPrimaryMuseum(entry: RelicEntry): string {
    if (entry.section === "exhibition") {
        return entry.exhibitedAt || entry.museums[0] || entry.collectionMuseum || "";
    }
    return entry.collectionMuseum || entry.exhibitedAt || entry.museums[0] || "";
}

export function getCoverImage(entry: RelicEntry): RelicImage | null {
    const readyFirst = entry.images.find((img) => img.r === 1);
    return readyFirst || entry.images[0] || null;
}

export function getCardAspectRatio(image: RelicImage | null): number {
    if (!image || !image.w || !image.h) return 4 / 3;
    const raw = image.w / image.h;
    return Math.min(1.62, Math.max(0.68, raw));
}

export interface FacetItem {
    value: string;
    count: number;
}

export interface RelicFacets {
    dynasties: FacetItem[];
    categories: FacetItem[];
    museums: FacetItem[];
    years: FacetItem[];
    forbiddenCount: number;
}

export function computeRelicFacets(entries: RelicEntry[]): RelicFacets {
    const dynastyMap = new Map<string, number>();
    const categoryMap = new Map<string, number>();
    const museumMap = new Map<string, number>();
    const yearMap = new Map<string, number>();
    let forbiddenCount = 0;

    for (const entry of entries) {
        dynastyMap.set(entry.dynasty, (dynastyMap.get(entry.dynasty) || 0) + 1);
        categoryMap.set(entry.category, (categoryMap.get(entry.category) || 0) + 1);
        if (entry.year) {
            const y = String(entry.year);
            yearMap.set(y, (yearMap.get(y) || 0) + 1);
        }
        if (entry.isForbiddenAbroad) forbiddenCount += 1;
        for (const m of entry.museums) {
            museumMap.set(m, (museumMap.get(m) || 0) + 1);
        }
    }

    const dynasties = Array.from(dynastyMap.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => {
            const ia = DYNASTY_ORDER.indexOf(a.value);
            const ib = DYNASTY_ORDER.indexOf(b.value);
            return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
        });

    const categories = Array.from(categoryMap.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => {
            const ia = CATEGORY_ORDER.indexOf(a.value);
            const ib = CATEGORY_ORDER.indexOf(b.value);
            if (ia !== -1 && ib !== -1) return ia - ib;
            return b.count - a.count;
        });

    const museums = Array.from(museumMap.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "zh-Hans-CN"))
        .slice(0, 60);

    const years = Array.from(yearMap.entries())
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => Number(b.value) - Number(a.value));

    return { dynasties, categories, museums, years, forbiddenCount };
}

export function matchesRelicQuery(entry: RelicEntry, normalizedQuery: string): boolean {
    if (!normalizedQuery) return true;
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;

    const haystack = [
        entry.title,
        entry.dynasty,
        entry.dynastyExact || "",
        entry.category,
        entry.seriesBadge || "",
        entry.collectionMuseum || "",
        entry.exhibitedAt || "",
        entry.exhibitionName || "",
        entry.provenance || "",
        entry.dimensions || "",
        entry.region || "",
        entry.museums.join(" "),
        entry.tags.join(" "),
        entry.paragraphs.join(" "),
    ]
        .join(" ")
        .toLowerCase();

    return tokens.every((tok) => haystack.includes(tok));
}

export function filterAndSortRelics(entries: RelicEntry[], filters: RelicFilters): RelicEntry[] {
    const query = filters.query.trim().toLowerCase();
    const filtered = entries.filter((entry) => {
        if (filters.section !== "all" && entry.section !== filters.section) return false;
        if (filters.onlyReady && entry.readyImageCount === 0) return false;
        if (filters.onlyForbidden && !entry.isForbiddenAbroad) return false;
        if (filters.dynasty !== "all" && entry.dynasty !== filters.dynasty) return false;
        if (filters.category !== "all" && entry.category !== filters.category) return false;
        if (filters.year !== "all" && String(entry.year) !== filters.year) return false;
        if (filters.museum !== "all" && !entry.museums.includes(filters.museum)) return false;
        if (!matchesRelicQuery(entry, query)) return false;
        return true;
    });

    const sorted = [...filtered];
    switch (filters.sort) {
        case "oldest":
            sorted.sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
            break;
        case "popular":
            sorted.sort(
                (a, b) =>
                    b.stats.likes + b.stats.reposts * 2 + b.stats.comments -
                        (a.stats.likes + a.stats.reposts * 2 + a.stats.comments) ||
                    b.publishedAt.localeCompare(a.publishedAt)
            );
            break;
        case "photos":
            sorted.sort(
                (a, b) => b.imageCount - a.imageCount || b.publishedAt.localeCompare(a.publishedAt)
            );
            break;
        case "newest":
        default:
            sorted.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
            break;
    }
    return sorted;
}

export interface ParagraphSegment {
    kind: "text" | "figure" | "hashtag";
    text: string;
    /** 0-based image index for kind === "figure" */
    figureIndex?: number;
}

/**
 * Parse figure citations such as "图1", "图2~图4", "图12" and topical hashtags
 * inside curator notes so readers can jump straight to the referenced plate.
 */
export function parseCuratorParagraph(text: string, imageCount: number): ParagraphSegment[] {
    const segments: ParagraphSegment[] = [];
    const tokenRe = /(图\s*(\d{1,2})(?:\s*[~～\-—至]\s*图?\s*\d{1,2})?)|(#[^#\n]{1,36}#)/g;
    let lastIndex = 0;

    for (const match of text.matchAll(tokenRe)) {
        const index = match.index ?? 0;
        if (index > lastIndex) {
            segments.push({ kind: "text", text: text.slice(lastIndex, index) });
        }
        if (match[1] && match[2]) {
            const figNum = Number(match[2]);
            if (figNum >= 1 && figNum <= imageCount) {
                segments.push({
                    kind: "figure",
                    text: match[1],
                    figureIndex: figNum - 1,
                });
            } else {
                segments.push({ kind: "text", text: match[1] });
            }
        } else if (match[3]) {
            segments.push({ kind: "hashtag", text: match[3].slice(1, -1) });
        }
        lastIndex = index + match[0].length;
    }

    if (lastIndex < text.length) {
        segments.push({ kind: "text", text: text.slice(lastIndex) });
    }
    return segments;
}

export function isDefaultFilterState(filters: RelicFilters): boolean {
    return (
        filters.section === "all" &&
        filters.query.trim() === "" &&
        filters.dynasty === "all" &&
        filters.category === "all" &&
        filters.museum === "all" &&
        filters.year === "all" &&
        !filters.onlyForbidden &&
        filters.sort === "newest"
    );
}
