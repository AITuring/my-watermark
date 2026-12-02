export type RelicSection = "artifact" | "exhibition" | "heritage";

export interface RelicImage {
    /** Unique Weibo pic id */
    p: string;
    /** Natural width in pixels */
    w: number;
    /** Natural height in pixels */
    h: number;
    /** 1 when offline WebP thumb + full exist locally or on CDN */
    r?: 1;
}

export interface RelicStats {
    likes: number;
    comments: number;
    reposts: number;
}

export interface RelicEntry {
    id: string;
    section: RelicSection;
    title: string;
    seriesBadge?: string;
    dynasty: string;
    dynastyExact?: string;
    category: string;
    museums: string[];
    collectionMuseum?: string;
    exhibitedAt?: string;
    exhibitionName?: string;
    provenance?: string;
    dimensions?: string;
    isForbiddenAbroad?: boolean;
    excerpt: string;
    paragraphs: string[];
    tags: string[];
    publishedAt: string;
    year: number;
    region?: string;
    weiboUrl: string;
    stats: RelicStats;
    imageCount: number;
    readyImageCount: number;
    images: RelicImage[];
}

export interface RelicCurator {
    uid: string;
    name: string;
    bio: string;
    verifiedReason: string;
    location: string;
    weiboHome: string;
    avatar: string;
    totalWeiboPosts: number;
}

export interface RelicSummary {
    totalEntries: number;
    readyEntries: number;
    totalImages: number;
    readyImages: number;
    sections: Record<RelicSection, number>;
    readySections: Record<RelicSection, number>;
    dateRange: {
        from: string;
        to: string;
    };
}

export interface RelicCatalog {
    schemaVersion: number;
    generatedAt: string;
    curator: RelicCurator;
    summary: RelicSummary;
    entries: RelicEntry[];
}

export type RelicSortKey = "newest" | "oldest" | "popular" | "photos";

export interface RelicFilters {
    section: "all" | RelicSection;
    query: string;
    dynasty: string;
    category: string;
    museum: string;
    year: string;
    onlyReady: boolean;
    onlyForbidden: boolean;
    sort: RelicSortKey;
}
