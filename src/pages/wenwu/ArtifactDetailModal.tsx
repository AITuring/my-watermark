import React, { useEffect, useMemo, useRef, useState } from "react";
import {
    Bookmark,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Compass,
    Landmark,
    Link2,
    MapPin,
    Maximize2,
    RotateCcw,
    Tag,
    X,
    ZoomIn,
    ZoomOut,
} from "lucide-react";
import { toast } from "sonner";

import { ArtifactImage, getArtifactFullImageUrl } from "./ArtifactImage";
import { HighlightText } from "./components";
import {
    BATCH_META_MAP,
    extractArtifactSpecs,
    formatCatalogNumber,
    getMuseumProvince,
    parseArtifactMuseums,
    splitCuratorialParagraphs,
} from "./model";
import type { Artifact } from "./types";

interface ArtifactDetailModalProps {
    artifact: Artifact | null;
    allArtifacts: Artifact[];
    filteredArtifacts: Artifact[];
    searchTerm: string;
    isSeen: boolean;
    isWishlisted: boolean;
    seenIds: Set<number>;
    onClose: () => void;
    onSelectArtifact: (artifact: Artifact) => void;
    onToggleSeen: (id: number) => void;
    onToggleWishlist: (id: number) => void;
    onFilterMuseum: (museum: string) => void;
    onLocateMuseum: (museum: string) => void;
}

export const ArtifactDetailModal: React.FC<ArtifactDetailModalProps> = ({
    artifact,
    allArtifacts,
    filteredArtifacts,
    searchTerm,
    isSeen,
    isWishlisted,
    seenIds,
    onClose,
    onSelectArtifact,
    onToggleSeen,
    onToggleWishlist,
    onFilterMuseum,
    onLocateMuseum,
}) => {
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
    const scrollRef = useRef<HTMLDivElement | null>(null);

    const navList = filteredArtifacts.length > 0 ? filteredArtifacts : allArtifacts;
    const currentIndex = useMemo(
        () => (artifact ? navList.findIndex((item) => item.id === artifact.id) : -1),
        [artifact, navList]
    );
    const prevArtifact = currentIndex > 0 ? navList[currentIndex - 1] : null;
    const nextArtifact =
        currentIndex >= 0 && currentIndex < navList.length - 1
            ? navList[currentIndex + 1]
            : null;

    const museums = useMemo(
        () => (artifact ? parseArtifactMuseums(artifact.collectionLocation) : []),
        [artifact]
    );
    const primaryMuseum = museums[0] || artifact?.collectionLocation || "";
    const primaryProvince = primaryMuseum ? getMuseumProvince(primaryMuseum) : "";

    const sameMuseumArtifacts = useMemo(() => {
        if (!artifact || museums.length === 0) return [];
        return allArtifacts
            .filter(
                (item) =>
                    item.id !== artifact.id &&
                    parseArtifactMuseums(item.collectionLocation).some((m) =>
                        museums.includes(m)
                    )
            )
            .slice(0, 6);
    }, [allArtifacts, artifact, museums]);

    const specs = useMemo(
        () => (artifact ? extractArtifactSpecs(artifact.desc) : []),
        [artifact]
    );

    const paragraphs = useMemo(() => {
        if (!artifact) return [];
        const source =
            artifact.detail && artifact.detail.trim()
                ? artifact.detail
                : artifact.desc;
        return splitCuratorialParagraphs(source);
    }, [artifact]);

    const fullImageUrl = useMemo(
        () => (artifact ? getArtifactFullImageUrl(artifact) : undefined),
        [artifact]
    );

    // Reset scroll & zoom whenever artifact switches
    useEffect(() => {
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        setLightboxOpen(false);
        if (scrollRef.current) {
            scrollRef.current.scrollTop = 0;
        }
    }, [artifact?.id]);

    // Body scroll lock + keyboard navigation
    useEffect(() => {
        if (!artifact) return;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                if (lightboxOpen) {
                    setLightboxOpen(false);
                } else {
                    onClose();
                }
                return;
            }
            if (lightboxOpen) {
                if (event.key === "+" || event.key === "=") {
                    setZoom((z) => Math.min(3.5, Number((z + 0.5).toFixed(2))));
                } else if (event.key === "-") {
                    setZoom((z) => {
                        const next = Math.max(1, Number((z - 0.5).toFixed(2)));
                        if (next === 1) setOffset({ x: 0, y: 0 });
                        return next;
                    });
                } else if (event.key === "0") {
                    setZoom(1);
                    setOffset({ x: 0, y: 0 });
                }
                return;
            }
            if (event.key === "ArrowLeft" && prevArtifact) {
                onSelectArtifact(prevArtifact);
            } else if (event.key === "ArrowRight" && nextArtifact) {
                onSelectArtifact(nextArtifact);
            }
        };

        window.addEventListener("keydown", onKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [artifact, lightboxOpen, nextArtifact, onClose, onSelectArtifact, prevArtifact]);

    if (!artifact) return null;

    const batchMeta = BATCH_META_MAP[artifact.batch];

    const handleCopyLink = async () => {
        try {
            const url = new URL(window.location.href);
            url.searchParams.set("id", String(artifact.id));
            await navigator.clipboard.writeText(url.toString());
            toast.success(`已复制「${artifact.name}」直达链接`);
        } catch {
            toast.error("复制链接失败");
        }
    };

    const handleStepZoom = (delta: number) => {
        setZoom((z) => {
            const next = Math.min(3.5, Math.max(1, Number((z + delta).toFixed(2))));
            if (next === 1) setOffset({ x: 0, y: 0 });
            return next;
        });
    };

    return (
        <>
            <div
                className="ww-modal-backdrop"
                role="dialog"
                aria-modal="true"
                aria-hidden={lightboxOpen ? "true" : undefined}
                aria-label={artifact.name}
                onClick={(event) => {
                    if (event.target === event.currentTarget) onClose();
                }}
            >
                <div className="ww-modal">
                    {/* Left Vitrine Stage */}
                    <div className="ww-modal-stage">
                        <button
                            type="button"
                            className="ww-stage-nav ww-stage-nav--prev"
                            disabled={!prevArtifact}
                            onClick={() => prevArtifact && onSelectArtifact(prevArtifact)}
                            aria-label="上一件文物"
                            title={prevArtifact ? `上一件：${prevArtifact.name}` : "已是第一件"}
                        >
                            <ChevronLeft size={20} />
                        </button>

                        <div
                            className="ww-modal-img-wrap"
                            onClick={() => setLightboxOpen(true)}
                            title="点击放大细赏高清大图"
                        >
                            <ArtifactImage
                                key={artifact.id}
                                artifact={artifact}
                                alt={artifact.name}
                                eager
                                className="h-full w-full"
                                imageClassName="ww-modal-img"
                            />
                        </div>

                        <button
                            type="button"
                            className="ww-stage-nav ww-stage-nav--next"
                            disabled={!nextArtifact}
                            onClick={() => nextArtifact && onSelectArtifact(nextArtifact)}
                            aria-label="下一件文物"
                            title={nextArtifact ? `下一件：${nextArtifact.name}` : "已是最后一件"}
                        >
                            <ChevronRight size={20} />
                        </button>

                        <div className="ww-stage-toolbar">
                            <button
                                type="button"
                                className="ww-stage-tool"
                                onClick={() => setLightboxOpen(true)}
                            >
                                <Maximize2 size={14} />
                                <span>放大细赏</span>
                            </button>
                            {primaryMuseum && (
                                <button
                                    type="button"
                                    className="ww-stage-tool"
                                    onClick={() => {
                                        onClose();
                                        onLocateMuseum(primaryMuseum);
                                    }}
                                >
                                    <Compass size={14} />
                                    <span>馆藏地图</span>
                                </button>
                            )}
                            <button
                                type="button"
                                className="ww-stage-tool"
                                onClick={handleCopyLink}
                            >
                                <Link2 size={14} />
                                <span>复制链接</span>
                            </button>
                        </div>
                    </div>

                    {/* Right Curatorial Plaque & Essay */}
                    <div className="ww-modal-body">
                        <div className="ww-modal-head">
                            <button
                                type="button"
                                className="ww-modal-close"
                                onClick={onClose}
                                aria-label="关闭详情"
                            >
                                <X size={16} />
                            </button>

                            <div className="ww-modal-kicker">
                                <span className="ww-num">{formatCatalogNumber(artifact.id)}</span>
                                <span className="ww-modal-batch-tag">
                                    {batchMeta
                                        ? `${batchMeta.shortLabel} · ${batchMeta.year}`
                                        : artifact.batch}
                                </span>
                                {currentIndex >= 0 && (
                                    <span className="ww-num">
                                        {currentIndex + 1} / {navList.length}
                                    </span>
                                )}
                            </div>

                            <h2 className="ww-modal-title">{artifact.name}</h2>

                            <div className="ww-modal-actions">
                                <button
                                    type="button"
                                    className="ww-btn-secondary"
                                    data-active={isSeen ? "true" : "false"}
                                    onClick={() => onToggleSeen(artifact.id)}
                                >
                                    <Check size={14} strokeWidth={2.5} />
                                    <span>{isSeen ? "已亲眼见过" : "标记亲眼见过"}</span>
                                </button>
                                <button
                                    type="button"
                                    className="ww-btn-secondary"
                                    data-wish={isWishlisted ? "true" : "false"}
                                    onClick={() => onToggleWishlist(artifact.id)}
                                >
                                    <Bookmark
                                        size={14}
                                        fill={isWishlisted ? "currentColor" : "none"}
                                    />
                                    <span>{isWishlisted ? "已在想去清单" : "加入想去"}</span>
                                </button>
                            </div>
                        </div>

                        <div className="ww-modal-scroll" ref={scrollRef}>
                            {/* Museum Plaque Grid */}
                            <div className="ww-plaque-grid">
                                <div className="ww-plaque-cell">
                                    <div className="ww-plaque-label">
                                        <Calendar size={12} />
                                        <span>年代</span>
                                    </div>
                                    <div className="ww-plaque-val">{artifact.era}</div>
                                </div>

                                <div className="ww-plaque-cell">
                                    <div className="ww-plaque-label">
                                        <Tag size={12} />
                                        <span>器类</span>
                                    </div>
                                    <div className="ww-plaque-val">{artifact.type}</div>
                                </div>

                                <div className="ww-plaque-cell ww-plaque-cell--full">
                                    <div className="ww-plaque-label">
                                        <Landmark size={12} />
                                        <span>现藏机构{primaryProvince ? ` · ${primaryProvince}` : ""}</span>
                                    </div>
                                    <div className="ww-plaque-val">
                                        {museums.length > 0 ? (
                                            <div className="flex flex-wrap gap-x-3 gap-y-1">
                                                {museums.map((museum) => (
                                                    <button
                                                        key={museum}
                                                        type="button"
                                                        className="ww-plaque-link"
                                                        onClick={() => {
                                                            onClose();
                                                            onFilterMuseum(museum);
                                                        }}
                                                        title={`筛选 ${museum} 全部禁出文物`}
                                                    >
                                                        <span>{museum}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        ) : (
                                            artifact.collectionLocation
                                        )}
                                    </div>
                                </div>

                                {(artifact.excavationLocation || artifact.excavationTime) && (
                                    <div className="ww-plaque-cell ww-plaque-cell--full">
                                        <div className="ww-plaque-label">
                                            <MapPin size={12} />
                                            <span>出土与递藏</span>
                                        </div>
                                        <div className="ww-plaque-val">
                                            {[artifact.excavationTime, artifact.excavationLocation]
                                                .filter(Boolean)
                                                .join(" · ")}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Extracted Quantitative Specs */}
                            {specs.length > 0 && (
                                <div className="ww-spotlight-specs" style={{ marginTop: 0, marginBottom: 18 }}>
                                    {specs.map((spec) => (
                                        <span key={spec.label} className="ww-spec-pill ww-num">
                                            <span>{spec.label}</span>
                                            {spec.value}
                                        </span>
                                    ))}
                                </div>
                            )}

                            {/* Full Curatorial Essay */}
                            <div className="ww-essay">
                                <h3 className="ww-section-kicker">文物考据与赏析</h3>
                                {paragraphs.map((paragraph, idx) => (
                                    <p key={idx}>
                                        {searchTerm.trim() ? (
                                            <HighlightText text={paragraph} highlight={searchTerm} />
                                        ) : (
                                            paragraph
                                        )}
                                    </p>
                                ))}
                            </div>

                            {/* Same Museum Companion Relics */}
                            {sameMuseumArtifacts.length > 0 && (
                                <div className="ww-related">
                                    <h3 className="ww-section-kicker">
                                        同馆顺路可看 · {primaryMuseum}
                                    </h3>
                                    <div className="ww-related-grid">
                                        {sameMuseumArtifacts.map((rel) => (
                                            <button
                                                key={rel.id}
                                                type="button"
                                                className="ww-mini-artifact"
                                                onClick={() => onSelectArtifact(rel)}
                                            >
                                                <ArtifactImage
                                                    artifact={rel}
                                                    alt={rel.name}
                                                    className="ww-mini-thumb"
                                                    imageClassName="h-full w-full object-contain p-0.5"
                                                />
                                                <div className="ww-mini-artifact-info">
                                                    <div className="ww-mini-artifact-name">
                                                        {rel.name}
                                                    </div>
                                                    <div className="ww-mini-artifact-era">
                                                        {rel.era} · {rel.type}
                                                        {seenIds.has(rel.id) ? " · 已见" : ""}
                                                    </div>
                                                </div>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Fullscreen HD Zoom & Pan Lightbox */}
            {lightboxOpen && fullImageUrl && (
                <div
                    className="ww-lightbox"
                    role="dialog"
                    aria-modal="true"
                    aria-label={`${artifact.name} 高清放大赏析`}
                >
                    <div className="ww-lightbox-bar">
                        <div className="ww-lightbox-title">
                            {formatCatalogNumber(artifact.id)} · {artifact.name}
                        </div>
                        <div className="ww-lightbox-controls">
                            <button
                                type="button"
                                className="ww-lightbox-btn"
                                onClick={() => handleStepZoom(-0.5)}
                                aria-label="缩小"
                            >
                                <ZoomOut size={15} />
                            </button>
                            <span className="ww-num text-xs px-1.5">
                                {Math.round(zoom * 100)}%
                            </span>
                            <button
                                type="button"
                                className="ww-lightbox-btn"
                                onClick={() => handleStepZoom(0.5)}
                                aria-label="放大"
                            >
                                <ZoomIn size={15} />
                            </button>
                            <button
                                type="button"
                                className="ww-lightbox-btn"
                                onClick={() => {
                                    setZoom(1);
                                    setOffset({ x: 0, y: 0 });
                                }}
                                aria-label="重置缩放"
                            >
                                <RotateCcw size={14} />
                                <span>还原</span>
                            </button>
                            <button
                                type="button"
                                className="ww-lightbox-btn"
                                onClick={() => setLightboxOpen(false)}
                                aria-label="退出高清大图"
                            >
                                <X size={16} />
                                <span>退出放大</span>
                            </button>
                        </div>
                    </div>

                    <div
                        className="ww-lightbox-canvas"
                        data-dragging={isDragging ? "true" : "false"}
                        style={{ cursor: zoom > 1 ? (isDragging ? "grabbing" : "grab") : "zoom-in" }}
                        onWheel={(event) => {
                            event.preventDefault();
                            handleStepZoom(event.deltaY < 0 ? 0.3 : -0.3);
                        }}
                        onDoubleClick={() => {
                            if (zoom > 1) {
                                setZoom(1);
                                setOffset({ x: 0, y: 0 });
                            } else {
                                setZoom(2.2);
                            }
                        }}
                        onPointerDown={(event) => {
                            if (zoom <= 1) return;
                            (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
                            setIsDragging(true);
                            dragStartRef.current = {
                                x: event.clientX,
                                y: event.clientY,
                                ox: offset.x,
                                oy: offset.y,
                            };
                        }}
                        onPointerMove={(event) => {
                            if (!isDragging) return;
                            setOffset({
                                x: dragStartRef.current.ox + (event.clientX - dragStartRef.current.x),
                                y: dragStartRef.current.oy + (event.clientY - dragStartRef.current.y),
                            });
                        }}
                        onPointerUp={() => setIsDragging(false)}
                        onPointerCancel={() => setIsDragging(false)}
                    >
                        <img
                            src={fullImageUrl}
                            alt={artifact.name}
                            draggable={false}
                            referrerPolicy="no-referrer"
                            style={{
                                transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
                            }}
                        />
                    </div>
                </div>
            )}
        </>
    );
};
