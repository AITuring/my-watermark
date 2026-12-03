import React from "react";
import { ArrowUpRight, Bookmark, Check, Landmark } from "lucide-react";

import { ArtifactImage } from "./ArtifactImage";
import { HighlightText } from "./components";
import { BATCH_META_MAP, formatCatalogNumber, parseArtifactMuseums } from "./model";
import type { Artifact } from "./types";

interface ArtifactCardProps {
    artifact: Artifact;
    searchTerm: string;
    isSeen: boolean;
    isWishlisted: boolean;
    onOpen: (artifact: Artifact) => void;
    onToggleSeen: (id: number) => void;
    onToggleWishlist: (id: number) => void;
}

export const ArtifactCard: React.FC<ArtifactCardProps> = ({
    artifact,
    searchTerm,
    isSeen,
    isWishlisted,
    onOpen,
    onToggleSeen,
    onToggleWishlist,
}) => {
    const batchMeta = BATCH_META_MAP[artifact.batch];
    const primaryMuseum =
        parseArtifactMuseums(artifact.collectionLocation)[0] ||
        artifact.collectionLocation;
    const hasSearch = searchTerm.trim().length > 0;

    return (
        <article
            className="ww-card"
            onClick={() => onOpen(artifact)}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onOpen(artifact);
                }
            }}
            tabIndex={0}
            role="button"
            aria-label={`查看 ${artifact.name} 详情`}
        >
            <div className="ww-card-vitrine">
                <span className="ww-card-serial">{formatCatalogNumber(artifact.id)}</span>

                <div className="ww-card-quick">
                    <button
                        type="button"
                        className="ww-stamp-btn"
                        data-kind="wish"
                        data-active={isWishlisted ? "true" : "false"}
                        aria-label={isWishlisted ? "移出想去清单" : "加入想去清单"}
                        title={isWishlisted ? "移出想去清单" : "加入想去清单"}
                        onClick={(event) => {
                            event.stopPropagation();
                            onToggleWishlist(artifact.id);
                        }}
                    >
                        <Bookmark size={12} fill={isWishlisted ? "currentColor" : "none"} />
                    </button>
                    <button
                        type="button"
                        className="ww-stamp-btn"
                        data-kind="seen"
                        data-active={isSeen ? "true" : "false"}
                        aria-label={isSeen ? "取消已见标记" : "标记亲眼见过"}
                        title={isSeen ? "取消已见标记" : "标记亲眼见过"}
                        onClick={(event) => {
                            event.stopPropagation();
                            onToggleSeen(artifact.id);
                        }}
                    >
                        <Check size={12} strokeWidth={2.5} />
                        {isSeen ? "已见" : "见过"}
                    </button>
                </div>

                <ArtifactImage
                    artifact={artifact}
                    alt={artifact.name}
                    className="ww-card-img-box"
                    imageClassName="ww-card-img"
                />
            </div>

            <div className="ww-card-plaque">
                <div className="ww-card-meta">
                    <span>{artifact.era}</span>
                    <span className="ww-card-meta-sep">·</span>
                    <span>{artifact.type}</span>
                    <span className="ww-card-meta-sep">·</span>
                    <span className="ww-card-batch-dot">
                        {batchMeta ? `${batchMeta.shortLabel}` : artifact.batch}
                    </span>
                </div>

                <h3 className="ww-card-title">
                    <HighlightText text={artifact.name} highlight={searchTerm} />
                </h3>

                {hasSearch && (
                    <p className="ww-card-excerpt">
                        <HighlightText
                            text={artifact.desc}
                            highlight={searchTerm}
                            contextLength={34}
                        />
                    </p>
                )}

                <div className="ww-card-museum">
                    <span className="ww-card-museum-name" title={artifact.collectionLocation}>
                        <Landmark size={13} />
                        <span>{primaryMuseum}</span>
                    </span>
                    <ArrowUpRight size={14} style={{ flexShrink: 0, opacity: 0.5 }} />
                </div>
            </div>
        </article>
    );
};
