import React, { useMemo } from "react";
import { ArrowUpRight, Check, ChevronDown, ChevronRight, MapPin } from "lucide-react";

import { ArtifactImage } from "./ArtifactImage";
import { buildMuseumSummaries, buildProvinceSummaries } from "./model";
import type { Artifact } from "./types";
import { useWenwuMap } from "./useWenwuMap";

interface MuseumAtlasViewProps {
    allArtifacts: Artifact[];
    filteredArtifacts: Artifact[];
    selectedProvince: string;
    selectedMuseum: string | null;
    seenIds: Set<number>;
    onSelectProvince: (province: string) => void;
    onSelectMuseum: (museum: string | null) => void;
    onOpenArtifact: (artifact: Artifact) => void;
    onFilterMuseumInGallery: (museum: string) => void;
}

export const MuseumAtlasView: React.FC<MuseumAtlasViewProps> = ({
    allArtifacts,
    filteredArtifacts,
    selectedProvince,
    selectedMuseum,
    seenIds,
    onSelectProvince,
    onSelectMuseum,
    onOpenArtifact,
    onFilterMuseumInGallery,
}) => {
    const provinces = useMemo(
        () => buildProvinceSummaries(allArtifacts, seenIds),
        [allArtifacts, seenIds]
    );

    const museumSummaries = useMemo(
        () =>
            buildMuseumSummaries(allArtifacts, filteredArtifacts, seenIds).filter(
                (m) => m.filteredCount > 0
            ),
        [allArtifacts, filteredArtifacts, seenIds]
    );

    const { mapContainerRef, isLoadingMap, mapError, focusMuseumByName } = useWenwuMap({
        enabled: true,
        artifacts: allArtifacts,
        filteredArtifacts,
        selectedMuseum,
        seenIds,
        onSelectMuseum: (museum) => onSelectMuseum(museum),
        onOpenArtifact,
        onFilterMuseumInGallery,
    });

    const handleMuseumToggle = (museumName: string) => {
        if (selectedMuseum === museumName) {
            onSelectMuseum(null);
        } else {
            onSelectMuseum(museumName);
            focusMuseumByName(museumName);
        }
    };

    return (
        <div>
            {/* National Province Distribution Chips */}
            <div className="ww-atlas-provinces" role="region" aria-label="按省市筛选馆藏">
                <button
                    type="button"
                    className="ww-prov-chip"
                    aria-pressed={selectedProvince === "all"}
                    onClick={() => {
                        onSelectProvince("all");
                        onSelectMuseum(null);
                    }}
                >
                    全国 <span>{allArtifacts.length}</span>
                </button>
                {provinces.map((p) => (
                    <button
                        key={p.province}
                        type="button"
                        className="ww-prov-chip"
                        aria-pressed={selectedProvince === p.province}
                        onClick={() => {
                            onSelectProvince(
                                selectedProvince === p.province ? "all" : p.province
                            );
                            onSelectMuseum(null);
                        }}
                    >
                        {p.province}
                        <span>
                            {p.seenCount > 0 ? `${p.seenCount}/` : ""}
                            {p.total}
                        </span>
                    </button>
                ))}
            </div>

            <div className="ww-atlas-layout">
                {/* Left: Museum Pilgrimage Directory */}
                <aside className="ww-atlas-list" aria-label="馆藏机构巡礼名录">
                    <div className="ww-atlas-list-head">
                        <span>
                            {selectedProvince === "all"
                                ? "全国馆藏机构"
                                : `${selectedProvince}馆藏机构`}
                        </span>
                        <span className="ww-num">
                            {museumSummaries.length} 座 · {filteredArtifacts.length} 件
                        </span>
                    </div>

                    <div className="ww-atlas-scroll">
                        {museumSummaries.map((museum) => {
                            const isActive = selectedMuseum === museum.name;
                            return (
                                <div
                                    key={museum.name}
                                    className="ww-museum-row"
                                    data-active={isActive ? "true" : "false"}
                                >
                                    <button
                                        type="button"
                                        className="ww-museum-trigger"
                                        onClick={() => handleMuseumToggle(museum.name)}
                                        aria-expanded={isActive}
                                    >
                                        <div style={{ minWidth: 0 }}>
                                            <div className="ww-museum-name">{museum.name}</div>
                                            <div className="ww-museum-sub">
                                                <span>{museum.province}</span>
                                                <span>·</span>
                                                <span className="ww-num">
                                                    已见 {museum.seenCount} / {museum.total}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="ww-museum-count">
                                                {museum.filteredCount}
                                            </span>
                                            {isActive ? (
                                                <ChevronDown size={15} />
                                            ) : (
                                                <ChevronRight size={15} />
                                            )}
                                        </div>
                                    </button>

                                    {isActive && (
                                        <div className="ww-museum-drawer">
                                            <div className="ww-museum-thumbs">
                                                {museum.artifacts.map((artifact) => (
                                                    <button
                                                        key={artifact.id}
                                                        type="button"
                                                        className="ww-mini-artifact"
                                                        onClick={() => onOpenArtifact(artifact)}
                                                    >
                                                        <ArtifactImage
                                                            artifact={artifact}
                                                            alt={artifact.name}
                                                            className="ww-mini-thumb"
                                                            imageClassName="h-full w-full object-contain p-0.5"
                                                        />
                                                        <div className="ww-mini-artifact-info">
                                                            <div className="ww-mini-artifact-name">
                                                                {artifact.name}
                                                            </div>
                                                            <div className="ww-mini-artifact-era flex items-center gap-1">
                                                                <span>{artifact.era}</span>
                                                                {seenIds.has(artifact.id) && (
                                                                    <Check
                                                                        size={11}
                                                                        style={{ color: "var(--ww-cinnabar)" }}
                                                                    />
                                                                )}
                                                            </div>
                                                        </div>
                                                    </button>
                                                ))}
                                            </div>
                                            <button
                                                type="button"
                                                className="ww-btn-secondary w-full justify-center"
                                                onClick={() => onFilterMuseumInGallery(museum.name)}
                                            >
                                                <span>在图录展厅查看该馆全部展品</span>
                                                <ArrowUpRight size={14} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </aside>

                {/* Right: Sticky AMap Cartography */}
                <div className="ww-atlas-map-card relative">
                    {isLoadingMap && (
                        <div
                            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2"
                            style={{ background: "var(--ww-surface)" }}
                        >
                            <MapPin size={22} style={{ color: "var(--ww-celadon)" }} />
                            <span className="text-xs" style={{ color: "var(--ww-muted)" }}>
                                正在加载全国文博地图…
                            </span>
                        </div>
                    )}
                    {mapError ? (
                        <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-2">
                            <MapPin size={26} style={{ color: "var(--ww-subtle)" }} />
                            <p className="text-sm" style={{ color: "var(--ww-muted)" }}>
                                地图服务暂时不可用，仍可通过左侧 58 座馆藏目录按省市浏览全部文物。
                            </p>
                        </div>
                    ) : (
                        <div ref={mapContainerRef} className="w-full h-full" />
                    )}
                </div>
            </div>
        </div>
    );
};
