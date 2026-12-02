import React, { useMemo, useState } from "react";
import { Bookmark, Check } from "lucide-react";
import {
    formatEventDateRange,
    getEraLabel,
    getExhibitionTiming,
    getHdPosterUrl,
} from "../model";
import type { ExhibitionItem } from "../types";

interface ExhibitionCardProps {
    event: ExhibitionItem;
    todayIso: string;
    showCity: boolean;
    wished: boolean;
    visited: boolean;
    weekendMode?: boolean;
    featured?: boolean;
    revealIndex?: number;
    onSelect: (event: ExhibitionItem) => void;
    onToggleWish: (eventId: string) => void;
}

const ExhibitionCard: React.FC<ExhibitionCardProps> = ({
    event,
    todayIso,
    showCity,
    wished,
    visited,
    weekendMode = false,
    featured = false,
    revealIndex = 0,
    onSelect,
    onToggleWish,
}) => {
    const [hdFailed, setHdFailed] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);
    const [previewFailed, setPreviewFailed] = useState(false);
    const [hovering, setHovering] = useState(false);
    const timing = getExhibitionTiming(event, todayIso);
    const rawImageUrl = event.poster_url || event.cover_url;
    const hdImageUrl = getHdPosterUrl(rawImageUrl);
    const imageUrl = !hdFailed && hdImageUrl ? hdImageUrl : rawImageUrl;
    const eraLabel = getEraLabel(event);

    // Pick the first distinct exhibit artifact photo (preferring real artifact over poster) for hover crossfade
    const hoverExhibit = useMemo(() => {
        const list = event.gallery ?? [];
        if (!list.length) return null;
        const preferred = list.find(
            (item) =>
                item.url &&
                item.url !== rawImageUrl &&
                item.url !== hdImageUrl &&
                !/^展览海报$/.test(item.caption || ""),
        );
        return preferred ?? (list[0]?.url !== rawImageUrl ? list[0] : null);
    }, [event.gallery, hdImageUrl, rawImageUrl]);

    const showHoverExhibit = Boolean(hovering && hoverExhibit && !previewFailed);

    const urgentBadge =
        timing.phase === "closing_soon"
            ? { label: timing.badgeLabel, tone: "urgent" as const }
            : timing.phase === "upcoming"
              ? { label: timing.badgeLabel, tone: "upcoming" as const }
              : timing.closedToday
                ? { label: "今日闭馆", tone: "urgent" as const }
                : null;

    const weekendHint =
        weekendMode && timing.weekendAvailability === "sat_only"
            ? "仅周六开放"
            : weekendMode && timing.weekendAvailability === "sun_only"
              ? "仅周日开放"
              : "";

    const metaParts = [
        formatEventDateRange(event),
        eraLabel,
        event.fee_type === "free" ? "免费" : event.fee_type === "paid" ? event.fee_label : "",
        weekendHint,
    ].filter(Boolean);

    const staggerDelay = revealIndex < 12 ? `${Math.min(revealIndex, 8) * 35}ms` : "0ms";

    return (
        <article
            className={`ex-card${featured ? " is-featured" : ""}`}
            style={{ animationDelay: staggerDelay }}
            onMouseEnter={() => setHovering(true)}
            onMouseLeave={() => setHovering(false)}
        >
            <div className="ex-card-frame">
                <button
                    type="button"
                    className="ex-card-media-btn"
                    onClick={() => onSelect(event)}
                    aria-label={`查看展览详情：${event.title}`}
                >
                    {imageUrl && !imgFailed ? (
                        <img
                            src={imageUrl}
                            alt={event.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className={`ex-card-img-base${showHoverExhibit ? " is-dimmed" : ""}`}
                            onError={() => {
                                if (!hdFailed && hdImageUrl !== rawImageUrl) {
                                    setHdFailed(true);
                                } else {
                                    setImgFailed(true);
                                }
                            }}
                        />
                    ) : (
                        <div className="ex-poster-fallback">
                            <span className="ex-poster-fallback-museum">{event.museum}</span>
                            <span className="ex-poster-fallback-title">{event.title}</span>
                        </div>
                    )}

                    {hoverExhibit && !previewFailed ? (
                        <div
                            className={`ex-card-exhibit-stage${showHoverExhibit ? " is-visible" : ""}`}
                            aria-hidden="true"
                        >
                            <img
                                src={hoverExhibit.url}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="ex-card-img-exhibit"
                                onError={() => setPreviewFailed(true)}
                            />
                        </div>
                    ) : null}
                </button>

                {urgentBadge ? (
                    <span
                        className={`ex-card-corner-badge ex-num ${
                            urgentBadge.tone === "urgent" ? "is-urgent" : "is-upcoming"
                        }`}
                    >
                        {urgentBadge.label}
                    </span>
                ) : null}

                {hoverExhibit && hoverExhibit.caption ? (
                    <div
                        className={`ex-card-exhibit-strip${showHoverExhibit ? " is-visible" : ""}`}
                        aria-hidden="true"
                    >
                        展品 · {hoverExhibit.caption}
                    </div>
                ) : null}

                <button
                    type="button"
                    className={`ex-card-save-btn${wished ? " is-wished" : visited ? " is-visited" : ""}`}
                    aria-label={visited ? "已看过，点击加入想看" : wished ? "移出想看清单" : "加入想看清单"}
                    aria-pressed={wished}
                    title={visited ? "已看过" : wished ? "移出想看清单" : "加入想看清单"}
                    onClick={() => onToggleWish(event.id)}
                >
                    {visited ? (
                        <Check size={14} />
                    ) : (
                        <Bookmark size={14} className={wished ? "fill-current" : ""} />
                    )}
                </button>

                {!event.is_permanent ? (
                    <div className="ex-card-timeline" aria-hidden="true">
                        <div
                            className={`ex-card-timeline-fill${timing.isClosingSoon ? " is-urgent" : ""}`}
                            style={{ width: `${Math.round(timing.progress * 100)}%` }}
                        />
                    </div>
                ) : null}
            </div>

            <div className="ex-card-caption">
                <button
                    type="button"
                    className="ex-card-title-btn"
                    onClick={() => onSelect(event)}
                >
                    {event.title}
                </button>

                <div className="ex-card-venue">
                    {event.museum}
                    {showCity ? ` · ${event.city}` : ""}
                </div>

                {featured && event.highlights[0] ? (
                    <p className="ex-card-wide-excerpt">{event.highlights[0]}</p>
                ) : null}

                <div className="ex-card-meta ex-num">
                    <span>{metaParts.join(" · ")}</span>
                    {event.gallery?.length ? (
                        <span className="ex-card-photo-count">{event.gallery.length} 图</span>
                    ) : null}
                    {timing.closedToday && urgentBadge?.label !== "今日闭馆" ? (
                        <span className="ex-meta-alert"> · 今日闭馆</span>
                    ) : null}
                </div>
            </div>
        </article>
    );
};

export default ExhibitionCard;
