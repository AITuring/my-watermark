import { useCallback, useEffect, useRef, useState } from "react";

import { getAMapSecurityConfig } from "@/components/amap/load-amap";
import { getArtifactThumbUrl } from "./ArtifactImage";
import { PRESET_LOCATIONS } from "./constants";
import { parseArtifactMuseums } from "./model";
import { deduceCityFromName, normalizeMuseumQuery } from "./utils";
import type {
    AMapClustererInstance,
    AMapInfoWindowInstance,
    AMapMapInstance,
    AMapMarkerInstance,
    AMapNamespace,
    Artifact,
    LocationCoordinate,
    WindowWithWenwuAMap,
} from "./types";

const getWenwuWindow = (): WindowWithWenwuAMap => window as WindowWithWenwuAMap;
const getAMap = (): AMapNamespace | undefined => getWenwuWindow().AMap;

interface UseWenwuMapOptions {
    enabled: boolean;
    artifacts: Artifact[];
    filteredArtifacts: Artifact[];
    selectedMuseum: string | null;
    seenIds: Set<number>;
    onSelectMuseum?: (museum: string) => void;
    onOpenArtifact?: (artifact: Artifact) => void;
    onFilterMuseumInGallery?: (museum: string) => void;
}

const DEFAULT_MAP_CENTER: [number, number] = [108.95, 34.26];
const DEFAULT_MAP_ZOOM = 5;
const FOCUSED_MAP_ZOOM = 13;
const AMAP_SCRIPT_SRC =
    "https://webapi.amap.com/maps?v=1.4.15&key=7a9513e700e06c00890363af1bd2d926&plugin=AMap.MarkerClusterer";

const MUSEUM_SHORT_LABELS: Record<string, string> = {
    故宫博物院: "故宫",
    中国国家博物馆: "国博",
    中国国家图书馆: "国图",
    中国考古博物馆: "考古博",
    首都博物馆: "首博",
    清华大学: "清华",
    陕西历史博物馆: "陕历博",
    宝鸡青铜器博物院: "宝鸡青铜",
    宝鸡周原博物院: "周原博",
    法门寺博物馆: "法门寺",
    西安碑林博物馆: "碑林",
    西安博物院: "西博",
    秦始皇帝陵博物院: "秦陵",
    茂陵博物馆: "茂陵",
    淳化县文博馆: "淳化",
    湖南省博物馆: "湘博",
    岳麓书院: "岳麓",
    湖北省博物馆: "鄂博",
    荆门市博物馆: "荆门",
    上海博物馆: "上博",
    南京博物院: "南博",
    南京市博物馆: "南京市博",
    南京大学: "南大",
    苏州博物馆: "苏博",
    扬州博物馆: "扬博",
    镇江博物馆: "镇江",
    浙江省博物馆: "浙博",
    杭州博物馆: "杭博",
    临安博物馆: "临安",
    山西博物院: "晋博",
    山西古建筑博物馆: "山西古建",
    太原北齐壁画博物馆: "北齐壁画",
    辽宁省博物馆: "辽博",
    辽宁省考古研究所: "辽考古",
    河北博物院: "冀博",
    河北省文物研究所: "冀文研",
    定州市博物馆: "定州",
    马鞍山朱然家族墓地博物馆: "朱然墓",
    安徽博物院: "皖博",
    广汉三星堆博物馆: "三星堆",
    成都金沙遗址博物馆: "金沙",
    绵阳市博物馆: "绵阳",
    河南博物院: "豫博",
    二里头夏都博物馆: "二里头",
    新疆维吾尔自治区博物馆: "新疆博",
    甘肃省博物馆: "甘博",
    敦煌研究院: "敦煌",
    天津博物馆: "天博",
    西汉南越王博物馆: "南越王",
    山东省博物馆: "鲁博",
    淄博博物馆: "淄博",
    吉林省博物院: "吉博",
    江西省博物馆: "赣博",
    云南省博物馆: "云博",
    贵州省博物馆: "黔博",
    宁夏文物考古研究所: "宁夏考古",
    青海省文物考古研究所: "青海考古",
    西藏博物馆: "藏博",
};

function shortenMuseumLabel(name: string): string {
    if (MUSEUM_SHORT_LABELS[name]) return MUSEUM_SHORT_LABELS[name];
    return name
        .replace(/维吾尔自治区/, "")
        .replace(/博物院|博物馆/g, "")
        .replace(/文物考古研究所/, "考古")
        .slice(0, 5);
}

const buildMarkerElement = (
    museum: string,
    count: number,
    isActive: boolean
): HTMLDivElement => {
    const wrapper = document.createElement("div");
    wrapper.className = isActive ? "museum-pin museum-pin--active" : "museum-pin";
    wrapper.title = `${museum}（${count}件）`;

    const label = document.createElement("span");
    label.textContent = shortenMuseumLabel(museum);

    const badge = document.createElement("span");
    badge.className = "museum-pin-count";
    badge.textContent = String(count);

    wrapper.append(label, badge);
    return wrapper;
};

const buildInfoWindowContent = (
    museum: string,
    museumArtifacts: Artifact[],
    allMuseumArtifacts: Artifact[],
    seenIds: Set<number>,
    onOpenArtifact?: (artifact: Artifact) => void,
    onFilterMuseumInGallery?: (museum: string) => void,
    onMouseEnter?: () => void,
    onMouseLeave?: () => void
): HTMLDivElement => {
    const container = document.createElement("div");
    container.className = "info-window";
    if (onMouseEnter) container.addEventListener("mouseenter", onMouseEnter);
    if (onMouseLeave) container.addEventListener("mouseleave", onMouseLeave);

    const header = document.createElement("div");
    header.className = "info-header";

    const title = document.createElement("h4");
    title.className = "info-title";
    title.textContent = museum;
    header.appendChild(title);

    const seenInMuseum = allMuseumArtifacts.filter((a) => seenIds.has(a.id)).length;
    const stats = document.createElement("div");
    stats.className = "info-stats";

    const totalChip = document.createElement("span");
    totalChip.className = "chip chip-primary";
    totalChip.textContent = `当前 ${museumArtifacts.length} / 馆藏 ${allMuseumArtifacts.length} 件`;
    stats.appendChild(totalChip);

    if (seenInMuseum > 0) {
        const seenChip = document.createElement("span");
        seenChip.className = "chip";
        seenChip.textContent = `已亲眼见过 ${seenInMuseum} 件`;
        stats.appendChild(seenChip);
    }

    const list = document.createElement("div");
    list.className = "artifact-list";
    for (const artifact of museumArtifacts) {
        const item = document.createElement("div");
        item.className = "artifact-item";
        item.title = `点击查看「${artifact.name}」`;

        const thumbUrl = getArtifactThumbUrl(artifact);
        if (thumbUrl) {
            const img = document.createElement("img");
            img.className = "artifact-item-thumb";
            img.src = thumbUrl;
            img.alt = artifact.name;
            img.loading = "lazy";
            img.referrerPolicy = "no-referrer";
            item.appendChild(img);
        }

        const meta = document.createElement("div");
        meta.className = "artifact-item-meta";

        const nameEl = document.createElement("div");
        nameEl.className = "artifact-item-name";
        nameEl.textContent = artifact.name;

        const eraEl = document.createElement("div");
        eraEl.className = "artifact-item-era";
        eraEl.textContent = `${artifact.era} · ${artifact.type}${seenIds.has(artifact.id) ? " · 已见" : ""}`;

        meta.append(nameEl, eraEl);
        item.appendChild(meta);

        item.addEventListener("click", () => {
            if (onOpenArtifact) {
                onOpenArtifact(artifact);
            } else {
                window.openArtifact?.(artifact.id);
            }
        });
        list.appendChild(item);
    }

    container.append(header, stats, list);

    if (onFilterMuseumInGallery) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "info-filter-btn";
        btn.textContent = `在图录中查看 ${museum} 全部展品 →`;
        btn.addEventListener("click", () => onFilterMuseumInGallery(museum));
        container.appendChild(btn);
    }

    return container;
};

export const useWenwuMap = ({
    enabled,
    artifacts,
    filteredArtifacts,
    selectedMuseum,
    seenIds,
    onSelectMuseum,
    onOpenArtifact,
    onFilterMuseumInGallery,
}: UseWenwuMapOptions) => {
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapInstanceRef = useRef<AMapMapInstance | null>(null);
    const clustererRef = useRef<AMapClustererInstance | null>(null);
    const resizeObserverRef = useRef<ResizeObserver | null>(null);
    const infoWindowRef = useRef<AMapInfoWindowInstance | null>(null);
    const hoverTimerRef = useRef<number | null>(null);
    const geocodeRunIdRef = useRef(0);
    const locationCacheRef = useRef<Map<string, LocationCoordinate>>(new Map());

    const artifactsRef = useRef(artifacts);
    const filteredArtifactsRef = useRef(filteredArtifacts);
    const selectedMuseumRef = useRef(selectedMuseum);
    const seenIdsRef = useRef(seenIds);
    const onSelectMuseumRef = useRef(onSelectMuseum);
    const onOpenArtifactRef = useRef(onOpenArtifact);
    const onFilterMuseumRef = useRef(onFilterMuseumInGallery);

    artifactsRef.current = artifacts;
    filteredArtifactsRef.current = filteredArtifacts;
    selectedMuseumRef.current = selectedMuseum;
    seenIdsRef.current = seenIds;
    onSelectMuseumRef.current = onSelectMuseum;
    onOpenArtifactRef.current = onOpenArtifact;
    onFilterMuseumRef.current = onFilterMuseumInGallery;

    const [isLoadingMap, setIsLoadingMap] = useState(false);
    const [mapError, setMapError] = useState(false);
    const [isMapReady, setIsMapReady] = useState(false);

    const closeInfoWindow = useCallback(() => {
        try {
            infoWindowRef.current?.close();
        } catch {
            // Ignore errors during teardown
        }
    }, []);

    const getOrCreateInfoWindow = useCallback(() => {
        const AMap = getAMap();
        if (!AMap) return null;
        if (!infoWindowRef.current) {
            infoWindowRef.current = new AMap.InfoWindow({
                isCustom: true,
                offset: new AMap.Pixel(0, -18),
                autoMove: true,
                closeWhenClickMap: true,
            });
        }
        return infoWindowRef.current;
    }, []);

    const lookupLocation = useCallback((museum: string): LocationCoordinate | null => {
        const cityHint = deduceCityFromName(museum) || null;
        const normalized = normalizeMuseumQuery(museum);
        const cacheKey = `${normalized}__${cityHint || "全国"}`;
        const cached = locationCacheRef.current.get(cacheKey);
        if (cached) return { ...cached, artifacts: [...cached.artifacts] };

        const coords = PRESET_LOCATIONS[normalized] || PRESET_LOCATIONS[museum];
        if (!coords) return null;

        const coordinate: LocationCoordinate = {
            lng: coords[0],
            lat: coords[1],
            address: normalized,
            artifacts: [],
        };
        locationCacheRef.current.set(cacheKey, coordinate);
        return { ...coordinate, artifacts: [] };
    }, []);

    const focusMuseumByName = useCallback(
        (museum: string) => {
            const mapInstance = mapInstanceRef.current;
            if (!mapInstance || !getAMap()) return;
            const coordinate = lookupLocation(museum);
            if (!coordinate) return;

            mapInstance.setZoomAndCenter(FOCUSED_MAP_ZOOM, [
                coordinate.lng,
                coordinate.lat,
            ]);

            const museumArtifacts = filteredArtifactsRef.current.filter((item) =>
                parseArtifactMuseums(item.collectionLocation).includes(museum)
            );
            const allMuseumArtifacts = artifactsRef.current.filter((item) =>
                parseArtifactMuseums(item.collectionLocation).includes(museum)
            );

            closeInfoWindow();
            const infoWindow = getOrCreateInfoWindow();
            if (!infoWindow) return;

            infoWindow.setContent(
                buildInfoWindowContent(
                    museum,
                    museumArtifacts.length > 0 ? museumArtifacts : allMuseumArtifacts,
                    allMuseumArtifacts,
                    seenIdsRef.current,
                    onOpenArtifactRef.current,
                    onFilterMuseumRef.current
                )
            );
            infoWindow.open(mapInstance, [coordinate.lng, coordinate.lat]);
        },
        [closeInfoWindow, getOrCreateInfoWindow, lookupLocation]
    );

    const updateMapMarkers = useCallback(() => {
        const mapInstance = mapInstanceRef.current;
        const AMapNow = getAMap();
        if (!mapInstance || !AMapNow) return;

        geocodeRunIdRef.current += 1;
        const runId = geocodeRunIdRef.current;
        closeInfoWindow();

        const markers: AMapMarkerInstance[] = [];
        const coordinates: [number, number][] = [];
        const currentFiltered = filteredArtifactsRef.current;
        const currentAll = artifactsRef.current;
        const activeMuseum = selectedMuseumRef.current;

        const filteredMuseums = new Set<string>();
        for (const artifact of currentFiltered) {
            for (const m of parseArtifactMuseums(artifact.collectionLocation)) {
                filteredMuseums.add(m);
            }
        }

        for (const museum of Array.from(filteredMuseums)) {
            if (runId !== geocodeRunIdRef.current) return;

            const museumArtifacts = currentFiltered.filter((a) =>
                parseArtifactMuseums(a.collectionLocation).includes(museum)
            );
            if (museumArtifacts.length === 0) continue;

            const allMuseumArtifacts = currentAll.filter((a) =>
                parseArtifactMuseums(a.collectionLocation).includes(museum)
            );

            const coordinate = lookupLocation(museum);
            if (!coordinate) continue;

            coordinates.push([coordinate.lng, coordinate.lat]);
            const isActive = activeMuseum === museum;

            const marker = new AMapNow.Marker({
                position: [coordinate.lng, coordinate.lat],
                content: buildMarkerElement(museum, museumArtifacts.length, isActive),
                offset: new AMapNow.Pixel(-36, -16),
                clickable: true,
                bubble: true,
                cursor: "pointer",
                zIndex: isActive ? 160 : 120,
            });

            const scheduleClose = () => {
                if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
                hoverTimerRef.current = window.setTimeout(() => {
                    closeInfoWindow();
                }, 180);
            };

            const cancelClose = () => {
                if (hoverTimerRef.current) {
                    clearTimeout(hoverTimerRef.current);
                    hoverTimerRef.current = null;
                }
            };

            const openInfo = () => {
                cancelClose();
                const infoWindow = getOrCreateInfoWindow();
                if (!infoWindow) return;
                infoWindow.setContent(
                    buildInfoWindowContent(
                        museum,
                        museumArtifacts,
                        allMuseumArtifacts,
                        seenIdsRef.current,
                        onOpenArtifactRef.current,
                        onFilterMuseumRef.current,
                        cancelClose,
                        scheduleClose
                    )
                );
                infoWindow.open(mapInstance, marker.getPosition());
            };

            marker.on("mouseover", openInfo);
            marker.on("mouseout", scheduleClose);
            marker.on("click", () => {
                cancelClose();
                onSelectMuseumRef.current?.(museum);
                openInfo();
            });

            markers.push(marker);
        }

        const attachClusterer = () => {
            const AMapLoaded = getAMap();
            if (runId !== geocodeRunIdRef.current || !AMapLoaded?.MarkerClusterer) return;
            if (!clustererRef.current) {
                clustererRef.current = new AMapLoaded.MarkerClusterer(
                    mapInstance,
                    markers,
                    {
                        gridSize: 70,
                        maxZoom: 14,
                        averageCenter: true,
                        renderClusterMarker: (context) => {
                            const div = document.createElement("div");
                            div.className = "cluster-marker";
                            const span = document.createElement("span");
                            span.className = "cluster-count";
                            span.textContent = String(context.count);
                            div.appendChild(span);
                            const currentAMap = getAMap();
                            if (currentAMap) {
                                context.marker.setOffset(new currentAMap.Pixel(-21, -21));
                            }
                            context.marker.setContent(div);
                        },
                    }
                );
            } else {
                clustererRef.current.clearMarkers();
                clustererRef.current.addMarkers(markers);
            }
        };

        if (typeof AMapNow.MarkerClusterer === "function") {
            attachClusterer();
        } else {
            AMapNow.plugin(["AMap.MarkerClusterer"], attachClusterer);
        }

        if (activeMuseum) {
            const coord = lookupLocation(activeMuseum);
            if (coord) {
                mapInstance.setZoomAndCenter(FOCUSED_MAP_ZOOM, [coord.lng, coord.lat]);
                return;
            }
        }

        if (coordinates.length === 1) {
            const [lng, lat] = coordinates[0];
            mapInstance.setZoomAndCenter(FOCUSED_MAP_ZOOM, [lng, lat]);
        } else if (coordinates.length > 1) {
            mapInstance.setFitView(
                markers as unknown as Parameters<AMapMapInstance["setFitView"]>[0],
                false,
                [84, 84, 96, 84]
            );
        } else {
            mapInstance.setZoomAndCenter(DEFAULT_MAP_ZOOM, DEFAULT_MAP_CENTER);
        }
    }, [closeInfoWindow, getOrCreateInfoWindow, lookupLocation]);

    // Initialize AMap lazily only when enabled (Atlas view active)
    useEffect(() => {
        if (!enabled) return;

        let cancelled = false;

        const initializeMap = () => {
            if (cancelled) return;
            if (!mapContainerRef.current) {
                window.setTimeout(() => {
                    if (!cancelled && mapContainerRef.current && getAMap() && !mapInstanceRef.current) {
                        initializeMap();
                    }
                }, 120);
                return;
            }
            const AMap = getAMap();
            if (!AMap || mapInstanceRef.current) return;

            try {
                const map = new AMap.Map(mapContainerRef.current, {
                    zoom: DEFAULT_MAP_ZOOM,
                    center: DEFAULT_MAP_CENTER,
                    mapStyle: "amap://styles/whitesmoke",
                });

                const safeResize = () => {
                    try {
                        if (typeof map.resize === "function") {
                            map.resize();
                        }
                    } catch {
                        // Ignore resize errors when container hidden
                    }
                };

                const onMapComplete = () => {
                    safeResize();
                    window.setTimeout(() => {
                        safeResize();
                        updateMapMarkers();
                        if (selectedMuseumRef.current) {
                            focusMuseumByName(selectedMuseumRef.current);
                        }
                    }, 0);
                };

                const onWinResize = () => safeResize();
                map.on("complete", onMapComplete);
                window.addEventListener("resize", onWinResize);

                if ("ResizeObserver" in window && mapContainerRef.current) {
                    const ro = new ResizeObserver(() => safeResize());
                    ro.observe(mapContainerRef.current);
                    resizeObserverRef.current = ro;
                }

                mapInstanceRef.current = map;
                setIsMapReady(true);
                setMapError(false);

                map.__wm_cleanup__ = () => {
                    window.removeEventListener("resize", onWinResize);
                    if (typeof map.off === "function") {
                        map.off("complete", onMapComplete);
                    }
                    if (resizeObserverRef.current) {
                        resizeObserverRef.current.disconnect();
                        resizeObserverRef.current = null;
                    }
                };
            } catch (error) {
                console.error("地图初始化失败:", error);
                setMapError(true);
            }
        };

        if (getAMap()) {
            initializeMap();
        } else {
            setIsLoadingMap(true);
            getWenwuWindow()._AMapSecurityConfig = getAMapSecurityConfig();

            const existingScript = document.querySelector<HTMLScriptElement>(
                `script[src="${AMAP_SCRIPT_SRC}"]`
            );
            if (existingScript) {
                existingScript.addEventListener("load", () => {
                    setIsLoadingMap(false);
                    initializeMap();
                });
            } else {
                const script = document.createElement("script");
                script.src = AMAP_SCRIPT_SRC;
                script.async = true;
                script.onload = () => {
                    setIsLoadingMap(false);
                    initializeMap();
                };
                script.onerror = () => {
                    setIsLoadingMap(false);
                    setMapError(true);
                };
                document.head.appendChild(script);
            }
        }

        return () => {
            cancelled = true;
            if (hoverTimerRef.current) {
                clearTimeout(hoverTimerRef.current);
                hoverTimerRef.current = null;
            }
            const mapInstance = mapInstanceRef.current;
            if (mapInstance?.__wm_cleanup__) {
                try {
                    mapInstance.__wm_cleanup__();
                } catch {
                    // Ignore teardown errors
                }
            }
            if (clustererRef.current?.clearMarkers) {
                try {
                    clustererRef.current.clearMarkers();
                } catch {
                    // Ignore teardown errors
                }
            }
            clustererRef.current = null;
            closeInfoWindow();
            if (mapInstance?.destroy) {
                try {
                    mapInstance.destroy();
                } catch {
                    // Ignore teardown errors
                }
            }
            infoWindowRef.current = null;
            mapInstanceRef.current = null;
            setIsMapReady(false);
        };
    }, [closeInfoWindow, enabled, focusMuseumByName, updateMapMarkers]);

    useEffect(() => {
        if (!isMapReady) return;
        updateMapMarkers();
    }, [filteredArtifacts, isMapReady, selectedMuseum, seenIds, updateMapMarkers]);

    useEffect(() => {
        if (!isMapReady || !selectedMuseum) return;
        focusMuseumByName(selectedMuseum);
    }, [focusMuseumByName, isMapReady, selectedMuseum]);

    return {
        mapContainerRef,
        isLoadingMap,
        mapError,
        focusMuseumByName,
    };
};
