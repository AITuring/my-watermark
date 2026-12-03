import { useCallback, useEffect, useRef, useState } from "react";

import { getAMapSecurityConfig } from "@/components/amap/load-amap";
import {
    AUTO_LOCATE_ON_LOAD,
    ENABLE_PROVINCE_HOVER,
    PRESET_LOCATIONS,
} from "./constants";
import { deduceCityFromName, extractMuseumNames, normalizeMuseumQuery } from "./utils";
import type {
    AMapClustererInstance,
    AMapDistrictItem,
    AMapDistrictResult,
    AMapGeocodeAddressResult,
    AMapGeolocationResult,
    AMapInfoWindowInstance,
    AMapMapInstance,
    AMapMarkerInstance,
    AMapNamespace,
    AMapPolygonInstance,
    Artifact,
    LocationCoordinate,
    WindowWithWenwuAMap,
} from "./types";

const getWenwuWindow = (): WindowWithWenwuAMap => window as WindowWithWenwuAMap;
const getAMap = (): AMapNamespace | undefined => getWenwuWindow().AMap;

interface UseWenwuMapOptions {
    artifacts: Artifact[];
    filteredArtifacts: Artifact[];
    activeArtifact: Artifact | null;
    isArtifactPanelOpen: boolean;
}

const DEFAULT_MAP_CENTER: [number, number] = [116.397428, 39.90923];
const DEFAULT_MAP_ZOOM = 5;
const FOCUSED_MAP_ZOOM = 14;
const AMAP_SCRIPT_SRC =
    "https://webapi.amap.com/maps?v=1.4.15&key=7a9513e700e06c00890363af1bd2d926&plugin=AMap.Geocoder,AMap.PlaceSearch,AMap.MarkerClusterer";

const buildMarkerElement = (museum: string): HTMLDivElement => {
    const wrapper = document.createElement("div");
    wrapper.className = "museum-marker";
    wrapper.title = museum;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "museum-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("width", "28");
    svg.setAttribute("height", "28");
    svg.setAttribute(
        "style",
        "color:#2563eb;filter: drop-shadow(0 2px 6px rgba(37, 99, 235, 0.35));"
    );

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
        "d",
        "M12 3 3 8v2h18V8L12 3zm-7 9h2v7H5v-7zm4 0h2v7H9v-7zm4 0h2v7h-2v-7zm4 0h2v7h-2v-7z"
    );
    svg.appendChild(path);
    wrapper.appendChild(svg);
    return wrapper;
};

const buildInfoWindowContent = (
    museum: string,
    museumArtifacts: Artifact[],
    allMuseumArtifacts: Artifact[],
    onMouseEnter?: () => void,
    onMouseLeave?: () => void
): HTMLDivElement => {
    const container = document.createElement("div");
    container.className = "info-window";
    if (onMouseEnter) container.addEventListener("mouseenter", onMouseEnter);
    if (onMouseLeave) container.addEventListener("mouseleave", onMouseLeave);

    const header = document.createElement("div");
    header.className = "info-header";

    const icon = document.createElement("span");
    icon.className = "info-icon";
    icon.textContent = "🏛️";

    const title = document.createElement("h4");
    title.className = "info-title";
    title.textContent = museum;

    header.append(icon, title);

    const stats = document.createElement("div");
    stats.className = "info-stats";
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = `馆藏总数 ${allMuseumArtifacts.length}`;
    stats.appendChild(chip);

    const list = document.createElement("div");
    list.className = "artifact-list";
    for (const artifact of museumArtifacts) {
        const item = document.createElement("div");
        item.className = "artifact-item";
        item.style.cursor = "pointer";
        item.title = "点击查看详情";
        item.textContent = artifact.name;
        item.addEventListener("click", () => {
            window.openArtifact?.(artifact.id);
        });
        list.appendChild(item);
    }

    container.append(header, stats, list);
    return container;
};

export const useWenwuMap = ({
    artifacts,
    filteredArtifacts,
    activeArtifact,
    isArtifactPanelOpen,
}: UseWenwuMapOptions) => {
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapInstanceRef = useRef<AMapMapInstance | null>(null);
    const clustererRef = useRef<AMapClustererInstance | null>(null);
    const resizeObserverRef = useRef<ResizeObserver | null>(null);
    const infoWindowRef = useRef<AMapInfoWindowInstance | null>(null);
    const hoverTimerRef = useRef<number | null>(null);
    const geocodeRunIdRef = useRef(0);
    const hasAutoLocatedRef = useRef(false);
    const provincePolygonsRef = useRef<Record<string, AMapPolygonInstance[]>>({});
    const locationCacheRef = useRef<Map<string, LocationCoordinate>>(new Map());
    const artifactsRef = useRef(artifacts);
    const filteredArtifactsRef = useRef(filteredArtifacts);

    const [isLoadingMap, setIsLoadingMap] = useState(false);
    const [currentProvince, setCurrentProvince] = useState<string | null>(null);
    const [isMapReady, setIsMapReady] = useState(false);

    artifactsRef.current = artifacts;
    filteredArtifactsRef.current = filteredArtifacts;

    const closeInfoWindow = useCallback(() => {
        try {
            infoWindowRef.current?.close();
        } catch {
            // Ignore errors if map instance is already tearing down
        }
    }, []);

    const getOrCreateInfoWindow = useCallback(() => {
        const AMap = getAMap();
        if (!AMap) return null;
        if (!infoWindowRef.current) {
            infoWindowRef.current = new AMap.InfoWindow({
                isCustom: true,
                offset: new AMap.Pixel(0, -12),
                autoMove: true,
                closeWhenClickMap: true,
            });
        }
        return infoWindowRef.current;
    }, []);

    const geocodeLocation = useCallback(
        async (address: string): Promise<LocationCoordinate | null> => {
            const cityHint = deduceCityFromName(address) || null;
            const normalized = normalizeMuseumQuery(address);
            const cacheKey = `${normalized}__${cityHint || "全国"}`;
            const cached = locationCacheRef.current.get(cacheKey);

            if (cached) {
                return { ...cached, artifacts: [...cached.artifacts] };
            }

            if (!PRESET_LOCATIONS[normalized]) return null;

            const [lng, lat] = PRESET_LOCATIONS[normalized];
            const coordinate: LocationCoordinate = {
                lng,
                lat,
                address: normalized,
                artifacts: [],
            };

            locationCacheRef.current.set(cacheKey, coordinate);
            return { ...coordinate, artifacts: [] };
        },
        []
    );

    const focusMuseumForArtifact = useCallback(
        async (artifact: Artifact) => {
            const mapInstance = mapInstanceRef.current;
            if (!mapInstance || !getAMap()) return;

            const museums = extractMuseumNames(artifact.collectionLocation);
            const museum = museums[0] || artifact.collectionLocation;
            if (!museum) return;

            const coordinate = await geocodeLocation(museum);
            if (!coordinate) return;

            mapInstance.setZoomAndCenter(FOCUSED_MAP_ZOOM, [
                coordinate.lng,
                coordinate.lat,
            ]);

            const museumArtifacts = filteredArtifactsRef.current.filter((item) =>
                item.collectionLocation.includes(museum)
            );
            const allMuseumArtifacts = artifactsRef.current.filter((item) =>
                item.collectionLocation.includes(museum)
            );

            closeInfoWindow();

            const infoWindow = getOrCreateInfoWindow();
            if (!infoWindow) return;

            infoWindow.setContent(
                buildInfoWindowContent(museum, museumArtifacts, allMuseumArtifacts)
            );
            infoWindow.open(mapInstance, [coordinate.lng, coordinate.lat]);
        },
        [closeInfoWindow, geocodeLocation, getOrCreateInfoWindow]
    );

    const updateMapMarkers = useCallback(async () => {
        const mapInstance = mapInstanceRef.current;
        if (!mapInstance || !getAMap()) return;

        geocodeRunIdRef.current += 1;
        const runId = geocodeRunIdRef.current;
        closeInfoWindow();

        const markers: AMapMarkerInstance[] = [];
        const coordinates: [number, number][] = [];
        const currentFilteredArtifacts = filteredArtifactsRef.current;
        const currentArtifacts = artifactsRef.current;
        const filteredMuseums = new Set<string>();

        currentFilteredArtifacts.forEach((artifact) => {
            const museums = extractMuseumNames(artifact.collectionLocation);
            museums.forEach((museum) => filteredMuseums.add(museum));
        });

        for (const museum of Array.from(filteredMuseums)) {
            if (runId !== geocodeRunIdRef.current) return;

            const museumArtifacts = currentFilteredArtifacts.filter((artifact) =>
                artifact.collectionLocation.includes(museum)
            );

            if (museumArtifacts.length === 0) continue;

            const allMuseumArtifacts = currentArtifacts.filter((artifact) =>
                artifact.collectionLocation.includes(museum)
            );

            const coordinate = await geocodeLocation(museum);
            if (runId !== geocodeRunIdRef.current) return;
            if (!coordinate) continue;

            coordinate.artifacts = museumArtifacts;
            coordinates.push([coordinate.lng, coordinate.lat]);

            const AMap = getAMap();
            if (!AMap) return;
            const marker = new AMap.Marker({
                position: [coordinate.lng, coordinate.lat],
                content: buildMarkerElement(museum),
                offset: new AMap.Pixel(-14, -28),
                clickable: true,
                bubble: true,
                cursor: "pointer",
                zIndex: 120,
            });

            const scheduleClose = () => {
                if (hoverTimerRef.current) {
                    clearTimeout(hoverTimerRef.current);
                }
                hoverTimerRef.current = window.setTimeout(() => {
                    closeInfoWindow();
                }, 120);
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
                openInfo();
            });

            markers.push(marker);
        }

        const AMapNow = getAMap();
        if (runId !== geocodeRunIdRef.current || !AMapNow) return;

        const attachClusterer = () => {
            const AMapLoaded = getAMap();
            if (runId !== geocodeRunIdRef.current || !AMapLoaded?.MarkerClusterer) return;
            if (!clustererRef.current) {
                clustererRef.current = new AMapLoaded.MarkerClusterer(
                    mapInstance,
                    markers,
                    {
                        gridSize: 80,
                        maxZoom: 15,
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
                                context.marker.setOffset(
                                    new currentAMap.Pixel(-20, -20)
                                );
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

        if (coordinates.length === 1) {
            const [lng, lat] = coordinates[0];
            mapInstance.setZoomAndCenter(FOCUSED_MAP_ZOOM, [lng, lat]);
        } else if (coordinates.length > 1) {
            mapInstance.setFitView(null, false, [60, 60, 60, 60]);
        } else {
            mapInstance.setZoomAndCenter(DEFAULT_MAP_ZOOM, DEFAULT_MAP_CENTER);
        }
    }, [closeInfoWindow, geocodeLocation, getOrCreateInfoWindow]);

    useEffect(() => {
        const initializeMap = () => {
            if (!mapContainerRef.current) {
                setTimeout(() => {
                    if (
                        mapContainerRef.current &&
                        getAMap() &&
                        !mapInstanceRef.current
                    ) {
                        initializeMap();
                    }
                }, 200);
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
                        } else {
                            const center = map.getCenter();
                            const zoom = map.getZoom();
                            map.setZoom(zoom);
                            map.setCenter(center);
                        }
                    } catch {
                        // Ignore resize errors when map container is hidden
                    }
                };

                const onMapComplete = () => {
                    safeResize();
                    setTimeout(() => {
                        safeResize();
                        void updateMapMarkers();
                    }, 0);
                };

                const onWinResize = () => {
                    safeResize();
                };

                const setupProvinceHover = (mapIns: AMapMapInstance) => {
                    const amap = getAMap();
                    if (!amap) return;
                    amap.plugin("AMap.DistrictSearch", () => {
                        const loaded = getAMap();
                        if (!loaded) return;
                        const ds = new loaded.DistrictSearch({
                            level: "country",
                            subdistrict: 1,
                            extensions: "all",
                        });
                        ds.search("中国", (status: string, result: AMapDistrictResult) => {
                            const activeAmap = getAMap();
                            if (status !== "complete" || !activeAmap) return;
                            const provinces =
                                result?.districtList?.[0]?.districtList || [];
                            provinces.forEach((prov: AMapDistrictItem) => {
                                const sub = new activeAmap.DistrictSearch({
                                    level: "province",
                                    extensions: "all",
                                });
                                sub.search(
                                    prov.adcode,
                                    (st: string, res: AMapDistrictResult) => {
                                        const polyAmap = getAMap();
                                        if (st !== "complete" || !polyAmap) return;
                                        const district = res?.districtList?.[0];
                                        const boundaries =
                                            district?.boundaries || [];
                                        const polygons: AMapPolygonInstance[] = [];
                                        boundaries.forEach((path: unknown) => {
                                            const polygon =
                                                new polyAmap.Polygon({
                                                    path,
                                                    zIndex: 10,
                                                    strokeWeight: 1,
                                                    strokeColor: "#cbd5e1",
                                                    fillOpacity: 0,
                                                    fillColor: "#bfdbfe",
                                                    bubble: true,
                                                    cursor: "pointer",
                                                });
                                            polygon.on("mouseover", () =>
                                                polygon.setOptions({
                                                    fillOpacity: 0.08,
                                                    strokeColor: "#60a5fa",
                                                })
                                            );
                                            polygon.on("mouseout", () =>
                                                polygon.setOptions({
                                                    fillOpacity: 0,
                                                    strokeColor: "#cbd5e1",
                                                })
                                            );
                                            polygons.push(polygon);
                                        });
                                        provincePolygonsRef.current[
                                            prov.adcode
                                        ] = polygons;
                                        polygons.forEach((polygon) =>
                                            polygon.setMap(mapIns)
                                        );
                                    }
                                );
                            });
                        });
                    });
                };

                const autoLocateAndFilterProvince = (mapIns: AMapMapInstance) => {
                    const amap = getAMap();
                    if (!amap || hasAutoLocatedRef.current) return;
                    amap.plugin(
                        [
                            "AMap.Geolocation",
                            "AMap.Geocoder",
                            "AMap.DistrictSearch",
                        ],
                        () => {
                            const loaded = getAMap();
                            if (!loaded) return;
                            const geolocation = new loaded.Geolocation({
                                enableHighAccuracy: true,
                                timeout: 5000,
                            });
                            geolocation.getCurrentPosition(
                                (status: string, result: AMapGeolocationResult) => {
                                    const geoAmap = getAMap();
                                    if (status !== "complete" || !geoAmap) return;
                                    const position = result.position;
                                    const geocoder = new geoAmap.Geocoder({});
                                    geocoder.getAddress(
                                        position,
                                        (addressStatus: string, res: AMapGeocodeAddressResult) => {
                                            const addrAmap = getAMap();
                                            if (addressStatus !== "complete" || !addrAmap) {
                                                return;
                                            }

                                            const addressComponent =
                                                res?.regeocode?.addressComponent;
                                            const provinceName =
                                                addressComponent?.province ||
                                                addressComponent?.city ||
                                                addressComponent?.district ||
                                                "";
                                            if (!provinceName) return;

                                            hasAutoLocatedRef.current = true;
                                            setCurrentProvince(provinceName);

                                            const ds =
                                                new addrAmap.DistrictSearch(
                                                    {
                                                        level: "province",
                                                        extensions: "all",
                                                    }
                                                );
                                            ds.search(
                                                provinceName,
                                                (
                                                    districtStatus: string,
                                                    districtResult: AMapDistrictResult
                                                ) => {
                                                    const polyAmap = getAMap();
                                                    if (
                                                        districtStatus !==
                                                            "complete" ||
                                                        !polyAmap
                                                    ) {
                                                        return;
                                                    }
                                                    const district =
                                                        districtResult
                                                            ?.districtList?.[0];
                                                    const boundaries =
                                                        district?.boundaries ||
                                                        [];
                                                    if (!boundaries.length) {
                                                        return;
                                                    }
                                                    const tempPolygon =
                                                        new polyAmap.Polygon(
                                                            {
                                                                path: boundaries[0],
                                                            }
                                                        );
                                                    mapIns.setFitView([
                                                        tempPolygon,
                                                    ]);
                                                    tempPolygon.setMap(null);
                                                }
                                            );
                                        }
                                    );
                                }
                            );
                        }
                    );
                };

                map.on("complete", onMapComplete);
                window.addEventListener("resize", onWinResize);

                if ("ResizeObserver" in window && mapContainerRef.current) {
                    const ro = new ResizeObserver(() => {
                        safeResize();
                    });
                    ro.observe(mapContainerRef.current);
                    resizeObserverRef.current = ro;
                }

                mapInstanceRef.current = map;
                setIsMapReady(true);

                if (ENABLE_PROVINCE_HOVER) {
                    setupProvinceHover(map);
                }
                if (AUTO_LOCATE_ON_LOAD) {
                    autoLocateAndFilterProvince(map);
                }

                const cleanup = () => {
                    window.removeEventListener("resize", onWinResize);
                    if (typeof map.off === "function") {
                        map.off("complete", onMapComplete);
                    }
                    if (resizeObserverRef.current) {
                        resizeObserverRef.current.disconnect();
                        resizeObserverRef.current = null;
                    }
                };
                map.__wm_cleanup__ = cleanup;
            } catch (error) {
                console.error("地图初始化失败:", error);
            }
        };

        const loadAMapScript = () => {
            if (getAMap()) {
                initializeMap();
                return;
            }

            setIsLoadingMap(true);
            getWenwuWindow()._AMapSecurityConfig = getAMapSecurityConfig();

            const script = document.createElement("script");
            script.src = AMAP_SCRIPT_SRC;
            script.async = true;
            script.onload = () => {
                initializeMap();
                setIsLoadingMap(false);
            };
            script.onerror = () => {
                console.error("高德地图加载失败");
                setIsLoadingMap(false);
            };
            document.head.appendChild(script);
        };

        const timer = setTimeout(() => {
            loadAMapScript();
        }, 100);

        return () => clearTimeout(timer);
    }, [updateMapMarkers]);

    useEffect(() => {
        if (!activeArtifact || !isArtifactPanelOpen || !isMapReady) return;
        void focusMuseumForArtifact(activeArtifact);
    }, [activeArtifact, focusMuseumForArtifact, isArtifactPanelOpen, isMapReady]);

    useEffect(() => {
        if (!isMapReady) return;
        void updateMapMarkers();
    }, [filteredArtifacts, isMapReady, updateMapMarkers]);

    useEffect(() => {
        closeInfoWindow();
    }, [closeInfoWindow, filteredArtifacts]);

    useEffect(() => {
        return () => {
            if (hoverTimerRef.current) {
                clearTimeout(hoverTimerRef.current);
                hoverTimerRef.current = null;
            }
            const mapInstance = mapInstanceRef.current;
            if (mapInstance?.__wm_cleanup__) {
                try {
                    mapInstance.__wm_cleanup__();
                } catch {
                    // Ignore cleanup errors during unmount
                }
            }
            if (clustererRef.current?.clearMarkers) {
                try {
                    clustererRef.current.clearMarkers();
                } catch {
                    // Ignore clusterer errors during unmount
                }
            }
            clustererRef.current = null;
            closeInfoWindow();
            if (mapInstance?.destroy) {
                try {
                    mapInstance.destroy();
                } catch {
                    // Ignore map destroy errors during unmount
                }
            }
            infoWindowRef.current = null;
            mapInstanceRef.current = null;
        };
    }, [closeInfoWindow]);

    return {
        currentProvince,
        focusMuseumForArtifact,
        isLoadingMap,
        mapContainerRef,
    };
};
