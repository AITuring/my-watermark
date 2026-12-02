import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    Bookmark,
    CalendarPlus,
    Check,
    ChevronLeft,
    ChevronRight,
    Copy,
    ExternalLink,
    Navigation,
    X,
    ZoomIn,
} from "lucide-react";
import {
    buildExhibitionIcs,
    buildExternalMapLinks,
    downloadIcsFile,
    formatEventDateRange,
    formatFullDate,
    getEraLabel,
    getExhibitionTiming,
    getHdPosterUrl,
    getMuseumTier,
} from "../model";
import type { ExhibitionItem } from "../types";

interface ExhibitionDetailDrawerProps {
    event: ExhibitionItem | null;
    todayIso: string;
    wished: boolean;
    visited: boolean;
    sameMuseumEvents?: ExhibitionItem[];
    initialArtifactUrl?: string;
    positionLabel?: string;
    hasPrev?: boolean;
    hasNext?: boolean;
    onPrev?: () => void;
    onNext?: () => void;
    onClose: () => void;
    onToggleWish: (eventId: string) => void;
    onToggleVisited: (eventId: string) => void;
    onFilterByMuseum: (event: ExhibitionItem) => void;
    onSelectSiblingEvent?: (event: ExhibitionItem) => void;
}

const ExhibitionDetailDrawer: React.FC<ExhibitionDetailDrawerProps> = ({
    event,
    todayIso,
    wished,
    visited,
    sameMuseumEvents = [],
    initialArtifactUrl = "",
    positionLabel,
    hasPrev = false,
    hasNext = false,
    onPrev,
    onNext,
    onClose,
    onToggleWish,
    onToggleVisited,
    onFilterByMuseum,
    onSelectSiblingEvent,
}) => {
    const [hdFailed, setHdFailed] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);
    const [failedGalleryUrls, setFailedGalleryUrls] = useState<Record<string, boolean>>({});
    const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
    const [copied, setCopied] = useState(false);
    const [icsExported, setIcsExported] = useState(false);
    const gridRef = useRef<HTMLDivElement>(null);
    const placardRef = useRef<HTMLDivElement>(null);
    const contentColRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        setHdFailed(false);
        setImgFailed(false);
        setFailedGalleryUrls({});
        setLightboxIndex(null);
        setCopied(false);
        setIcsExported(false);
        if (gridRef.current) gridRef.current.scrollTop = 0;
        if (placardRef.current) placardRef.current.scrollTop = 0;
        if (contentColRef.current) contentColRef.current.scrollTop = 0;
    }, [event?.id]);

    // When opened directly from an artifact on the Artifact Wall, gently scroll that plate into view
    useEffect(() => {
        if (!event || !initialArtifactUrl) return;
        const timer = window.setTimeout(() => {
            const container = contentColRef.current;
            if (!container) return;
            const target = container.querySelector<HTMLElement>("[data-highlighted-artifact='true']");
            if (target) {
                target.scrollIntoView({ behavior: "smooth", block: "center" });
            }
        }, 120);
        return () => window.clearTimeout(timer);
    }, [event, initialArtifactUrl]);

    const visibleGallery = useMemo(() => {
        if (!event?.gallery?.length) return [];
        return event.gallery.filter((item) => item.url && !failedGalleryUrls[item.url]);
    }, [event?.gallery, failedGalleryUrls]);

    const rawPosterSrc = event ? event.poster_url || event.cover_url : "";
    const hdPosterSrc = getHdPosterUrl(rawPosterSrc);
    const activePosterSrc = !hdFailed && hdPosterSrc ? hdPosterSrc : rawPosterSrc;

    // Lightbox includes poster first (if available) + all visible exhibit photos
    const lightboxMedia = useMemo(() => {
        if (!event) return [];
        const items: Array<{ url: string; caption: string }> = [];
        const seen = new Set<string>();
        if (activePosterSrc && !imgFailed) {
            seen.add(activePosterSrc);
            if (rawPosterSrc) seen.add(rawPosterSrc);
            items.push({ url: activePosterSrc, caption: `${event.title} · 主视觉` });
        }
        for (const g of visibleGallery) {
            if (!seen.has(g.url)) {
                seen.add(g.url);
                items.push({ url: g.url, caption: g.caption || event.title });
            }
        }
        return items;
    }, [activePosterSrc, event, imgFailed, rawPosterSrc, visibleGallery]);

    useEffect(() => {
        if (!event) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKeyDown = (e: KeyboardEvent) => {
            if (lightboxIndex !== null) {
                if (e.key === "Escape") {
                    setLightboxIndex(null);
                } else if (e.key === "ArrowLeft" && lightboxMedia.length > 1) {
                    setLightboxIndex((idx) => (idx === null ? null : (idx - 1 + lightboxMedia.length) % lightboxMedia.length));
                } else if (e.key === "ArrowRight" && lightboxMedia.length > 1) {
                    setLightboxIndex((idx) => (idx === null ? null : (idx + 1) % lightboxMedia.length));
                }
                return;
            }
            if (e.key === "Escape") {
                onClose();
            } else if (e.key === "ArrowLeft" && hasPrev && onPrev) {
                onPrev();
            } else if (e.key === "ArrowRight" && hasNext && onNext) {
                onNext();
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [event, hasNext, hasPrev, lightboxIndex, lightboxMedia.length, onClose, onNext, onPrev]);

    if (!event) return null;

    const timing = getExhibitionTiming(event, todayIso);
    const eraLabel = getEraLabel(event);
    const isFlagship = getMuseumTier(event) === 4;
    const mapLinks = buildExternalMapLinks(event);
    const posterSrc = activePosterSrc;
    const activeLightboxItem =
        lightboxIndex !== null && lightboxMedia[lightboxIndex] ? lightboxMedia[lightboxIndex] : null;

    const stampClass =
        timing.phase === "closing_soon"
            ? "ex-stamp ex-stamp-urgent"
            : timing.phase === "upcoming"
              ? "ex-stamp ex-stamp-upcoming"
              : timing.phase === "ongoing"
                ? "ex-stamp ex-stamp-ongoing"
                : "ex-stamp ex-stamp-muted";

    const openLightboxForUrl = (url: string) => {
        const idx = lightboxMedia.findIndex((item) => item.url === url);
        if (idx >= 0) setLightboxIndex(idx);
    };

    const handleCopyAddress = async () => {
        const text = event.address || `${event.city} ${event.museum}`;
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            // Clipboard may be unavailable in restricted contexts
        }
    };

    return (
        <>
            <div
                className="ex-dossier-backdrop"
                role="presentation"
                onClick={(e) => {
                    if (e.target === e.currentTarget) onClose();
                }}
            >
                <aside
                    className="ex-dossier"
                    role="dialog"
                    aria-modal="true"
                    aria-label={event.title}
                >
                    <header className="ex-dossier-header">
                        <div className="ex-drawer-eyebrow">
                            <span>
                                {event.city}{event.area ? ` · ${event.area}` : ""}
                            </span>
                            <span aria-hidden="true">/</span>
                            <button
                                type="button"
                                className="ex-link-btn"
                                onClick={() => {
                                    onFilterByMuseum(event);
                                    onClose();
                                }}
                            >
                                查看同馆全部展览
                            </button>
                        </div>

                        <div className="ex-dossier-header-right">
                            {hasPrev || hasNext ? (
                                <div className="ex-dossier-pager ex-num">
                                    <button
                                        type="button"
                                        disabled={!hasPrev}
                                        aria-label="上一场展览"
                                        title="上一场展览（←）"
                                        onClick={onPrev}
                                    >
                                        <ChevronLeft size={15} />
                                    </button>
                                    {positionLabel ? <span>{positionLabel}</span> : null}
                                    <button
                                        type="button"
                                        disabled={!hasNext}
                                        aria-label="下一场展览"
                                        title="下一场展览（→）"
                                        onClick={onNext}
                                    >
                                        <ChevronRight size={15} />
                                    </button>
                                </div>
                            ) : null}

                            <button
                                type="button"
                                className="ex-drawer-close"
                                aria-label="关闭详情"
                                onClick={onClose}
                            >
                                <X size={16} />
                            </button>
                        </div>
                    </header>

                    <div ref={gridRef} className="ex-dossier-grid">
                        {/* Left Column (Desktop) / Top Section (Mobile): Museum Wall Placard */}
                        <div ref={placardRef} className="ex-dossier-placard">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className={`${stampClass} ex-num`}>{timing.badgeLabel}</span>
                                {isFlagship ? <span className="ex-tier-chip">核心大馆</span> : null}
                                {eraLabel ? <span className="ex-era-chip">{eraLabel}</span> : null}
                                {timing.closedToday ? (
                                    <span className="ex-stamp ex-stamp-closed-today">
                                        今日{event.closed_note || "闭馆"}
                                    </span>
                                ) : null}
                            </div>

                            <h2 className="ex-dossier-title">{event.title}</h2>
                            <div className="ex-drawer-venue">
                                {event.museum}
                                {event.hall ? ` · ${event.hall}` : ""}
                            </div>

                            {!event.is_permanent && event.start_date && event.end_date ? (
                                <div className="ex-timeline-box">
                                    <div className="ex-timeline-dates ex-num">
                                        <span>{formatFullDate(event.start_date)}</span>
                                        <span>
                                            {timing.phase === "ended"
                                                ? "已闭幕"
                                                : timing.phase === "upcoming"
                                                  ? timing.badgeLabel
                                                  : timing.daysRemaining === 0
                                                    ? "今天最后一天"
                                                    : `距闭幕 ${timing.daysRemaining} 天`}
                                        </span>
                                        <span>{formatFullDate(event.end_date)}</span>
                                    </div>
                                    <div className="ex-progress-track">
                                        <div
                                            className={`ex-progress-fill${timing.isClosingSoon ? " is-urgent" : ""}`}
                                            style={{ width: `${Math.round(timing.progress * 100)}%` }}
                                        />
                                    </div>
                                </div>
                            ) : null}

                            <dl className="ex-info-grid">
                                <div className="ex-info-row">
                                    <dt className="ex-info-label">展期</dt>
                                    <dd className="ex-info-val ex-num m-0">{formatEventDateRange(event)}</dd>
                                </div>
                                <div className="ex-info-row">
                                    <dt className="ex-info-label">开放时间</dt>
                                    <dd className="ex-info-val m-0">
                                        {event.open_hours || "以展馆官方公告为准"}
                                    </dd>
                                </div>
                                <div className="ex-info-row">
                                    <dt className="ex-info-label">票务</dt>
                                    <dd className="ex-info-val m-0">
                                        {event.fee || event.fee_label || "待公布"}
                                    </dd>
                                </div>
                                <div className="ex-info-row">
                                    <dt className="ex-info-label">地址</dt>
                                    <dd className="ex-info-val m-0">
                                        {event.address || "地址待确认"}
                                        {event.address ? (
                                            <button
                                                type="button"
                                                className="ex-copy-inline"
                                                onClick={() => void handleCopyAddress()}
                                            >
                                                <Copy size={11} aria-hidden="true" />
                                                {copied ? "已复制" : "复制"}
                                            </button>
                                        ) : null}
                                    </dd>
                                </div>
                            </dl>

                            <div className="ex-map-links" aria-label="外部地图导航">
                                {mapLinks.map((link) => (
                                    <a
                                        key={link.id}
                                        href={link.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="ex-map-link"
                                    >
                                        <Navigation size={12} aria-hidden="true" />
                                        {link.label}
                                    </a>
                                ))}
                            </div>
                        </div>

                        {/* Right Column (Desktop) / Below Placard (Mobile): Curatorial Essay + Exhibit Plates */}
                        <div ref={contentColRef} className="ex-dossier-content">
                            {posterSrc && !imgFailed ? (
                                <button
                                    type="button"
                                    className="ex-dossier-hero-img"
                                    aria-label="放大查看主视觉"
                                    onClick={() => openLightboxForUrl(posterSrc)}
                                >
                                    <img
                                        src={posterSrc}
                                        alt={event.title}
                                        referrerPolicy="no-referrer"
                                        onError={() => {
                                            if (!hdFailed && hdPosterSrc !== rawPosterSrc) {
                                                setHdFailed(true);
                                            } else {
                                                setImgFailed(true);
                                            }
                                        }}
                                    />
                                    <span className="ex-zoom-hint" aria-hidden="true">
                                        <ZoomIn size={13} />
                                        放大
                                    </span>
                                </button>
                            ) : null}

                            {event.highlights.length ? (
                                <section className="ex-highlights-section">
                                    <h3>展览导读</h3>
                                    <div className="ex-essay-paragraphs">
                                        {event.highlights.map((item, idx) => (
                                            <p key={`${event.id}-hl-${idx}`}>{item}</p>
                                        ))}
                                    </div>
                                </section>
                            ) : null}

                            {visibleGallery.length ? (
                                <section className="ex-gallery-section" aria-label="部分展品与现场">
                                    <div className="ex-gallery-head">
                                        <h3>部分展品与现场</h3>
                                        <span className="ex-num">{visibleGallery.length} 图 · 点击放大</span>
                                    </div>
                                    <div className={`ex-gallery-grid${visibleGallery.length === 1 ? " is-single" : ""}`}>
                                        {visibleGallery.map((item) => {
                                            const isHighlighted = Boolean(initialArtifactUrl && item.url === initialArtifactUrl);
                                            return (
                                                <figure
                                                    key={item.url}
                                                    className={`ex-gallery-plate${isHighlighted ? " is-highlighted" : ""}`}
                                                    data-highlighted-artifact={isHighlighted ? "true" : undefined}
                                                >
                                                    <button
                                                        type="button"
                                                        className="ex-gallery-img-btn"
                                                        aria-label={`放大查看：${item.caption || event.title}`}
                                                        onClick={() => openLightboxForUrl(item.url)}
                                                    >
                                                        <img
                                                            src={item.url}
                                                            alt={item.caption || event.title}
                                                            loading="lazy"
                                                            referrerPolicy="no-referrer"
                                                            onError={() =>
                                                                setFailedGalleryUrls((prev) => ({
                                                                    ...prev,
                                                                    [item.url]: true,
                                                                }))
                                                            }
                                                        />
                                                    </button>
                                                    {item.caption ? (
                                                        <figcaption className="ex-gallery-caption">
                                                            {item.caption}
                                                        </figcaption>
                                                    ) : null}
                                                </figure>
                                            );
                                        })}
                                    </div>
                                </section>
                            ) : null}

                            {sameMuseumEvents.length > 0 && onSelectSiblingEvent ? (
                                <section className="ex-sibling-section" aria-label="同馆顺路看">
                                    <div className="ex-gallery-head">
                                        <h3>同馆顺路看 · {event.museum}</h3>
                                        <span className="ex-num">共 {sameMuseumEvents.length} 场在展</span>
                                    </div>
                                    <div className="ex-sibling-grid">
                                        {sameMuseumEvents.slice(0, 6).map((sibling) => {
                                            const sibTiming = getExhibitionTiming(sibling, todayIso);
                                            const sibPoster = sibling.poster_url || sibling.cover_url;
                                            return (
                                                <button
                                                    key={sibling.id}
                                                    type="button"
                                                    className="ex-sibling-card"
                                                    onClick={() => onSelectSiblingEvent(sibling)}
                                                >
                                                    {sibPoster ? (
                                                        <span className="ex-sibling-thumb">
                                                            <img
                                                                src={sibPoster}
                                                                alt=""
                                                                loading="lazy"
                                                                referrerPolicy="no-referrer"
                                                            />
                                                        </span>
                                                    ) : null}
                                                    <span className="ex-sibling-info">
                                                        <span className="ex-sibling-title">{sibling.title}</span>
                                                        <span className="ex-sibling-meta ex-num">
                                                            {sibTiming.isClosingSoon ? (
                                                                <span className="ex-meta-alert">{sibTiming.badgeLabel} · </span>
                                                            ) : null}
                                                            {sibling.hall || formatEventDateRange(sibling)}
                                                        </span>
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </section>
                            ) : null}
                        </div>

                        <footer className="ex-dossier-footer ex-drawer-footer">
                            <button
                                type="button"
                                className={wished ? "ex-btn-primary" : "ex-btn-secondary"}
                                aria-pressed={wished}
                                onClick={() => onToggleWish(event.id)}
                            >
                                <Bookmark size={14} className={wished ? "fill-current" : ""} />
                                {wished ? "已在想看" : "加入想看"}
                            </button>
                            <button
                                type="button"
                                className={visited ? "ex-btn-primary" : "ex-btn-secondary"}
                                aria-pressed={visited}
                                onClick={() => onToggleVisited(event.id)}
                            >
                                <Check size={14} />
                                {visited ? "已看过" : "标记已看"}
                            </button>
                            <button
                                type="button"
                                className="ex-btn-secondary"
                                title="导出 .ics 日历提醒（闭幕前 7 天提醒）"
                                onClick={() => {
                                    const ics = buildExhibitionIcs([event], todayIso, {
                                        calendarName: `${event.title} · 观展提醒`,
                                    });
                                    downloadIcsFile(ics, `${event.museum}-${event.title.slice(0, 14)}.ics`);
                                    setIcsExported(true);
                                    window.setTimeout(() => setIcsExported(false), 2200);
                                }}
                            >
                                <CalendarPlus size={13} aria-hidden="true" />
                                {icsExported ? "已导出" : "日历"}
                            </button>
                            {event.source_url ? (
                                <a
                                    href={event.source_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="ex-btn-secondary ml-auto no-underline"
                                >
                                    原文
                                    <ExternalLink size={13} aria-hidden="true" />
                                </a>
                            ) : null}
                        </footer>
                    </div>
                </aside>
            </div>

            {activeLightboxItem ? (
                <div
                    className="ex-lightbox-backdrop"
                    role="dialog"
                    aria-modal="true"
                    aria-label={activeLightboxItem.caption || event.title}
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setLightboxIndex(null);
                    }}
                >
                    <button
                        type="button"
                        className="ex-lightbox-close"
                        aria-label="关闭大图"
                        onClick={() => setLightboxIndex(null)}
                    >
                        <X size={18} />
                    </button>

                    {lightboxMedia.length > 1 ? (
                        <button
                            type="button"
                            className="ex-lightbox-nav is-prev"
                            aria-label="上一张"
                            onClick={() =>
                                setLightboxIndex((idx) =>
                                    idx === null ? null : (idx - 1 + lightboxMedia.length) % lightboxMedia.length,
                                )
                            }
                        >
                            <ChevronLeft size={22} />
                        </button>
                    ) : null}

                    <figure className="ex-lightbox-stage">
                        <img
                            src={activeLightboxItem.url}
                            alt={activeLightboxItem.caption || event.title}
                            referrerPolicy="no-referrer"
                        />
                        <figcaption className="ex-lightbox-caption">
                            <span>{activeLightboxItem.caption || event.title}</span>
                            <span className="ex-lightbox-counter ex-num">
                                {(lightboxIndex ?? 0) + 1} / {lightboxMedia.length}
                            </span>
                        </figcaption>
                    </figure>

                    {lightboxMedia.length > 1 ? (
                        <button
                            type="button"
                            className="ex-lightbox-nav is-next"
                            aria-label="下一张"
                            onClick={() =>
                                setLightboxIndex((idx) => (idx === null ? null : (idx + 1) % lightboxMedia.length))
                            }
                        >
                            <ChevronRight size={22} />
                        </button>
                    ) : null}
                </div>
            ) : null}
        </>
    );
};

export default ExhibitionDetailDrawer;
