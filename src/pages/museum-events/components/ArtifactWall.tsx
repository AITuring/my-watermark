import React, { useMemo, useState } from "react";
import { Bookmark, Check, Sparkles } from "lucide-react";
import { buildArtifactFeed } from "../model";
import type { DynastyKey, ExhibitionItem } from "../types";

interface ArtifactWallProps {
    events: ExhibitionItem[];
    todayIso: string;
    dynasty: DynastyKey;
    showCity: boolean;
    wishlistSet: Set<string>;
    visitedSet: Set<string>;
    onSelectArtifact: (event: ExhibitionItem, artifactUrl: string) => void;
    onToggleWish: (eventId: string) => void;
}

const BATCH_SIZE = 36;

const ArtifactWall: React.FC<ArtifactWallProps> = ({
    events,
    todayIso,
    dynasty,
    showCity,
    wishlistSet,
    visitedSet,
    onSelectArtifact,
    onToggleWish,
}) => {
    const [density, setDensity] = useState<"curated" | "all">("curated");
    const [limit, setLimit] = useState(BATCH_SIZE);
    const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

    const allArtifacts = useMemo(
        () => buildArtifactFeed(events, todayIso, dynasty, density === "curated" ? 1 : 6),
        [density, dynasty, events, todayIso],
    );

    const visiblePool = useMemo(
        () => allArtifacts.filter((item) => !failedUrls[item.url]),
        [allArtifacts, failedUrls],
    );

    const visibleItems = useMemo(() => visiblePool.slice(0, limit), [limit, visiblePool]);

    if (!visiblePool.length) {
        return (
            <div className="ex-empty">
                <h3>当前条件下暂无可浏览的展品实拍图</h3>
                <p>可以切换其他城市、朝代或展期标签，探索全国与海外正在展出的数千件文物与艺术品。</p>
            </div>
        );
    }

    return (
        <div className="ex-artifact-wrap">
            <div className="ex-artifact-bar">
                <div className="ex-artifact-bar-copy">
                    <Sparkles size={14} aria-hidden="true" />
                    <span>
                        以物寻展 · 当前汇集 <strong className="ex-num">{visiblePool.length}</strong> 件在展器物实拍，点击任意展品直达所属特展
                    </span>
                </div>

                <div className="ex-artifact-density" role="group" aria-label="展品密度">
                    <button
                        type="button"
                        className="ex-kind-btn"
                        aria-pressed={density === "curated"}
                        onClick={() => {
                            setDensity("curated");
                            setLimit(BATCH_SIZE);
                        }}
                    >
                        每展代表作
                    </button>
                    <button
                        type="button"
                        className="ex-kind-btn"
                        aria-pressed={density === "all"}
                        onClick={() => {
                            setDensity("all");
                            setLimit(BATCH_SIZE);
                        }}
                    >
                        全部展品图
                    </button>
                </div>
            </div>

            <div className="ex-artifact-masonry">
                {visibleItems.map((item) => {
                    const wished = wishlistSet.has(item.event.id);
                    const visited = visitedSet.has(item.event.id);
                    const urgentLabel =
                        item.timing.phase === "closing_soon"
                            ? item.timing.badgeLabel
                            : item.timing.phase === "upcoming"
                              ? item.timing.badgeLabel
                              : "";

                    return (
                        <article key={item.key} className="ex-artifact-card">
                            <div className="ex-artifact-frame">
                                <button
                                    type="button"
                                    className="ex-artifact-media-btn"
                                    onClick={() => onSelectArtifact(item.event, item.url)}
                                    aria-label={`查看展品 ${item.title} 所属展览：${item.event.title}`}
                                >
                                    <img
                                        src={item.url}
                                        alt={item.caption}
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                        onError={() =>
                                            setFailedUrls((prev) => ({
                                                ...prev,
                                                [item.url]: true,
                                            }))
                                        }
                                    />
                                </button>

                                {urgentLabel ? (
                                    <span
                                        className={`ex-card-corner-badge ex-num ${
                                            item.timing.phase === "closing_soon" ? "is-urgent" : "is-upcoming"
                                        }`}
                                    >
                                        {urgentLabel}
                                    </span>
                                ) : null}

                                <button
                                    type="button"
                                    className={`ex-card-save-btn${wished ? " is-wished" : visited ? " is-visited" : ""}`}
                                    aria-label={visited ? "已看过" : wished ? "移出想看清单" : "加入想看清单"}
                                    aria-pressed={wished}
                                    onClick={() => onToggleWish(item.event.id)}
                                >
                                    {visited ? (
                                        <Check size={14} />
                                    ) : (
                                        <Bookmark size={14} className={wished ? "fill-current" : ""} />
                                    )}
                                </button>
                            </div>

                            <div className="ex-artifact-meta">
                                <button
                                    type="button"
                                    className="ex-artifact-title"
                                    onClick={() => onSelectArtifact(item.event, item.url)}
                                >
                                    {item.title}
                                </button>
                                {item.subtitle ? (
                                    <div className="ex-artifact-sub">{item.subtitle}</div>
                                ) : null}
                                <button
                                    type="button"
                                    className="ex-artifact-origin ex-num"
                                    onClick={() => onSelectArtifact(item.event, item.url)}
                                >
                                    <span>
                                        现展于 {item.event.museum}
                                        {showCity ? ` · ${item.event.city}` : ""}
                                    </span>
                                    {item.timing.isClosingSoon ? (
                                        <span className="ex-meta-alert"> · {item.timing.badgeLabel}</span>
                                    ) : null}
                                </button>
                            </div>
                        </article>
                    );
                })}
            </div>

            <div className="ex-pagination ex-num">
                <span>
                    已展示 {visibleItems.length} / {visiblePool.length} 件展品
                </span>
                {visibleItems.length < visiblePool.length ? (
                    <button
                        type="button"
                        className="ex-load-more-btn"
                        onClick={() => setLimit((n) => n + BATCH_SIZE)}
                    >
                        加载更多展品（剩余 {visiblePool.length - visibleItems.length} 件）
                    </button>
                ) : null}
            </div>
        </div>
    );
};

export default ArtifactWall;
