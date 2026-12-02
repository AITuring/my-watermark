import React, { useState } from "react";
import { ArrowUpRight, Bookmark, Check, Layers } from "lucide-react";
import {
    buildExternalMapLinks,
    formatEventDateRange,
    getEraLabel,
    getExhibitionTiming,
    isNightOpenEvent,
} from "../model";
import type { ExhibitionItem, MuseumGroup } from "../types";

interface MuseumGroupListProps {
    groups: MuseumGroup[];
    todayIso: string;
    showCity: boolean;
    wishlistSet: Set<string>;
    visitedSet: Set<string>;
    onSelectEvent: (event: ExhibitionItem) => void;
    onToggleWish: (eventId: string) => void;
    onPackMuseum?: (eventIds: string[]) => void;
}

const MuseumGroupList: React.FC<MuseumGroupListProps> = ({
    groups,
    todayIso,
    showCity,
    wishlistSet,
    visitedSet,
    onSelectEvent,
    onToggleWish,
    onPackMuseum,
}) => {
    const [packedKey, setPackedKey] = useState("");

    return (
        <div className="ex-museum-list">
            {groups.map((group) => {
                const primaryMap = buildExternalMapLinks(group)[0];
                const hasNight = group.events.some((ev) => isNightOpenEvent(ev));
                const urgentCount = group.events.filter((ev) => getExhibitionTiming(ev, todayIso).isClosingSoon).length;
                const packableIds = group.events
                    .filter((ev) => !wishlistSet.has(ev.id) && !visitedSet.has(ev.id))
                    .map((ev) => ev.id);

                const metaParts = [
                    showCity ? `${group.city}${group.area ? ` · ${group.area}` : ""}` : "",
                    group.hours_summary,
                    group.closed_note,
                    hasNight ? "有延时/夜场" : "",
                ].filter(Boolean);

                return (
                    <section key={group.key} className="ex-museum-section">
                        <header className="ex-museum-head">
                            <div className="min-w-0 flex-1">
                                <div className="ex-museum-title-row">
                                    <h3 className="ex-museum-name">{group.museum}</h3>
                                    {group.museumTier === 4 ? (
                                        <span className="ex-tier-chip">核心大馆</span>
                                    ) : null}
                                    <span className="ex-museum-count ex-num">
                                        {group.events.length >= 2
                                            ? `一馆连看 ${group.events.length} 场`
                                            : `${group.events.length} 场`}
                                        {urgentCount > 0 ? ` · ${urgentCount} 场临期` : ""}
                                    </span>
                                    {group.closedToday ? (
                                        <span className="ex-meta-alert text-xs">今日闭馆</span>
                                    ) : null}
                                </div>
                                {metaParts.length ? (
                                    <div className="ex-museum-sub ex-num">{metaParts.join(" · ")}</div>
                                ) : null}
                            </div>

                            <div className="ex-museum-head-actions">
                                {onPackMuseum && group.events.length >= 2 ? (
                                    <button
                                        type="button"
                                        className="ex-museum-pack-btn"
                                        disabled={!packableIds.length}
                                        onClick={() => {
                                            onPackMuseum(packableIds);
                                            setPackedKey(group.key);
                                            window.setTimeout(() => setPackedKey(""), 2000);
                                        }}
                                    >
                                        <Layers size={12} aria-hidden="true" />
                                        {packedKey === group.key
                                            ? "已打包入清单"
                                            : packableIds.length
                                              ? `打包 ${packableIds.length} 场`
                                              : "全部已在清单"}
                                    </button>
                                ) : null}

                                {primaryMap ? (
                                    <a
                                        href={primaryMap.url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="ex-museum-nav-link shrink-0"
                                    >
                                        {primaryMap.label}
                                        <ArrowUpRight size={13} aria-hidden="true" />
                                    </a>
                                ) : null}
                            </div>
                        </header>

                        <div className="ex-museum-rows">
                            {group.events.map((event) => {
                                const timing = getExhibitionTiming(event, todayIso);
                                const eraLabel = getEraLabel(event);
                                const wished = wishlistSet.has(event.id);
                                const visited = visitedSet.has(event.id);
                                const thumb = event.poster_url || event.cover_url;

                                const rowMeta = [
                                    formatEventDateRange(event),
                                    eraLabel,
                                    event.hall,
                                    event.fee_type === "free" ? "免费" : event.fee_type === "paid" ? event.fee_label : "",
                                ].filter(Boolean);

                                return (
                                    <div key={event.id} className="ex-museum-row">
                                        {thumb ? (
                                            <button
                                                type="button"
                                                className="ex-museum-row-thumb"
                                                onClick={() => onSelectEvent(event)}
                                                aria-label={`查看 ${event.title}`}
                                            >
                                                <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                                            </button>
                                        ) : null}

                                        <button
                                            type="button"
                                            className="ex-museum-row-main"
                                            onClick={() => onSelectEvent(event)}
                                        >
                                            <div className="ex-museum-row-title">{event.title}</div>
                                            <div className="ex-museum-row-meta ex-num">
                                                {timing.isClosingSoon ? (
                                                    <span className="ex-meta-alert">{timing.badgeLabel} · </span>
                                                ) : timing.phase === "upcoming" ? (
                                                    <span className="ex-meta-upcoming">{timing.badgeLabel} · </span>
                                                ) : null}
                                                {rowMeta.join(" · ")}
                                            </div>
                                        </button>

                                        <button
                                            type="button"
                                            className={`ex-row-save-btn${wished ? " is-wished" : visited ? " is-visited" : ""}`}
                                            aria-label={visited ? "已看过" : wished ? "移出想看清单" : "加入想看清单"}
                                            aria-pressed={wished}
                                            onClick={() => onToggleWish(event.id)}
                                        >
                                            {visited ? (
                                                <Check size={15} />
                                            ) : (
                                                <Bookmark size={15} className={wished ? "fill-current" : ""} />
                                            )}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                );
            })}
        </div>
    );
};

export default MuseumGroupList;
