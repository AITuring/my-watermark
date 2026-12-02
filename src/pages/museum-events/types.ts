export type ExhibitionRegion = "domestic" | "overseas";
export type RegionFilter = "domestic" | "overseas" | "all";
export type ExhibitionEra = "ancient" | "contemporary" | "modern" | "other";
export type EraFilter = "all" | "ancient" | "contemporary" | "modern";
export type ExhibitionKindFilter = "special" | "permanent" | "all";
export type MuseumTier = 1 | 2 | 3 | 4;
export type FeeType = "free" | "museum_ticket" | "paid" | "unknown";
export type FeeFilter = "all" | "free";
export type TimeTab = "ongoing" | "weekend" | "closing" | "upcoming" | "archive";
export type SortMode = "priority" | "shortest_run" | "ending_soon" | "newest";
export type ViewMode = "grid" | "artifacts" | "timeline" | "museum";
export type CuratorialLens = "all" | "night" | "free_flagship" | "short_run" | "multi_museum";
export type DynastyKey =
    | "all"
    | "shang_zhou"
    | "qin_han"
    | "wei_tang"
    | "song_yuan"
    | "ming_qing"
    | "world_classic";

export interface ExhibitionGalleryImage {
    url: string;
    caption: string;
}

export interface ExhibitionItem {
    id: string;
    title: string;
    museum: string;
    museum_tier?: MuseumTier;
    era?: ExhibitionEra;
    city: string;
    city_slug: string;
    region: ExhibitionRegion;
    area: string;
    start_date: string;
    end_date: string;
    is_permanent: boolean;
    hall: string;
    address: string;
    fee: string;
    fee_type: FeeType;
    fee_label: string;
    open_hours: string;
    hours_summary: string;
    closed_weekdays: number[];
    closed_note: string;
    highlights: string[];
    gallery?: ExhibitionGalleryImage[];
    cover_url: string;
    poster_url: string;
    source_url: string;
    updated_at: string;
}

export interface ActiveExhibitionsPayload {
    version: number;
    generated_at: string;
    last_refresh: string;
    total_active: number;
    total_archive: number;
    events: ExhibitionItem[];
}

export interface ArchiveExhibitionsPayload {
    version: number;
    generated_at: string;
    last_refresh: string;
    total: number;
    events: ExhibitionItem[];
}

export type ExhibitionPhase = "closing_soon" | "ongoing" | "upcoming" | "permanent" | "ended";
export type WeekendAvailability = "both" | "sat_only" | "sun_only" | "closed";

export interface ExhibitionTiming {
    phase: ExhibitionPhase;
    daysRemaining: number | null;
    daysToStart: number | null;
    progress: number;
    badgeLabel: string;
    isUrgent: boolean;
    isClosingSoon: boolean;
    isNewOpening: boolean;
    closedToday: boolean;
    weekendAvailability: WeekendAvailability;
}

export interface CitySummary {
    city: string;
    region: ExhibitionRegion;
    area: string;
    totalCount: number;
    temporaryCount: number;
    closingSoonCount: number;
}

export interface ExhibitionFilters {
    region: RegionFilter;
    city: string;
    tab: TimeTab;
    kind: ExhibitionKindFilter;
    era: EraFilter;
    lens?: CuratorialLens;
    dynasty?: DynastyKey;
    museum: string;
    fee: FeeFilter;
    query: string;
    customStart: string;
    customEnd: string;
    sort: SortMode;
}

export interface ArtifactCardItem {
    key: string;
    url: string;
    caption: string;
    title: string;
    subtitle: string;
    event: ExhibitionItem;
    timing: ExhibitionTiming;
    isFlagship: boolean;
}

export interface PassportMuseumStamp {
    key: string;
    museum: string;
    city: string;
    region: ExhibitionRegion;
    count: number;
    latestYear: string;
    isFlagship: boolean;
}

export interface PassportStats {
    cityCount: number;
    museumCount: number;
    exhibitionCount: number;
    topEraLabel: string;
    topDynastyLabel: string;
    urgentWishlistCount: number;
    stamps: PassportMuseumStamp[];
}

export interface MuseumGroup {
    key: string;
    museum: string;
    museumTier: MuseumTier;
    topEraWeight: number;
    city: string;
    region: ExhibitionRegion;
    area: string;
    address: string;
    closed_note: string;
    closed_weekdays: number[];
    closedToday: boolean;
    hours_summary: string;
    events: ExhibitionItem[];
    hasUrgent: boolean;
    earliestEndDate: string;
}

export interface ExternalMapLink {
    id: "amap" | "baidu" | "apple" | "google";
    label: string;
    url: string;
}

export interface ExhibitionChecklistState {
    wishlist: string[];
    visited: string[];
}

export interface ChecklistCityGroup {
    city: string;
    region: ExhibitionRegion;
    area: string;
    museums: Array<{
        museum: string;
        address: string;
        closed_note: string;
        closedToday: boolean;
        events: ExhibitionItem[];
    }>;
}
