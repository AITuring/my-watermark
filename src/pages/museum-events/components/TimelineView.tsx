import React, { useMemo, useState } from "react";
import { Bookmark, CalendarPlus, Check, Compass, X } from "lucide-react";
import {
    addDaysIso,
    buildExhibitionIcs,
    dateRangeOverlaps,
    diffDays,
    downloadIcsFile,
    formatEventDateRange,
    formatShortDate,
    getAvailableDatesInWindow,
    getExhibitionTiming,
    getIsoWeekday,
    getMuseumTier,
    getUpcomingWeekendRange,
} from "../model";
import type { ExhibitionItem } from "../types";

interface TimelineViewProps {
    events: ExhibitionItem[];
    todayIso: string;
    scopeLabel: string;
    showCity: boolean;
    wishlistSet: Set<string>;
    visitedSet: Set<string>;
    onSelectEvent: (event: ExhibitionItem) => void;
    onToggleWish: (eventId: string) => void;
}

type TripPreset = "panorama" | "weekend" | "next14" | "nextMonth" | "custom";

const ROW_STEP = 30;

const TimelineView: React.FC<TimelineViewProps> = ({
    events,
    todayIso,
    scopeLabel,
    showCity,
    wishlistSet,
    visitedSet,
    onSelectEvent,
    onToggleWish,
}) => {
    const [preset, setPreset] = useState<TripPreset>("panorama");
    const [tripStart, setTripStart] = useState("");
    const [tripEnd, setTripEnd] = useState("");
    const [limit, setLimit] = useState(ROW_STEP);
    const [icsNotice, setIcsNotice] = useState("");

    const weekend = useMemo(() => getUpcomingWeekendRange(todayIso), [todayIso]);

    const applyPreset = (next: TripPreset) => {
        setPreset(next);
        setLimit(ROW_STEP);
        if (next === "panorama") {
            setTripStart("");
            setTripEnd("");
        } else if (next === "weekend") {
            setTripStart(weekend.start);
            setTripEnd(weekend.end);
        } else if (next === "next14") {
            setTripStart(todayIso);
            setTripEnd(addDaysIso(todayIso, 14));
        } else if (next === "nextMonth") {
            setTripStart(addDaysIso(todayIso, 15));
            setTripEnd(addDaysIso(todayIso, 45));
        }
    };

    // Visible Gantt horizon: adapts smoothly if user picks a custom trip outside default 82-day span
    const horizon = useMemo(() => {
        let startIso = addDaysIso(todayIso, -7);
        let endIso = addDaysIso(todayIso, 75);
        if (tripStart && tripStart < startIso) {
            startIso = addDaysIso(tripStart, -5);
        }
        if (tripEnd && tripEnd > endIso) {
            endIso = addDaysIso(tripEnd, 14);
        }
        const totalDays = Math.max(21, (diffDays(startIso, endIso) ?? 82) + 1);
        return { startIso, endIso, totalDays };
    }, [todayIso, tripEnd, tripStart]);

    // Month labels and weekend stripes along the Gantt horizon
    const { monthTicks, weekendBands, todayPct } = useMemo(() => {
        const months: Array<{ key: string; label: string; leftPct: number }> = [];
        const weekends: Array<{ key: string; leftPct: number; widthPct: number }> = [];
        let lastMonth = "";

        for (let i = 0; i < horizon.totalDays; i += 1) {
            const iso = addDaysIso(horizon.startIso, i);
            const ym = iso.slice(0, 7);
            if (ym !== lastMonth) {
                lastMonth = ym;
                const monthNum = Number(iso.slice(5, 7));
                months.push({
                    key: ym,
                    label: `${monthNum} 月`,
                    leftPct: (i / horizon.totalDays) * 100,
                });
            }
            const wd = getIsoWeekday(iso);
            if (wd === 6) {
                const spanDays = i + 1 < horizon.totalDays ? 2 : 1;
                weekends.push({
                    key: iso,
                    leftPct: (i / horizon.totalDays) * 100,
                    widthPct: (spanDays / horizon.totalDays) * 100,
                });
            }
        }

        const todayOffset = diffDays(horizon.startIso, todayIso) ?? 0;
        const pct = Math.max(0, Math.min(100, ((todayOffset + 0.5) / horizon.totalDays) * 100));
        return { monthTicks: months, weekendBands: weekends, todayPct: pct };
    }, [horizon, todayIso]);

    const tripBand = useMemo(() => {
        if (!tripStart || !tripEnd || tripEnd < tripStart) return null;
        const sOff = Math.max(0, diffDays(horizon.startIso, tripStart) ?? 0);
        const eOff = Math.min(horizon.totalDays - 1, diffDays(horizon.startIso, tripEnd) ?? horizon.totalDays - 1);
        if (eOff < sOff) return null;
        return {
            leftPct: (sOff / horizon.totalDays) * 100,
            widthPct: Math.max(1.5, ((eOff - sOff + 1) / horizon.totalDays) * 100),
        };
    }, [horizon, tripEnd, tripStart]);

    const { datedRows, permanentCount, openDuringTripCount } = useMemo(() => {
        const hasTrip = Boolean(tripStart && tripEnd && tripEnd >= tripStart);
        let perm = 0;
        let openInTrip = 0;
        const rows: Array<{
            event: ExhibitionItem;
            timing: ReturnType<typeof getExhibitionTiming>;
            isFlagship: boolean;
            leftPct: number;
            widthPct: number;
            clippedLeft: boolean;
            clippedRight: boolean;
            tripAvailability: ReturnType<typeof getAvailableDatesInWindow> | null;
        }> = [];

        for (const event of events) {
            if (event.is_permanent || !event.start_date || !event.end_date) {
                perm += 1;
                continue;
            }
            if (hasTrip && !dateRangeOverlaps(event, tripStart, tripEnd)) {
                continue;
            }
            // Only show dated events that overlap the visible horizon
            if (!dateRangeOverlaps(event, horizon.startIso, horizon.endIso)) {
                continue;
            }

            const rawStart = diffDays(horizon.startIso, event.start_date) ?? 0;
            const rawEnd = diffDays(horizon.startIso, event.end_date) ?? horizon.totalDays - 1;
            const clippedLeft = rawStart < 0;
            const clippedRight = rawEnd >= horizon.totalDays;
            const clampedStart = Math.max(0, rawStart);
            const clampedEnd = Math.min(horizon.totalDays - 1, rawEnd);
            const leftPct = (clampedStart / horizon.totalDays) * 100;
            const widthPct = Math.max(2.4, ((clampedEnd - clampedStart + 1) / horizon.totalDays) * 100);
            const tripAvailability = hasTrip ? getAvailableDatesInWindow(event, tripStart, tripEnd) : null;

            if (tripAvailability && tripAvailability.openDays > 0) {
                openInTrip += 1;
            }

            rows.push({
                event,
                timing: getExhibitionTiming(event, todayIso),
                isFlagship: getMuseumTier(event) === 4,
                leftPct,
                widthPct,
                clippedLeft,
                clippedRight,
                tripAvailability,
            });
        }

        // In timeline view, when a trip window is active, keep flagship priority order while moving
        // museums closed on ALL trip days to the bottom and surfacing shows closing during/right after the trip
        if (hasTrip) {
            rows.sort((a, b) => {
                const aClosed = a.tripAvailability?.closedOnAll ? 1 : 0;
                const bClosed = b.tripAvailability?.closedOnAll ? 1 : 0;
                if (aClosed !== bClosed) return aClosed - bClosed;
                return 0;
            });
        }

        return { datedRows: rows, permanentCount: perm, openDuringTripCount: openInTrip };
    }, [events, horizon, todayIso, tripEnd, tripStart]);

    const visibleRows = useMemo(() => datedRows.slice(0, limit), [datedRows, limit]);
    const hasTripWindow = Boolean(tripStart && tripEnd && tripEnd >= tripStart);

    const handleExportTripIcs = () => {
        const targetEvents = datedRows
            .filter((r) => !r.tripAvailability?.closedOnAll)
            .slice(0, 12)
            .map((r) => r.event);
        if (!targetEvents.length) return;
        const ics = buildExhibitionIcs(targetEvents, todayIso, {
            calendarName: hasTripWindow
                ? `${scopeLabel}观展行程（${formatShortDate(tripStart)}–${formatShortDate(tripEnd)}）`
                : `${scopeLabel}特展排期提醒`,
            tripDateIso: hasTripWindow ? tripStart : undefined,
        });
        downloadIcsFile(
            ics,
            hasTripWindow ? `${scopeLabel}观展行程-${tripStart}.ics` : `${scopeLabel}特展提醒-${todayIso}.ics`,
        );
        setIcsNotice(`已导出 ${targetEvents.length} 场特展至 .ics 日历文件`);
        window.setTimeout(() => setIcsNotice(""), 2600);
    };

    return (
        <div className="ex-tl-wrap">
            <div className="ex-tl-toolbar">
                <div className="ex-tl-presets" role="group" aria-label="排期窗口">
                    <span className="ex-tl-label">
                        <Compass size={13} aria-hidden="true" />
                        出行窗口
                    </span>
                    <button
                        type="button"
                        className="ex-kind-btn"
                        aria-pressed={preset === "panorama"}
                        onClick={() => applyPreset("panorama")}
                    >
                        未来 75 天全景
                    </button>
                    <button
                        type="button"
                        className="ex-kind-btn"
                        aria-pressed={preset === "weekend"}
                        onClick={() => applyPreset("weekend")}
                    >
                        本周末
                    </button>
                    <button
                        type="button"
                        className="ex-kind-btn"
                        aria-pressed={preset === "next14"}
                        onClick={() => applyPreset("next14")}
                    >
                        未来两周
                    </button>
                    <button
                        type="button"
                        className="ex-kind-btn"
                        aria-pressed={preset === "nextMonth"}
                        onClick={() => applyPreset("nextMonth")}
                    >
                        下个月
                    </button>
                </div>

                <div className="ex-tl-custom">
                    <label className="ex-tl-date-field">
                        <span>出行</span>
                        <input
                            type="date"
                            aria-label="出行开始日期"
                            value={tripStart}
                            onChange={(e) => {
                                const val = e.target.value;
                                setTripStart(val);
                                if (val && (!tripEnd || tripEnd < val)) {
                                    setTripEnd(addDaysIso(val, 2));
                                }
                                setPreset(val ? "custom" : "panorama");
                            }}
                        />
                    </label>
                    <span className="ex-tl-sep" aria-hidden="true">–</span>
                    <label className="ex-tl-date-field">
                        <span className="sr-only">出行结束日期</span>
                        <input
                            type="date"
                            aria-label="出行结束日期"
                            value={tripEnd}
                            onChange={(e) => {
                                setTripEnd(e.target.value);
                                setPreset(e.target.value ? "custom" : "panorama");
                            }}
                        />
                    </label>
                    {hasTripWindow ? (
                        <button
                            type="button"
                            className="ex-tl-clear-btn"
                            aria-label="清除出行窗口"
                            onClick={() => applyPreset("panorama")}
                        >
                            <X size={13} />
                        </button>
                    ) : null}

                    <button
                        type="button"
                        className="ex-btn-secondary ex-tl-ics-btn"
                        disabled={!datedRows.length}
                        onClick={handleExportTripIcs}
                    >
                        <CalendarPlus size={13} aria-hidden="true" />
                        {hasTripWindow ? "导出行程 .ics" : "导出闭幕提醒 .ics"}
                    </button>
                </div>
            </div>

            {hasTripWindow || icsNotice ? (
                <div className="ex-tl-summary ex-num">
                    {hasTripWindow ? (
                        <span>
                            <strong>
                                {formatShortDate(tripStart)} – {formatShortDate(tripEnd)}
                            </strong>
                            {" 期间，"}
                            {scopeLabel}共有 <strong>{openDuringTripCount}</strong> 场特展正常开放（已自动核验周闭馆日）
                        </span>
                    ) : null}
                    {icsNotice ? <span className="ex-tl-notice">{icsNotice}</span> : null}
                </div>
            ) : null}

            {!datedRows.length ? (
                <div className="ex-empty">
                    <h3>该时间窗口内暂无带明确展期的特展</h3>
                    <p>可以切回「未来 75 天全景」或更换出行日期范围。</p>
                </div>
            ) : (
                <div className="ex-tl-board">
                    <div className="ex-tl-ruler">
                        <div className="ex-tl-ruler-left">展览与场馆（按优先级）</div>
                        <div className="ex-tl-ruler-track ex-num">
                            {weekendBands.map((wb) => (
                                <span
                                    key={`wk-head-${wb.key}`}
                                    className="ex-tl-weekend-band"
                                    style={{ left: `${wb.leftPct}%`, width: `${wb.widthPct}%` }}
                                    aria-hidden="true"
                                />
                            ))}
                            {tripBand ? (
                                <span
                                    className="ex-tl-trip-band"
                                    style={{ left: `${tripBand.leftPct}%`, width: `${tripBand.widthPct}%` }}
                                    aria-hidden="true"
                                />
                            ) : null}
                            {monthTicks.map((mt) => (
                                <span
                                    key={mt.key}
                                    className="ex-tl-month-tick"
                                    style={{ left: `${mt.leftPct}%` }}
                                >
                                    {mt.label}
                                </span>
                            ))}
                            <span
                                className="ex-tl-today-pin"
                                style={{ left: `${todayPct}%` }}
                            >
                                今日 {formatShortDate(todayIso)}
                            </span>
                        </div>
                    </div>

                    <div className="ex-tl-rows">
                        {visibleRows.map((row) => {
                            const wished = wishlistSet.has(row.event.id);
                            const visited = visitedSet.has(row.event.id);
                            const toneClass = row.tripAvailability?.closedOnAll
                                ? "is-closed"
                                : row.timing.isClosingSoon
                                  ? "is-urgent"
                                  : row.timing.phase === "upcoming"
                                    ? "is-upcoming"
                                    : "is-ongoing";

                            return (
                                <div key={row.event.id} className={`ex-tl-row${row.tripAvailability?.closedOnAll ? " is-dim" : ""}`}>
                                    <div className="ex-tl-cell-info">
                                        <button
                                            type="button"
                                            className="ex-tl-title-btn"
                                            onClick={() => onSelectEvent(row.event)}
                                        >
                                            {row.event.title}
                                        </button>
                                        <div className="ex-tl-sub ex-num">
                                            <span className="truncate">
                                                {row.event.museum}
                                                {showCity ? ` · ${row.event.city}` : ""}
                                            </span>
                                            {row.tripAvailability ? (
                                                row.tripAvailability.closedOnAll ? (
                                                    <span className="ex-meta-alert shrink-0">行程日闭馆</span>
                                                ) : (
                                                    <span className="ex-tl-open-pill shrink-0">
                                                        可看 {row.tripAvailability.openDays} 天
                                                    </span>
                                                )
                                            ) : row.timing.isClosingSoon ? (
                                                <span className="ex-meta-alert shrink-0">{row.timing.badgeLabel}</span>
                                            ) : row.isFlagship ? (
                                                <span className="ex-tl-flagship shrink-0">核心大馆</span>
                                            ) : null}
                                        </div>
                                    </div>

                                    <button
                                        type="button"
                                        className="ex-tl-cell-track"
                                        onClick={() => onSelectEvent(row.event)}
                                        aria-label={`${row.event.title} 展期 ${formatEventDateRange(row.event)}`}
                                    >
                                        {weekendBands.map((wb) => (
                                            <span
                                                key={`${row.event.id}-wk-${wb.key}`}
                                                className="ex-tl-weekend-band"
                                                style={{ left: `${wb.leftPct}%`, width: `${wb.widthPct}%` }}
                                                aria-hidden="true"
                                            />
                                        ))}
                                        {tripBand ? (
                                            <span
                                                className="ex-tl-trip-band"
                                                style={{ left: `${tripBand.leftPct}%`, width: `${tripBand.widthPct}%` }}
                                                aria-hidden="true"
                                            />
                                        ) : null}
                                        <span
                                            className="ex-tl-today-line"
                                            style={{ left: `${todayPct}%` }}
                                            aria-hidden="true"
                                        />
                                        <span
                                            className={`ex-tl-bar ex-num ${toneClass}${row.clippedLeft ? " is-clip-l" : ""}${row.clippedRight ? " is-clip-r" : ""}`}
                                            style={{ left: `${row.leftPct}%`, width: `${row.widthPct}%` }}
                                        >
                                            {row.widthPct >= 14 ? (
                                                <span className="ex-tl-bar-label">
                                                    {row.clippedLeft
                                                        ? `至 ${formatShortDate(row.event.end_date)}${row.timing.isClosingSoon ? ` · ${row.timing.badgeLabel}` : ""}`
                                                        : `${formatShortDate(row.event.start_date)} – ${formatShortDate(row.event.end_date)}`}
                                                </span>
                                            ) : null}
                                        </span>
                                        {row.widthPct < 14 ? (
                                            <span
                                                className={`ex-tl-bar-outside ex-num ${toneClass}`}
                                                style={{ left: `calc(${Math.min(82, row.leftPct + row.widthPct)}% + 8px)` }}
                                            >
                                                至 {formatShortDate(row.event.end_date)}
                                                {row.timing.isClosingSoon ? ` · ${row.timing.badgeLabel}` : ""}
                                            </span>
                                        ) : null}
                                    </button>

                                    <button
                                        type="button"
                                        className={`ex-row-save-btn${wished ? " is-wished" : visited ? " is-visited" : ""}`}
                                        aria-label={visited ? "已看过" : wished ? "移出想看清单" : "加入想看清单"}
                                        aria-pressed={wished}
                                        onClick={() => onToggleWish(row.event.id)}
                                    >
                                        {visited ? (
                                            <Check size={14} />
                                        ) : (
                                            <Bookmark size={14} className={wished ? "fill-current" : ""} />
                                        )}
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            <div className="ex-pagination ex-num">
                <span>
                    排期显示 {visibleRows.length} / {datedRows.length} 场特展
                    {permanentCount > 0 ? `（另有 ${permanentCount} 场常设陈列全时段开放）` : ""}
                </span>
                {visibleRows.length < datedRows.length ? (
                    <button
                        type="button"
                        className="ex-load-more-btn"
                        onClick={() => setLimit((n) => n + ROW_STEP)}
                    >
                        展开更多排期（剩余 {datedRows.length - visibleRows.length} 场）
                    </button>
                ) : null}
            </div>
        </div>
    );
};

export default TimelineView;
