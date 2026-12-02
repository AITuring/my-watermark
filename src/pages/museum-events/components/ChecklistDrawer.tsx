import React, { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
    CalendarPlus,
    Check,
    Copy,
    Download,
    Image as ImageIcon,
    Navigation,
    Trash2,
    Upload,
    X,
} from "lucide-react";
import {
    buildChecklistPlainText,
    buildExhibitionIcs,
    buildExternalMapLinks,
    computePassportStats,
    downloadIcsFile,
    formatEventDateRange,
    getExhibitionTiming,
    groupChecklistByCityAndMuseum,
} from "../model";
import { renderChecklistShareBlob } from "../shareCard";
import type { ExhibitionItem } from "../types";

interface ChecklistDrawerProps {
    open: boolean;
    todayIso: string;
    isDark: boolean;
    wishlistEvents: ExhibitionItem[];
    visitedEvents: ExhibitionItem[];
    archiveLoading: boolean;
    onClose: () => void;
    onSelectEvent: (event: ExhibitionItem) => void;
    onToggleWish: (eventId: string) => void;
    onToggleVisited: (eventId: string) => void;
    onClearWishlist: () => void;
    onExportBackup: () => void;
    onImportBackupText: (rawText: string) => { wishCount: number; visitedCount: number };
}

const ChecklistDrawer: React.FC<ChecklistDrawerProps> = ({
    open,
    todayIso,
    isDark,
    wishlistEvents,
    visitedEvents,
    archiveLoading,
    onClose,
    onSelectEvent,
    onToggleWish,
    onToggleVisited,
    onClearWishlist,
    onExportBackup,
    onImportBackupText,
}) => {
    const [tab, setTab] = useState<"wishlist" | "visited">("wishlist");
    const [feedback, setFeedback] = useState("");
    const [exportingImage, setExportingImage] = useState(false);
    const importRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!open) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [open, onClose]);

    const currentEvents = tab === "wishlist" ? wishlistEvents : visitedEvents;
    const grouped = useMemo(
        () => groupChecklistByCityAndMuseum(currentEvents, todayIso),
        [currentEvents, todayIso],
    );
    const museumCount = useMemo(
        () => grouped.reduce((sum, cityGroup) => sum + cityGroup.museums.length, 0),
        [grouped],
    );
    const passport = useMemo(
        () => computePassportStats(visitedEvents, wishlistEvents, todayIso),
        [todayIso, visitedEvents, wishlistEvents],
    );

    if (!open) return null;

    const showFeedback = (msg: string) => {
        setFeedback(msg);
        window.setTimeout(() => setFeedback(""), 2400);
    };

    const handleExportIcs = () => {
        if (!currentEvents.length) return;
        const ics = buildExhibitionIcs(currentEvents, todayIso, {
            calendarName: tab === "wishlist" ? "我的想看展闭幕提醒" : "我的观展足迹日历",
        });
        downloadIcsFile(ics, `${tab === "wishlist" ? "看展闭幕提醒" : "观展足迹"}-${todayIso}.ics`);
        showFeedback(`已导出 ${currentEvents.length} 场展览的 .ics 日历提醒`);
    };

    const handleCopyText = async () => {
        if (!currentEvents.length) return;
        const text = buildChecklistPlainText(
            currentEvents,
            todayIso,
            tab === "wishlist" ? "我的看展清单" : "我的看展足迹",
        );
        try {
            await navigator.clipboard.writeText(text);
            showFeedback("已复制文本清单，可直接粘贴分享");
        } catch {
            showFeedback("无法写入剪贴板，请手动导出图片或备份");
        }
    };

    const handleExportPng = async () => {
        if (!currentEvents.length || exportingImage) return;
        setExportingImage(true);
        try {
            const blob = await renderChecklistShareBlob({
                events: currentEvents,
                todayIso,
                mode: tab,
                isDark,
            });
            if (!blob) {
                showFeedback("导出图片失败，请稍后重试");
                return;
            }
            const fileName = `${tab === "wishlist" ? "看展清单" : "看展足迹"}-${todayIso}.png`;
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = fileName;
            anchor.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            showFeedback("已导出高清清单图");
        } finally {
            setExportingImage(false);
        }
    };

    const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        try {
            if (file.size > 1024 * 1024) {
                throw new Error("备份文件过大，请选择临展雷达导出的 JSON 文件。");
            }
            const result = onImportBackupText(await file.text());
            showFeedback(`已合并 ${result.wishCount} 条想看、${result.visitedCount} 条已看`);
        } catch (err) {
            showFeedback(err instanceof Error ? err.message : "备份文件读取失败");
        }
    };

    return (
        <div
            className="ex-drawer-backdrop"
            role="presentation"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <aside
                className="ex-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="看展护照"
            >
                <header className="ex-drawer-header">
                    <div className="ex-drawer-eyebrow">
                        <strong className="text-[14px] font-semibold text-[var(--ex-ink)]">看展护照</strong>
                        {currentEvents.length ? (
                            <span className="ex-num">
                                {grouped.length} 城 · {museumCount} 馆 · {currentEvents.length} 展
                            </span>
                        ) : null}
                    </div>
                    <button
                        type="button"
                        className="ex-drawer-close"
                        aria-label="关闭护照"
                        onClick={onClose}
                    >
                        <X size={16} />
                    </button>
                </header>

                <div className="ex-checklist-tabs">
                    <button
                        type="button"
                        className="ex-tab"
                        aria-pressed={tab === "wishlist"}
                        onClick={() => setTab("wishlist")}
                    >
                        想看清单
                        <span className="ex-tab-count ex-num">{wishlistEvents.length}</span>
                    </button>
                    <button
                        type="button"
                        className="ex-tab"
                        aria-pressed={tab === "visited"}
                        onClick={() => setTab("visited")}
                    >
                        印章足迹
                        <span className="ex-tab-count ex-num">{visitedEvents.length}</span>
                    </button>
                </div>

                <div className="ex-drawer-body">
                    <div className="ex-checklist-tools">
                        {tab === "wishlist" ? (
                            <button
                                type="button"
                                className="ex-btn-secondary"
                                disabled={!currentEvents.length}
                                onClick={handleExportIcs}
                            >
                                <CalendarPlus size={13} />
                                日历提醒 .ics
                            </button>
                        ) : null}
                        <button
                            type="button"
                            className="ex-btn-secondary"
                            disabled={!currentEvents.length}
                            onClick={() => void handleCopyText()}
                        >
                            <Copy size={13} />
                            复制文本
                        </button>
                        <button
                            type="button"
                            className="ex-btn-secondary"
                            disabled={!currentEvents.length || exportingImage}
                            onClick={() => void handleExportPng()}
                        >
                            <ImageIcon size={13} />
                            {exportingImage ? "生成中…" : "导出长图"}
                        </button>
                        <button
                            type="button"
                            className="ex-btn-secondary"
                            disabled={!wishlistEvents.length && !visitedEvents.length}
                            onClick={onExportBackup}
                        >
                            <Download size={13} />
                            备份
                        </button>
                        <button
                            type="button"
                            className="ex-btn-secondary"
                            onClick={() => importRef.current?.click()}
                        >
                            <Upload size={13} />
                            导入
                        </button>
                        <input
                            ref={importRef}
                            type="file"
                            accept="application/json,.json"
                            className="hidden"
                            onChange={(e) => void handleImportFile(e)}
                        />
                        {tab === "wishlist" && wishlistEvents.length > 0 ? (
                            <button
                                type="button"
                                className="ex-link-btn ml-auto text-[var(--ex-subtle)]"
                                onClick={onClearWishlist}
                            >
                                清空想看
                            </button>
                        ) : null}
                    </div>

                    {tab === "wishlist" && passport.urgentWishlistCount > 0 ? (
                        <div className="ex-passport-alert ex-num">
                            有 <strong>{passport.urgentWishlistCount}</strong> 场想看展将在 21 天内闭幕，可点击上方「日历提醒 .ics」提前写入系统日历。
                        </div>
                    ) : null}

                    {tab === "visited" && passport.exhibitionCount > 0 ? (
                        <section className="ex-passport-card" aria-label="观展印章档案">
                            <div className="ex-passport-stats ex-num">
                                <div>
                                    <strong>{passport.cityCount}</strong>
                                    <span>座城市</span>
                                </div>
                                <div>
                                    <strong>{passport.museumCount}</strong>
                                    <span>座展馆</span>
                                </div>
                                <div>
                                    <strong>{passport.exhibitionCount}</strong>
                                    <span>场展览</span>
                                </div>
                            </div>
                            {passport.topEraLabel || passport.topDynastyLabel ? (
                                <div className="ex-passport-taste">
                                    观展脉络偏好：
                                    <strong>
                                        {[passport.topEraLabel, passport.topDynastyLabel].filter(Boolean).join(" · ")}
                                    </strong>
                                </div>
                            ) : null}

                            <div className="ex-passport-stamps" aria-label="展馆印章墙">
                                {passport.stamps.map((stamp, idx) => {
                                    const tilt = idx % 3 === 0 ? "-1.8deg" : idx % 3 === 1 ? "1.4deg" : "-0.8deg";
                                    return (
                                        <div
                                            key={stamp.key}
                                            className={`ex-seal-stamp${stamp.isFlagship ? " is-flagship" : ""}`}
                                            style={{ transform: `rotate(${tilt})` }}
                                        >
                                            <span className="ex-seal-top ex-num">
                                                {stamp.city} · {stamp.latestYear}
                                            </span>
                                            <span className="ex-seal-name">{stamp.museum}</span>
                                            <span className="ex-seal-foot ex-num">
                                                {stamp.count > 1 ? `观展 ×${stamp.count}` : "观展印记"}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ) : null}

                    {feedback ? (
                        <div className="mb-4 rounded-[3px] border border-[var(--ex-accent)] bg-[var(--ex-accent-soft)] px-3 py-2 text-xs text-[var(--ex-accent)]">
                            {feedback}
                        </div>
                    ) : null}

                    {archiveLoading ? (
                        <div className="mb-4 text-xs text-[var(--ex-muted)]">正在同步已归档的历史展览信息…</div>
                    ) : null}

                    {grouped.length ? (
                        grouped.map((cityGroup) => (
                            <section key={`${cityGroup.region}-${cityGroup.city}`} className="ex-checklist-city">
                                <div className="ex-checklist-city-head">
                                    <span>
                                        {cityGroup.city}
                                        {cityGroup.area ? ` · ${cityGroup.area}` : ""}
                                    </span>
                                    <span className="text-xs font-normal text-[var(--ex-muted)] ex-num">
                                        {cityGroup.museums.reduce((s, m) => s + m.events.length, 0)} 场
                                    </span>
                                </div>

                                {cityGroup.museums.map((museum) => {
                                    const primaryMap = buildExternalMapLinks({
                                        museum: museum.museum,
                                        city: cityGroup.city,
                                        address: museum.address,
                                        region: cityGroup.region,
                                    })[0];

                                    return (
                                        <div key={`${cityGroup.city}-${museum.museum}`} className="ex-checklist-museum">
                                            <div className="ex-checklist-museum-head">
                                                <div className="min-w-0">
                                                    <div className="ex-checklist-museum-name">
                                                        {museum.museum}
                                                        {museum.closedToday ? (
                                                            <span className="ex-stamp ex-stamp-closed-today ml-2">
                                                                今日闭馆
                                                            </span>
                                                        ) : null}
                                                    </div>
                                                    {museum.closed_note || museum.address ? (
                                                        <div className="ex-checklist-museum-meta">
                                                            {[museum.closed_note, museum.address].filter(Boolean).join(" · ")}
                                                        </div>
                                                    ) : null}
                                                </div>
                                                {primaryMap ? (
                                                    <a
                                                        href={primaryMap.url}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="ex-map-link shrink-0"
                                                    >
                                                        <Navigation size={11} aria-hidden="true" />
                                                        导航
                                                    </a>
                                                ) : null}
                                            </div>

                                            {museum.events.map((event) => {
                                                const timing = getExhibitionTiming(event, todayIso);
                                                return (
                                                    <div key={event.id} className="ex-checklist-item">
                                                        <button
                                                            type="button"
                                                            className="ex-checklist-item-main"
                                                            onClick={() => {
                                                                onClose();
                                                                onSelectEvent(event);
                                                            }}
                                                        >
                                                            <div className="ex-checklist-item-title">{event.title}</div>
                                                            <div className="ex-checklist-item-sub ex-num">
                                                                {tab === "wishlist" && timing.isClosingSoon ? (
                                                                    <span className="ex-stamp ex-stamp-urgent">
                                                                        {timing.badgeLabel}
                                                                    </span>
                                                                ) : tab === "wishlist" && timing.phase === "ended" ? (
                                                                    <span className="ex-stamp ex-stamp-muted">已结束</span>
                                                                ) : null}
                                                                <span>{formatEventDateRange(event)}</span>
                                                                {event.fee_label ? <span>· {event.fee_label}</span> : null}
                                                            </div>
                                                        </button>

                                                        <div className="ex-card-actions">
                                                            {tab === "wishlist" ? (
                                                                <>
                                                                    <button
                                                                        type="button"
                                                                        className="ex-icon-action"
                                                                        title="标记为已看"
                                                                        aria-label={`标记 ${event.title} 为已看`}
                                                                        onClick={() => onToggleVisited(event.id)}
                                                                    >
                                                                        <Check size={14} />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="ex-icon-action"
                                                                        title="移出想看"
                                                                        aria-label={`移出 ${event.title}`}
                                                                        onClick={() => onToggleWish(event.id)}
                                                                    >
                                                                        <Trash2 size={13} />
                                                                    </button>
                                                                </>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    className="ex-icon-action"
                                                                    title="取消已看"
                                                                    aria-label={`取消已看 ${event.title}`}
                                                                    onClick={() => onToggleVisited(event.id)}
                                                                >
                                                                    <Trash2 size={13} />
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    );
                                })}
                            </section>
                        ))
                    ) : (
                        <div className="ex-empty">
                            <h3>{tab === "wishlist" ? "想看清单还是空的" : "还没有已看足迹"}</h3>
                            <p>
                                {tab === "wishlist"
                                    ? "浏览展讯时点击卡片右下角的书签图标，同城、同馆的展览会自动归组到这里，方便出门前核对展期和闭馆日。"
                                    : "看完展后点击对勾图标，慢慢攒起你的年度观展档案。"}
                            </p>
                        </div>
                    )}
                </div>
            </aside>
        </div>
    );
};

export default ChecklistDrawer;
