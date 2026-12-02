import { useEffect, useMemo, useRef, useState } from "react";
import {
    ArrowLeft,
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    Copy,
    ExternalLink,
    Images,
    Maximize2,
    Minimize2,
    X,
} from "lucide-react";
import { toast } from "sonner";
import {
    SECTION_META,
    getPrimaryMuseum,
    getRelicFullUrl,
    getRelicThumbUrl,
    parseCuratorParagraph,
} from "./model";
import type { RelicEntry } from "./types";

interface RelicDetailModalProps {
    entry: RelicEntry;
    hasPrevEntry: boolean;
    hasNextEntry: boolean;
    onClose: () => void;
    onPrevEntry: () => void;
    onNextEntry: () => void;
    onSelectMuseum: (museum: string) => void;
    onSelectTag: (tag: string) => void;
}

export default function RelicDetailModal({
    entry,
    hasPrevEntry,
    hasNextEntry,
    onClose,
    onPrevEntry,
    onNextEntry,
    onSelectMuseum,
    onSelectTag,
}: RelicDetailModalProps) {
    const [activeIndex, setActiveIndex] = useState(0);
    const [zoomed, setZoomed] = useState(false);
    const [loadedKey, setLoadedKey] = useState("");
    const thumbStripRef = useRef<HTMLDivElement>(null);

    // Reset plate selection when switching entries
    useEffect(() => {
        const firstReady = entry.images.findIndex((img) => img.r === 1);
        setActiveIndex(firstReady >= 0 ? firstReady : 0);
        setZoomed(false);
    }, [entry.id, entry.images]);

    // Lock body scroll while open
    useEffect(() => {
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, []);

    // Keyboard navigation: Escape closes, arrows navigate images, Shift+arrows navigate entries
    useEffect(() => {
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                if (zoomed) {
                    setZoomed(false);
                } else {
                    onClose();
                }
                return;
            }
            if (e.shiftKey && e.key === "ArrowLeft" && hasPrevEntry) {
                e.preventDefault();
                onPrevEntry();
                return;
            }
            if (e.shiftKey && e.key === "ArrowRight" && hasNextEntry) {
                e.preventDefault();
                onNextEntry();
                return;
            }
            if (e.key === "ArrowLeft" && entry.images.length > 1) {
                e.preventDefault();
                setZoomed(false);
                setActiveIndex((idx) => (idx - 1 + entry.images.length) % entry.images.length);
            } else if (e.key === "ArrowRight" && entry.images.length > 1) {
                e.preventDefault();
                setZoomed(false);
                setActiveIndex((idx) => (idx + 1) % entry.images.length);
            }
        };
        window.addEventListener("keydown", handleKey);
        return () => window.removeEventListener("keydown", handleKey);
    }, [entry.images.length, hasNextEntry, hasPrevEntry, onClose, onNextEntry, onPrevEntry, zoomed]);

    // Keep active thumbnail visible in strip
    useEffect(() => {
        const container = thumbStripRef.current;
        if (!container) return;
        const activeBtn = container.querySelector<HTMLButtonElement>(`[data-plate-index="${activeIndex}"]`);
        activeBtn?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }, [activeIndex, entry.id]);

    const activeImage = entry.images[activeIndex] || entry.images[0] || null;
    const isActiveReady = Boolean(activeImage && activeImage.r === 1);
    const activeFullUrl = isActiveReady && activeImage ? getRelicFullUrl(activeImage) : "";
    const activeKey = activeImage ? `${entry.id}:${activeImage.p}` : "";

    const primaryMuseum = getPrimaryMuseum(entry);
    const specimenRows = useMemo(() => {
        const rows: Array<{ label: string; value: string; museumFilter?: string }> = [];
        const era = entry.dynastyExact || entry.dynasty;
        if (era && era !== "未详/跨朝代") {
            rows.push({ label: "时代", value: era });
        }
        if (entry.category) {
            rows.push({ label: "门类", value: entry.category });
        }
        if (entry.collectionMuseum) {
            rows.push({
                label: "馆藏",
                value: entry.collectionMuseum,
                museumFilter: entry.collectionMuseum,
            });
        }
        if (entry.exhibitedAt && entry.exhibitedAt !== entry.collectionMuseum) {
            rows.push({
                label: "展馆",
                value: entry.exhibitedAt,
                museumFilter: entry.exhibitedAt,
            });
        } else if (!entry.collectionMuseum && primaryMuseum) {
            rows.push({
                label: entry.section === "exhibition" ? "展馆" : "关联馆藏",
                value: primaryMuseum,
                museumFilter: primaryMuseum,
            });
        }
        if (entry.exhibitionName && entry.exhibitionName !== entry.title) {
            rows.push({ label: "展览", value: entry.exhibitionName });
        }
        if (entry.provenance) {
            rows.push({ label: "出土", value: entry.provenance });
        }
        if (entry.dimensions) {
            rows.push({ label: "形制", value: entry.dimensions });
        }
        rows.push({
            label: "记录",
            value: entry.region ? `${entry.publishedAt} · ${entry.region}` : entry.publishedAt,
        });
        return rows;
    }, [entry, primaryMuseum]);

    const handleCopyLink = async () => {
        try {
            const url = new URL(window.location.href);
            url.searchParams.set("id", entry.id);
            await navigator.clipboard.writeText(url.toString());
            toast.success("已复制本条图录链接");
        } catch {
            toast.error("复制失败，请手动复制地址栏链接");
        }
    };

    const jumpToFigure = (index: number) => {
        if (index >= 0 && index < entry.images.length) {
            setZoomed(false);
            setActiveIndex(index);
        }
    };

    return (
        <div
            className="rl-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={entry.title}
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="rl-modal-sheet">
                {/* Left / Top Dark Vitrine Photo Stage */}
                <div className="rl-stage">
                    <div className="rl-stage-bar">
                        <div className="rl-stage-counter rl-num">
                            <span>图 {activeIndex + 1} / {entry.images.length}</span>
                            {activeImage && activeImage.w > 0 && activeImage.h > 0 && (
                                <span className="rl-stage-dim">
                                    {activeImage.w} × {activeImage.h}
                                </span>
                            )}
                        </div>
                        <div className="rl-stage-actions">
                            {isActiveReady && (
                                <button
                                    type="button"
                                    className="rl-stage-btn"
                                    onClick={() => setZoomed((z) => !z)}
                                    title={zoomed ? "适应窗口" : "放大细览细节"}
                                >
                                    {zoomed ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                                    <span>{zoomed ? "还原" : "放大细览"}</span>
                                </button>
                            )}
                            <button
                                type="button"
                                className="rl-stage-btn rl-stage-close-mobile"
                                onClick={onClose}
                                aria-label="关闭详情"
                            >
                                <X size={16} />
                            </button>
                        </div>
                    </div>

                    <div className={`rl-stage-viewport${zoomed ? " is-zoomed" : ""}`}>
                        {isActiveReady && activeFullUrl ? (
                            <img
                                key={activeKey}
                                src={activeFullUrl}
                                alt={`${entry.title} — 图 ${activeIndex + 1}`}
                                className={`rl-stage-image${loadedKey === activeKey ? " is-loaded" : ""}`}
                                onLoad={() => setLoadedKey(activeKey)}
                                onClick={() => setZoomed((z) => !z)}
                                draggable={false}
                            />
                        ) : (
                            <div className="rl-stage-pending">
                                <Images size={32} strokeWidth={1.3} />
                                <p className="rl-stage-pending-title">
                                    图 {activeIndex + 1}（共 {entry.imageCount} 幅）尚待离线缓存
                                </p>
                                <p className="rl-stage-pending-desc">
                                    本条完整考据与展签已入库；可在项目目录运行
                                    <code>yarn relics:media --all</code>
                                    一键补齐历史图集并同步至 R2，或直接前往原微博查看。
                                </p>
                                <a
                                    href={entry.weiboUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="rl-btn-outline-light"
                                >
                                    <ExternalLink size={14} />
                                    前往原微博查看高清图集
                                </a>
                            </div>
                        )}

                        {entry.images.length > 1 && !zoomed && (
                            <>
                                <button
                                    type="button"
                                    className="rl-stage-nav rl-stage-nav-prev"
                                    onClick={() =>
                                        setActiveIndex((idx) => (idx - 1 + entry.images.length) % entry.images.length)
                                    }
                                    aria-label="上一张图"
                                >
                                    <ChevronLeft size={20} />
                                </button>
                                <button
                                    type="button"
                                    className="rl-stage-nav rl-stage-nav-next"
                                    onClick={() => setActiveIndex((idx) => (idx + 1) % entry.images.length)}
                                    aria-label="下一张图"
                                >
                                    <ChevronRight size={20} />
                                </button>
                            </>
                        )}
                    </div>

                    {entry.images.length > 1 && (
                        <div className="rl-filmstrip" ref={thumbStripRef}>
                            {entry.images.map((img, idx) => {
                                const ready = img.r === 1;
                                const active = idx === activeIndex;
                                return (
                                    <button
                                        key={img.p}
                                        type="button"
                                        data-plate-index={idx}
                                        className={`rl-film-thumb${active ? " is-active" : ""}${!ready ? " is-pending" : ""}`}
                                        onClick={() => {
                                            setZoomed(false);
                                            setActiveIndex(idx);
                                        }}
                                        aria-label={`切换到图 ${idx + 1}`}
                                    >
                                        {ready ? (
                                            <img
                                                src={getRelicThumbUrl(img)}
                                                alt={`缩略图 ${idx + 1}`}
                                                loading="lazy"
                                                decoding="async"
                                            />
                                        ) : (
                                            <span className="rl-film-num rl-num">{idx + 1}</span>
                                        )}
                                        <span className="rl-film-badge rl-num">{idx + 1}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Right Curatorial Wall Label & Notes */}
                <aside className="rl-folio">
                    <div className="rl-folio-top">
                        <div className="rl-folio-eyebrow">
                            <span className="rl-badge-section">
                                {SECTION_META[entry.section].label}
                            </span>
                            {entry.seriesBadge && (
                                <span className="rl-badge-series rl-num">{entry.seriesBadge}</span>
                            )}
                            {entry.isForbiddenAbroad && (
                                <span className="rl-stamp-forbidden">禁止出境</span>
                            )}
                        </div>
                        <button
                            type="button"
                            className="rl-folio-close"
                            onClick={onClose}
                            aria-label="关闭图录详情"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="rl-folio-body">
                        <h2 className="rl-folio-title">{entry.title}</h2>

                        {/* Museum Wall-Label Table */}
                        <dl className="rl-specimen-grid">
                            {specimenRows.map((row) => (
                                <div key={row.label} className="rl-specimen-row">
                                    <dt>{row.label}</dt>
                                    <dd>
                                        {row.museumFilter ? (
                                            <button
                                                type="button"
                                                className="rl-inline-link"
                                                onClick={() => {
                                                    onSelectMuseum(row.museumFilter!);
                                                    onClose();
                                                }}
                                            >
                                                {row.value}
                                            </button>
                                        ) : (
                                            row.value
                                        )}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        {/* Curator Essay with Clickable 图N Jumps */}
                        <div className="rl-essay">
                            {entry.paragraphs
                                .filter((para, pIdx) => !(pIdx === 0 && para.trim() === entry.title.trim()))
                                .map((para, pIdx) => {
                                const segments = parseCuratorParagraph(para, entry.images.length);
                                return (
                                    <p key={pIdx}>
                                        {segments.map((seg, sIdx) => {
                                            if (seg.kind === "figure" && seg.figureIndex !== undefined) {
                                                const isCurrent = seg.figureIndex === activeIndex;
                                                return (
                                                    <button
                                                        key={sIdx}
                                                        type="button"
                                                        className={`rl-fig-jump rl-num${isCurrent ? " is-current" : ""}`}
                                                        onClick={() => jumpToFigure(seg.figureIndex!)}
                                                        title={`跳转至图 ${seg.figureIndex + 1}`}
                                                    >
                                                        {seg.text}
                                                    </button>
                                                );
                                            }
                                            if (seg.kind === "hashtag") {
                                                return (
                                                    <button
                                                        key={sIdx}
                                                        type="button"
                                                        className="rl-inline-tag"
                                                        onClick={() => {
                                                            onSelectTag(seg.text);
                                                            onClose();
                                                        }}
                                                    >
                                                        #{seg.text}#
                                                    </button>
                                                );
                                            }
                                            return <span key={sIdx}>{seg.text}</span>;
                                        })}
                                    </p>
                                );
                            })}
                        </div>

                        {entry.tags.length > 0 && (
                            <div className="rl-folio-tags">
                                {entry.tags.map((tag) => (
                                    <button
                                        key={tag}
                                        type="button"
                                        className="rl-tag-chip"
                                        onClick={() => {
                                            onSelectTag(tag);
                                            onClose();
                                        }}
                                    >
                                        #{tag}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <footer className="rl-folio-footer">
                        <div className="rl-folio-source">
                            <a
                                href={entry.weiboUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rl-footer-action"
                            >
                                <ExternalLink size={14} />
                                原微博溯源
                            </a>
                            <button
                                type="button"
                                className="rl-footer-action"
                                onClick={handleCopyLink}
                            >
                                <Copy size={14} />
                                复制链接
                            </button>
                        </div>

                        <div className="rl-folio-pager">
                            <button
                                type="button"
                                className="rl-pager-btn"
                                disabled={!hasPrevEntry}
                                onClick={onPrevEntry}
                                title="上一篇（Shift + ←）"
                            >
                                <ArrowLeft size={14} />
                                上一篇
                            </button>
                            <button
                                type="button"
                                className="rl-pager-btn"
                                disabled={!hasNextEntry}
                                onClick={onNextEntry}
                                title="下一篇（Shift + →）"
                            >
                                下一篇
                                <ArrowRight size={14} />
                            </button>
                        </div>
                    </footer>
                </aside>
            </div>
        </div>
    );
}
