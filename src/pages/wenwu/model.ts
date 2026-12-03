import type { Artifact } from "./types";

export type WenwuViewMode = "gallery" | "timeline" | "atlas";
export type WenwuProgressFilter = "all" | "seen" | "unseen" | "wishlist";
export type WenwuSortKey = "batch" | "era-asc" | "era-desc" | "museum";

export interface WenwuFilters {
    query: string;
    batch: string;
    type: string;
    era: string;
    museum: string;
    province: string;
    progress: WenwuProgressFilter;
    sort: WenwuSortKey;
}

export interface WenwuProgressState {
    seenIds: Set<number>;
    wishlistIds: Set<number>;
}

export interface BatchMeta {
    key: string;
    shortLabel: string;
    year: string;
    subtitle: string;
}

export interface DynastyChapter {
    id: string;
    order: number;
    title: string;
    span: string;
    summary: string;
    eras: string[];
}

export interface ArtifactSpecChip {
    label: string;
    value: string;
}

export interface MuseumSummary {
    name: string;
    province: string;
    total: number;
    filteredCount: number;
    seenCount: number;
    artifacts: Artifact[];
    allArtifacts: Artifact[];
}

export interface ProvinceSummary {
    province: string;
    total: number;
    seenCount: number;
    museumCount: number;
}

export const WENWU_PROGRESS_STORAGE_KEY = "wenwu:pilgrimage-progress:v1";

export const DEFAULT_WENWU_FILTERS: WenwuFilters = {
    query: "",
    batch: "all",
    type: "all",
    era: "all",
    museum: "all",
    province: "all",
    progress: "all",
    sort: "batch",
};

export const BATCH_META_LIST: BatchMeta[] = [
    {
        key: "第一批",
        shortLabel: "第一批",
        year: "2002",
        subtitle: "64 件 · 首批国宝重器",
    },
    {
        key: "第二批",
        shortLabel: "第二批",
        year: "2012",
        subtitle: "37 件 · 传世书画专场",
    },
    {
        key: "第三批",
        shortLabel: "第三批",
        year: "2013",
        subtitle: "94 件 · 瓷漆简帛石刻全门类",
    },
];

export const BATCH_META_MAP: Record<string, BatchMeta> = Object.fromEntries(
    BATCH_META_LIST.map((b) => [b.key, b])
);

const BATCH_RANK: Record<string, number> = {
    第一批: 1,
    第二批: 2,
    第三批: 3,
};

export const DYNASTY_CHAPTERS: DynastyChapter[] = [
    {
        id: "prehistoric-shang",
        order: 1,
        title: "史前与夏商",
        span: "约前 7000 — 前 1046",
        summary: "彩陶、良渚玉礼与殷商青铜，中华礼乐文明的源头",
        eras: ["新石器时代", "夏", "商"],
    },
    {
        id: "zhou-warring",
        order: 2,
        title: "西周与春秋战国",
        span: "前 1046 — 前 221",
        summary: "金文史书、编钟礼乐、漆木工艺与诸子竹简",
        eras: ["西周", "春秋", "战国"],
    },
    {
        id: "qin-han",
        order: 3,
        title: "秦汉气象",
        span: "前 221 — 公元 220",
        summary: "铜车马、金缕玉衣、马王堆帛画与丝路织锦",
        eras: ["秦", "西汉", "东汉"],
    },
    {
        id: "wei-jin-southern-northern",
        order: 4,
        title: "魏晋南北朝",
        span: "220 — 589",
        summary: "书圣墨迹、朱然漆艺、竹林七贤砖画与丝路玻璃",
        eras: ["三国·吴", "西晋", "东晋", "南朝", "北魏", "北燕", "北齐", "北朝"],
    },
    {
        id: "sui-tang",
        order: 5,
        title: "隋唐盛世",
        span: "581 — 907",
        summary: "游春图、昭陵六骏、法门寺地宫与何家村金银器",
        eras: ["隋", "唐"],
    },
    {
        id: "five-dynasties-song",
        order: 6,
        title: "五代两宋西夏",
        span: "907 — 1279",
        summary: "千里江山、清明上河、五大名窑与宋版雕印孤本",
        eras: ["五代", "北宋", "南宋", "西夏"],
    },
    {
        id: "yuan-ming",
        order: 7,
        title: "元明风华",
        span: "1271 — 1644",
        summary: "元青花巅峰、霁蓝白龙梅瓶、国师玉印与孝端凤冠",
        eras: ["元", "明"],
    },
];

export const MUSEUM_PROVINCE_MAP: Record<string, string> = {
    故宫博物院: "北京",
    中国国家博物馆: "北京",
    中国国家图书馆: "北京",
    中国考古博物馆: "北京",
    首都博物馆: "北京",
    清华大学: "北京",
    陕西历史博物馆: "陕西",
    宝鸡青铜器博物院: "陕西",
    宝鸡周原博物院: "陕西",
    法门寺博物馆: "陕西",
    西安碑林博物馆: "陕西",
    西安博物院: "陕西",
    秦始皇帝陵博物院: "陕西",
    茂陵博物馆: "陕西",
    淳化县文博馆: "陕西",
    湖南省博物馆: "湖南",
    岳麓书院: "湖南",
    湖北省博物馆: "湖北",
    荆门市博物馆: "湖北",
    上海博物馆: "上海",
    南京博物院: "江苏",
    南京市博物馆: "江苏",
    南京大学: "江苏",
    苏州博物馆: "江苏",
    扬州博物馆: "江苏",
    镇江博物馆: "江苏",
    浙江省博物馆: "浙江",
    杭州博物馆: "浙江",
    临安博物馆: "浙江",
    山西博物院: "山西",
    山西博物馆: "山西",
    山西古建筑博物馆: "山西",
    太原北齐壁画博物馆: "山西",
    辽宁省博物馆: "辽宁",
    辽宁省考古研究所: "辽宁",
    河北博物院: "河北",
    河北省文物研究所: "河北",
    定州市博物馆: "河北",
    马鞍山朱然家族墓地博物馆: "安徽",
    安徽博物院: "安徽",
    广汉三星堆博物馆: "四川",
    成都金沙遗址博物馆: "四川",
    绵阳市博物馆: "四川",
    河南博物院: "河南",
    二里头夏都博物馆: "河南",
    新疆维吾尔自治区博物馆: "新疆",
    甘肃省博物馆: "甘肃",
    敦煌研究院: "甘肃",
    天津博物馆: "天津",
    西汉南越王博物馆: "广东",
    山东省博物馆: "山东",
    淄博博物馆: "山东",
    吉林省博物院: "吉林",
    江西省博物馆: "江西",
    云南省博物馆: "云南",
    贵州省博物馆: "贵州",
    宁夏文物考古研究所: "宁夏",
    青海省文物考古研究所: "青海",
    西藏博物馆: "西藏",
};

export function parseArtifactMuseums(collectionLocation: string): string[] {
    if (!collectionLocation) return [];
    const museums = new Set<string>();
    const raw = collectionLocation
        .replace(/（[^）]*）/g, "")
        .replace(/\([^)]*\)/g, "")
        .replace(/各(馆|博物馆)?(收藏|收藏一半|分藏|各藏).*/g, "")
        .replace(/(等)?(单位|博物馆)?(共同)?(收藏|保管).*/g, "");

    const parts = raw
        .split(/[、，,；;/|]|和|与|及/g)
        .map((item) => item.trim())
        .filter(Boolean);

    for (const part of parts) {
        if (part === "原物为一对，一件藏于北京故宫博物院，另一件藏于河南博物院") {
            museums.add("故宫博物院");
            museums.add("河南博物院");
            continue;
        }
        if (part === "上海博物馆、山西博物馆各收藏一半") {
            museums.add("上海博物馆");
            museums.add("山西博物院");
            continue;
        }
        museums.add(part === "山西博物馆" ? "山西博物院" : part);
    }

    return Array.from(museums);
}

export function getMuseumProvince(museumName: string): string {
    const clean = (museumName || "").trim();
    if (MUSEUM_PROVINCE_MAP[clean]) return MUSEUM_PROVINCE_MAP[clean];
    for (const [key, province] of Object.entries(MUSEUM_PROVINCE_MAP)) {
        if (clean.includes(key) || key.includes(clean)) return province;
    }
    return "其他";
}

export function getArtifactProvinces(artifact: Pick<Artifact, "collectionLocation">): string[] {
    const museums = parseArtifactMuseums(artifact.collectionLocation);
    const provinces = new Set<string>();
    for (const m of museums) {
        provinces.add(getMuseumProvince(m));
    }
    return Array.from(provinces);
}

export function getChronologicalRank(eraRaw: string): number {
    const era = (eraRaw || "").replace(/\s+/g, "").replace(/[·•，,、]/g, "");
    const table: Array<[RegExp, number]> = [
        [/新石器/, 100],
        [/夏/, 200],
        [/商/, 300],
        [/西周/, 400],
        [/春秋/, 510],
        [/战国/, 520],
        [/东周/, 500],
        [/秦/, 600],
        [/西汉/, 710],
        [/东汉/, 720],
        [/汉/, 700],
        [/三国|吴/, 810],
        [/西晋/, 880],
        [/东晋/, 900],
        [/南朝/, 950],
        [/北魏/, 1010],
        [/北燕/, 1020],
        [/北齐/, 1030],
        [/北朝|南北朝/, 1040],
        [/隋/, 1100],
        [/唐/, 1200],
        [/五代/, 1300],
        [/北宋/, 1410],
        [/南宋/, 1420],
        [/西夏/, 1430],
        [/宋/, 1400],
        [/元/, 1500],
        [/明/, 1600],
        [/清/, 1700],
    ];
    for (const [re, rank] of table) {
        if (re.test(era)) return rank;
    }
    return 9999;
}

export function getDynastyChapterForEra(era: string): DynastyChapter {
    const clean = (era || "").trim();
    const direct = DYNASTY_CHAPTERS.find((c) => c.eras.includes(clean));
    if (direct) return direct;
    const rank = getChronologicalRank(clean);
    if (rank <= 350) return DYNASTY_CHAPTERS[0];
    if (rank <= 550) return DYNASTY_CHAPTERS[1];
    if (rank <= 750) return DYNASTY_CHAPTERS[2];
    if (rank <= 1060) return DYNASTY_CHAPTERS[3];
    if (rank <= 1250) return DYNASTY_CHAPTERS[4];
    if (rank <= 1450) return DYNASTY_CHAPTERS[5];
    return DYNASTY_CHAPTERS[6];
}

export function formatCatalogNumber(id: number): string {
    return `NO.${String(id).padStart(3, "0")}`;
}

export function extractArtifactSpecs(desc: string): ArtifactSpecChip[] {
    if (!desc) return [];
    const specs: ArtifactSpecChip[] = [];
    const seenLabels = new Set<string>();
    const addSpec = (label: string, value: string | undefined) => {
        if (!value || seenLabels.has(label) || specs.length >= 4) return;
        const cleaned = value.trim().replace(/[，。；、]+$/, "");
        if (cleaned.length < 2 || cleaned.length > 26) return;
        seenLabels.add(label);
        specs.push({ label, value: cleaned });
    };

    const zhVerticalHorizontal = desc.match(/纵(?:约)?(\d+(?:\.\d+)?\s*(?:厘米|毫米|cm))[^。；\n]{0,6}?横(?:约)?(\d+(?:\.\d+)?\s*(?:厘米|毫米|cm))/i);
    if (zhVerticalHorizontal) {
        addSpec("尺幅", `纵 ${zhVerticalHorizontal[1].replace(/\s+/g, "")} × 横 ${zhVerticalHorizontal[2].replace(/\s+/g, "")}`);
    }

    const heightMatch = desc.match(/(?:通高|全高|高)(?:约|达)?(\d+(?:\.\d+)?\s*(?:厘米|毫米|米|cm|mm))/i);
    if (heightMatch) addSpec("高度", heightMatch[1].replace(/\s+/g, ""));

    const lengthMatch = desc.match(/(?:通长|全长|长)(?:约|达)?(\d+(?:\.\d+)?\s*(?:厘米|毫米|米|cm|mm))/i);
    if (lengthMatch && !zhVerticalHorizontal) addSpec("长度", lengthMatch[1].replace(/\s+/g, ""));

    const diameterMatch = desc.match(/(?:口径|直径|外径)(?:约|达)?(\d+(?:\.\d+)?\s*(?:厘米|毫米|cm|mm))/i);
    if (diameterMatch) addSpec("径围", diameterMatch[1].replace(/\s+/g, ""));

    const weightMatch = desc.match(/重(?:达|约)?(\d+(?:\.\d+)?\s*(?:公斤|千克|克|吨|kg|g))/i);
    if (weightMatch) addSpec("重量", weightMatch[1].replace(/\s+/g, ""));

    const inscriptionMatch = desc.match(/铭文[^。；\n]{0,12}?(\d+\s*字)/);
    if (inscriptionMatch) addSpec("铭文", inscriptionMatch[1].replace(/\s+/g, ""));

    return specs;
}

export function splitCuratorialParagraphs(text: string): string[] {
    if (!text) return [];
    return text
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);
}

export function getShortCuratorialLead(desc: string, maxChars = 76): string {
    if (!desc) return "";
    const flat = desc.replace(/\s+/g, " ").trim();
    const sentences = flat
        .split("。")
        .map((s) => s.trim())
        .filter(Boolean);
    if (sentences.length === 0) return flat.slice(0, maxChars);
    let out = `${sentences[0]}。`;
    for (let i = 1; i < sentences.length && out.length < maxChars * 0.65; i++) {
        const candidate = `${out}${sentences[i]}。`;
        if (candidate.length <= maxChars + 24) {
            out = candidate;
        } else {
            break;
        }
    }
    if (out.length <= maxChars + 24) return out;
    return `${out.slice(0, maxChars).replace(/[，、；：]+$/, "")}…`;
}

export function isDefaultWenwuFilters(filters: WenwuFilters): boolean {
    return (
        filters.query.trim() === "" &&
        filters.batch === "all" &&
        filters.type === "all" &&
        filters.era === "all" &&
        filters.museum === "all" &&
        filters.province === "all" &&
        filters.progress === "all" &&
        filters.sort === "batch"
    );
}

export function filterAndSortArtifacts(
    artifacts: Artifact[],
    filters: WenwuFilters,
    progress: WenwuProgressState
): Artifact[] {
    const q = filters.query.trim().toLowerCase();

    const museumCounts = new Map<string, number>();
    if (filters.sort === "museum") {
        for (const item of artifacts) {
            for (const m of parseArtifactMuseums(item.collectionLocation)) {
                museumCounts.set(m, (museumCounts.get(m) || 0) + 1);
            }
        }
    }

    const filtered = artifacts.filter((item) => {
        if (q) {
            const hay = `${item.id} ${item.name} ${item.era} ${item.type} ${item.batch} ${item.collectionLocation} ${item.excavationLocation} ${item.excavationTime} ${item.desc}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        if (filters.batch !== "all" && item.batch !== filters.batch) return false;
        if (filters.type !== "all" && item.type !== filters.type) return false;
        if (filters.era !== "all" && item.era !== filters.era) return false;
        if (filters.museum !== "all") {
            const museums = parseArtifactMuseums(item.collectionLocation);
            if (!museums.includes(filters.museum) && !item.collectionLocation.includes(filters.museum)) {
                return false;
            }
        }
        if (filters.province !== "all") {
            const provinces = getArtifactProvinces(item);
            if (!provinces.includes(filters.province)) return false;
        }
        if (filters.progress === "seen" && !progress.seenIds.has(item.id)) return false;
        if (filters.progress === "unseen" && progress.seenIds.has(item.id)) return false;
        if (filters.progress === "wishlist" && !progress.wishlistIds.has(item.id)) return false;
        return true;
    });

    filtered.sort((a, b) => {
        if (filters.sort === "era-asc") {
            const diff = getChronologicalRank(a.era) - getChronologicalRank(b.era);
            return diff !== 0 ? diff : a.id - b.id;
        }
        if (filters.sort === "era-desc") {
            const diff = getChronologicalRank(b.era) - getChronologicalRank(a.era);
            return diff !== 0 ? diff : a.id - b.id;
        }
        if (filters.sort === "museum") {
            const ma = parseArtifactMuseums(a.collectionLocation)[0] || a.collectionLocation;
            const mb = parseArtifactMuseums(b.collectionLocation)[0] || b.collectionLocation;
            const countDiff = (museumCounts.get(mb) || 0) - (museumCounts.get(ma) || 0);
            if (countDiff !== 0) return countDiff;
            const nameDiff = ma.localeCompare(mb, "zh-CN");
            return nameDiff !== 0 ? nameDiff : a.id - b.id;
        }
        const batchDiff = (BATCH_RANK[a.batch] || 99) - (BATCH_RANK[b.batch] || 99);
        return batchDiff !== 0 ? batchDiff : a.id - b.id;
    });

    return filtered;
}

export function buildMuseumSummaries(
    allArtifacts: Artifact[],
    filteredArtifacts: Artifact[],
    seenIds: Set<number>
): MuseumSummary[] {
    const allMap = new Map<string, Artifact[]>();
    const filteredMap = new Map<string, Artifact[]>();

    for (const item of allArtifacts) {
        for (const m of parseArtifactMuseums(item.collectionLocation)) {
            const arr = allMap.get(m) || [];
            arr.push(item);
            allMap.set(m, arr);
        }
    }

    for (const item of filteredArtifacts) {
        for (const m of parseArtifactMuseums(item.collectionLocation)) {
            const arr = filteredMap.get(m) || [];
            arr.push(item);
            filteredMap.set(m, arr);
        }
    }

    const summaries: MuseumSummary[] = [];
    for (const [name, allList] of allMap.entries()) {
        const filtList = filteredMap.get(name) || [];
        summaries.push({
            name,
            province: getMuseumProvince(name),
            total: allList.length,
            filteredCount: filtList.length,
            seenCount: allList.filter((x) => seenIds.has(x.id)).length,
            artifacts: filtList,
            allArtifacts: allList,
        });
    }

    summaries.sort((a, b) => {
        if (b.filteredCount !== a.filteredCount) return b.filteredCount - a.filteredCount;
        if (b.total !== a.total) return b.total - a.total;
        return a.name.localeCompare(b.name, "zh-CN");
    });

    return summaries;
}

export function buildProvinceSummaries(
    allArtifacts: Artifact[],
    seenIds: Set<number>
): ProvinceSummary[] {
    const provinceArtifacts = new Map<string, Set<number>>();
    const provinceMuseums = new Map<string, Set<string>>();

    for (const item of allArtifacts) {
        for (const m of parseArtifactMuseums(item.collectionLocation)) {
            const prov = getMuseumProvince(m);
            const aSet = provinceArtifacts.get(prov) || new Set<number>();
            aSet.add(item.id);
            provinceArtifacts.set(prov, aSet);

            const mSet = provinceMuseums.get(prov) || new Set<string>();
            mSet.add(m);
            provinceMuseums.set(prov, mSet);
        }
    }

    return Array.from(provinceArtifacts.entries())
        .map(([province, ids]) => ({
            province,
            total: ids.size,
            seenCount: Array.from(ids).filter((id) => seenIds.has(id)).length,
            museumCount: provinceMuseums.get(province)?.size || 0,
        }))
        .sort((a, b) => b.total - a.total || a.province.localeCompare(b.province, "zh-CN"));
}

export function pickDailySpotlightIndex(length: number, date = new Date()): number {
    if (length <= 0) return 0;
    const daySeed =
        date.getFullYear() * 10000 +
        (date.getMonth() + 1) * 100 +
        date.getDate();
    // Deterministic curated hash across the 195 collection
    return ((daySeed * 2654435761) >>> 0) % length;
}

export function serializeWenwuProgress(state: WenwuProgressState): string {
    return JSON.stringify(
        {
            version: 1,
            updatedAt: new Date().toISOString(),
            seenIds: Array.from(state.seenIds).sort((a, b) => a - b),
            wishlistIds: Array.from(state.wishlistIds).sort((a, b) => a - b),
        },
        null,
        2
    );
}

export function parseWenwuProgress(raw: string, validIds?: Set<number>): WenwuProgressState {
    if (!raw || !raw.trim()) {
        return { seenIds: new Set(), wishlistIds: new Set() };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
        throw new Error("无效的打卡记录格式");
    }
    const obj = parsed as { seenIds?: unknown; wishlistIds?: unknown };
    const cleanIds = (list: unknown): Set<number> => {
        const result = new Set<number>();
        if (!Array.isArray(list)) return result;
        for (const item of list) {
            const num = typeof item === "number" ? item : Number(item);
            if (!Number.isInteger(num) || num <= 0) continue;
            if (validIds && !validIds.has(num)) continue;
            result.add(num);
        }
        return result;
    };
    return {
        seenIds: cleanIds(obj.seenIds),
        wishlistIds: cleanIds(obj.wishlistIds),
    };
}
