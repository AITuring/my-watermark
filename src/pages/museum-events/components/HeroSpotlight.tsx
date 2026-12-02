import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, Bookmark, Check, ChevronLeft, ChevronRight } from "lucide-react";
import {
    formatEventDateRange,
    getEraLabel,
    getExhibitionDurationDays,
    getExhibitionTiming,
    getHdPosterUrl,
    getMuseumTier,
} from "../model";
import type { ExhibitionItem } from "../types";

interface HeroSpotlightProps {
    candidates: ExhibitionItem[];
    todayIso: string;
    wishlistSet: Set<string>;
    visitedSet: Set<string>;
    onSelectEvent: (event: ExhibitionItem) => void;
    onToggleWish: (eventId: string) => void;
    onActiveEventChange?: (eventId: string) => void;
}

const HeroSpotlight: React.FC<HeroSpotlightProps> = ({
    candidates,
    todayIso,
    wishlistSet,
    visitedSet,
    onSelectEvent,
    onToggleWish,
    onActiveEventChange,
}) => {
    const [activeIdx, setActiveIdx] = useState(0);
    const [activeMediaIdx, setActiveMediaIdx] = useState(0);
    const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

    // Reset index when candidate list changes (e.g. city/region/tab change)
    const firstId = candidates[0]?.id ?? "";
    useEffect(() => {
        setActiveIdx(0);
        setActiveMediaIdx(0);
    }, [firstId]);

    const safeIdx = candidates.length ? Math.min(activeIdx, candidates.length - 1) : 0;
    const current = candidates[safeIdx] ?? null;

    useEffect(() => {
        setActiveMediaIdx(0);
        if (current && onActiveEventChange) {
            onActiveEventChange(current.id);
        }
    }, [current?.id, onActiveEventChange]);

    const mediaSlides = useMemo(() => {
        if (!current) return [];
        const list: Array<{ url: string; fallbackUrl?: string; caption: string; isPoster?: boolean }> = [];
        const seen = new Set<string>();
        const push = (url: string, caption: string, isPoster = false, fallbackUrl?: string) => {
            if (!url || seen.has(url) || failedUrls[url]) return;
            seen.add(url);
            list.push({ url, fallbackUrl, caption, isPoster });
        };
        const rawPoster = current.poster_url || current.cover_url;
        if (rawPoster) {
            const hdPoster = getHdPosterUrl(rawPoster);
            const activePoster = failedUrls[hdPoster] ? rawPoster : hdPoster;
            push(activePoster, "主视觉海报", true, activePoster !== rawPoster ? rawPoster : undefined);
        }
        for (const item of current.gallery ?? []) {
            push(item.url, item.caption || "展览展品");
            if (list.length >= 5) break;
        }
        return list;
    }, [current, failedUrls]);

    if (!current) return null;

    const timing = getExhibitionTiming(current, todayIso);
    const durationDays = getExhibitionDurationDays(current);
    const eraLabel = getEraLabel(current);
    const isFlagship = getMuseumTier(current) === 4;
    const wished = wishlistSet.has(current.id);
    const visited = visitedSet.has(current.id);
    const activeSlide = mediaSlides[Math.min(activeMediaIdx, Math.max(0, mediaSlides.length - 1))] ?? null;

    const bigMetric = (() => {
        if (timing.phase === "closing_soon" && timing.daysRemaining !== null) {
            return {
                num: timing.daysRemaining === 0 ? "今日" : String(timing.daysRemaining).padStart(2, "0"),
                unit: timing.daysRemaining === 0 ? "最后一天闭幕" : "天后闭幕",
                urgent: true,
            };
        }
        if (timing.phase === "upcoming" && timing.daysToStart !== null) {
            return {
                num: String(timing.daysToStart).padStart(2, "0"),
                unit: "天后开展",
                urgent: false,
            };
        }
        if (durationDays !== null && durationDays <= 180) {
            return {
                num: String(durationDays),
                unit: "天限定展期",
                urgent: false,
            };
        }
        if (current.is_permanent) {
            return { num: "常设", unit: "馆藏基本陈列", urgent: false };
        }
        return {
            num: timing.daysRemaining !== null ? String(timing.daysRemaining) : "在展",
            unit: timing.daysRemaining !== null ? "天余期" : "正在展出",
            urgent: false,
        };
    })();

    const stepHero = (delta: number) => {
        if (candidates.length <= 1) return;
        setActiveIdx((prev) => (prev + delta + candidates.length) % candidates.length);
    };

    return (
        <section className="ex-hero" aria-label="本期焦点大展">
            <div className="ex-hero-stage">
                <button
                    type="button"
                    className="ex-hero-media-btn"
                    onClick={() => onSelectEvent(current)}
                    aria-label={`查看焦点大展：${current.title}`}
                >
                    {activeSlide ? (
                        <img
                            key={activeSlide.url}
                            src={activeSlide.url}
                            alt={activeSlide.caption || current.title}
                            referrerPolicy="no-referrer"
                            onError={() =>
                                setFailedUrls((prev) => ({
                                    ...prev,
                                    [activeSlide.url]: true,
                                }))
                            }
                        />
                    ) : (
                        <div className="ex-hero-fallback">
                            <span>{current.museum}</span>
                            <strong>{current.title}</strong>
                        </div>
                    )}
                </button>

                <div className="ex-hero-stage-bar">
                    <span className="ex-hero-caption-pill">
                        {activeSlide && !activeSlide.isPoster
                            ? `展品 · ${activeSlide.caption}`
                            : `${current.city}${current.area ? ` · ${current.area}` : ""} · ${current.museum}`}
                    </span>

                    {mediaSlides.length > 1 ? (
                        <div className="ex-hero-filmstrip" role="group" aria-label="展品图预览切换">
                            {mediaSlides.map((slide, idx) => (
                                <button
                                    key={slide.url}
                                    type="button"
                                    className="ex-hero-thumb"
                                    aria-label={`预览：${slide.caption}`}
                                    aria-pressed={idx === activeMediaIdx}
                                    onMouseEnter={() => setActiveMediaIdx(idx)}
                                    onClick={() => setActiveMediaIdx(idx)}
                                >
                                    <img
                                        src={slide.fallbackUrl || slide.url}
                                        alt=""
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                    />
                                </button>
                            ))}
                        </div>
                    ) : null}
                </div>
            </div>

            <div className="ex-hero-placard">
                <div className="ex-hero-placard-top">
                    <span className="ex-hero-kicker">
                        焦点推荐
                        {isFlagship ? " · 核心大馆" : ""}
                        {eraLabel ? ` · ${eraLabel}` : ""}
                    </span>

                    {candidates.length > 1 ? (
                        <div className="ex-hero-pager ex-num">
                            <button
                                type="button"
                                aria-label="上一场焦点展"
                                onClick={() => stepHero(-1)}
                            >
                                <ChevronLeft size={15} />
                            </button>
                            <span>
                                {String(safeIdx + 1).padStart(2, "0")} / {String(candidates.length).padStart(2, "0")}
                            </span>
                            <button
                                type="button"
                                aria-label="下一场焦点展"
                                onClick={() => stepHero(1)}
                            >
                                <ChevronRight size={15} />
                            </button>
                        </div>
                    ) : null}
                </div>

                <div className={`ex-hero-metric${bigMetric.urgent ? " is-urgent" : ""}`}>
                    <span className="ex-hero-metric-num ex-num">{bigMetric.num}</span>
                    <span className="ex-hero-metric-unit">{bigMetric.unit}</span>
                    {timing.closedToday ? (
                        <span className="ex-hero-closed-tag">今日闭馆</span>
                    ) : null}
                </div>

                <button
                    type="button"
                    className="ex-hero-title-btn"
                    onClick={() => onSelectEvent(current)}
                >
                    <h2>{current.title}</h2>
                </button>

                <div className="ex-hero-venue">
                    {current.museum}
                    {current.hall ? ` · ${current.hall}` : ""}
                </div>

                {current.highlights[0] ? (
                    <p className="ex-hero-lead">{current.highlights[0]}</p>
                ) : null}

                <div className="ex-hero-schedule">
                    <div className="ex-hero-schedule-row ex-num">
                        <span>{formatEventDateRange(current)}</span>
                        <span>
                            {[current.fee_label, current.closed_note].filter(Boolean).join(" · ")}
                        </span>
                    </div>
                    {!current.is_permanent ? (
                        <div className="ex-hero-progress">
                            <div
                                className={`ex-hero-progress-bar${timing.isClosingSoon ? " is-urgent" : ""}`}
                                style={{ width: `${Math.round(timing.progress * 100)}%` }}
                            />
                        </div>
                    ) : null}
                </div>

                <div className="ex-hero-actions">
                    <button
                        type="button"
                        className="ex-hero-cta"
                        onClick={() => onSelectEvent(current)}
                    >
                        <span>
                            {current.gallery?.length
                                ? `细览详情与 ${current.gallery.length} 张展品图`
                                : "细览展览详情"}
                        </span>
                        <ArrowRight size={14} aria-hidden="true" />
                    </button>

                    <button
                        type="button"
                        className={`ex-hero-save${wished ? " is-wished" : visited ? " is-visited" : ""}`}
                        aria-label={visited ? "已看过" : wished ? "移出想看清单" : "加入想看清单"}
                        aria-pressed={wished}
                        onClick={() => onToggleWish(current.id)}
                    >
                        {visited ? (
                            <Check size={15} />
                        ) : (
                            <Bookmark size={15} className={wished ? "fill-current" : ""} />
                        )}
                        <span>{visited ? "已看" : wished ? "已想看" : "想看"}</span>
                    </button>
                </div>
            </div>
        </section>
    );
};

export default HeroSpotlight;
