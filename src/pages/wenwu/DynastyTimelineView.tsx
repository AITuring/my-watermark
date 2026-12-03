import React, { useMemo } from "react";

import { ArtifactCard } from "./ArtifactCard";
import {
    DYNASTY_CHAPTERS,
    getChronologicalRank,
    getDynastyChapterForEra,
} from "./model";
import type { Artifact } from "./types";

interface DynastyTimelineViewProps {
    artifacts: Artifact[];
    searchTerm: string;
    seenIds: Set<number>;
    wishlistIds: Set<number>;
    onOpenArtifact: (artifact: Artifact) => void;
    onToggleSeen: (id: number) => void;
    onToggleWishlist: (id: number) => void;
}

export const DynastyTimelineView: React.FC<DynastyTimelineViewProps> = ({
    artifacts,
    searchTerm,
    seenIds,
    wishlistIds,
    onOpenArtifact,
    onToggleSeen,
    onToggleWishlist,
}) => {
    const chapters = useMemo(() => {
        const grouped = new Map<string, Artifact[]>();
        for (const ch of DYNASTY_CHAPTERS) {
            grouped.set(ch.id, []);
        }
        for (const item of artifacts) {
            const ch = getDynastyChapterForEra(item.era);
            grouped.get(ch.id)?.push(item);
        }
        return DYNASTY_CHAPTERS.map((ch) => {
            const list = (grouped.get(ch.id) || []).sort((a, b) => {
                const diff = getChronologicalRank(a.era) - getChronologicalRank(b.era);
                return diff !== 0 ? diff : a.id - b.id;
            });
            return {
                chapter: ch,
                items: list,
                seenCount: list.filter((x) => seenIds.has(x.id)).length,
            };
        }).filter((entry) => entry.items.length > 0);
    }, [artifacts, seenIds]);

    const scrollToChapter = (chapterId: string) => {
        const el = document.getElementById(`ww-chapter-${chapterId}`);
        if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    };

    return (
        <div>
            {/* Horizontal Civilization Dynasty Jump Strip */}
            <nav className="ww-timeline-nav" aria-label="朝代分期快速跳转">
                {chapters.map(({ chapter, items, seenCount }) => (
                    <button
                        key={chapter.id}
                        type="button"
                        className="ww-timeline-jump"
                        onClick={() => scrollToChapter(chapter.id)}
                    >
                        <div className="ww-timeline-jump-top">
                            <span>{String(chapter.order).padStart(2, "0")}</span>
                            <span>
                                {seenCount > 0 ? `已见 ${seenCount} / ` : ""}
                                {items.length} 件
                            </span>
                        </div>
                        <strong>{chapter.title}</strong>
                        <small>{chapter.span}</small>
                    </button>
                ))}
            </nav>

            {/* Chronological Chapters */}
            {chapters.map(({ chapter, items, seenCount }) => (
                <section
                    key={chapter.id}
                    id={`ww-chapter-${chapter.id}`}
                    className="ww-chapter"
                >
                    <header className="ww-chapter-head">
                        <div>
                            <div className="ww-chapter-num">
                                CHAPTER {String(chapter.order).padStart(2, "0")} · {chapter.span}
                            </div>
                            <h2 className="ww-chapter-title">{chapter.title}</h2>
                            <p className="ww-chapter-sub">{chapter.summary}</p>
                        </div>
                        <div className="ww-chapter-stat">
                            共 {items.length} 件禁出文物 · 已亲眼见过 {seenCount} 件
                        </div>
                    </header>

                    <div className="ww-grid">
                        {items.map((artifact) => (
                            <ArtifactCard
                                key={artifact.id}
                                artifact={artifact}
                                searchTerm={searchTerm}
                                isSeen={seenIds.has(artifact.id)}
                                isWishlisted={wishlistIds.has(artifact.id)}
                                onOpen={onOpenArtifact}
                                onToggleSeen={onToggleSeen}
                                onToggleWishlist={onToggleWishlist}
                            />
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );
};
