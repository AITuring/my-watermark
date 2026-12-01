export interface Artifact {
    id: number;
    batch: string;
    type: string;
    name: string;
    era: string;
    excavationLocation: string;
    excavationTime: string;
    collectionLocation: string;
    desc: string;
    image?: string;
    detail?: string;
}

export interface LocationCoordinate {
    lng: number;
    lat: number;
    address: string;
    artifacts: Artifact[];
}

export interface AMapSecurityConfig {
    securityJsCode?: string;
    serviceHost?: string;
}

export interface AMapPixel {
    x?: number;
    y?: number;
}

export interface AMapMarkerInstance {
    getPosition: () => unknown;
    setOffset: (offset: AMapPixel) => void;
    setContent: (content: string | HTMLElement) => void;
    on: (event: string, handler: () => void) => void;
}

export interface AMapInfoWindowInstance {
    setContent: (content: string | HTMLElement) => void;
    open: (map: AMapMapInstance, position: unknown) => void;
    close: () => void;
}

export interface AMapClustererInstance {
    clearMarkers: () => void;
    addMarkers: (markers: AMapMarkerInstance[]) => void;
}

export interface AMapPolygonInstance {
    on: (event: string, handler: () => void) => void;
    setOptions: (options: Record<string, unknown>) => void;
    setMap: (map: AMapMapInstance | null) => void;
}

export interface AMapMapInstance {
    setZoomAndCenter: (zoom: number, center: [number, number]) => void;
    setFitView: (
        overlays?: AMapPolygonInstance[] | null,
        immediately?: boolean,
        avoid?: number[]
    ) => void;
    getCenter: () => unknown;
    getZoom: () => number;
    setZoom: (zoom: number) => void;
    setCenter: (center: unknown) => void;
    resize?: () => void;
    on: (event: string, handler: () => void) => void;
    off?: (event: string, handler: () => void) => void;
    destroy?: () => void;
    __wm_cleanup__?: () => void;
}

export interface AMapDistrictItem {
    adcode: string;
    boundaries?: unknown[];
    districtList?: AMapDistrictItem[];
}

export interface AMapDistrictResult {
    districtList?: AMapDistrictItem[];
}

export interface AMapGeolocationResult {
    position: unknown;
}

export interface AMapGeocodeAddressResult {
    regeocode?: {
        addressComponent?: {
            province?: string;
            city?: string;
            district?: string;
        };
    };
}

export interface AMapNamespace {
    Map: new (container: HTMLElement, options: Record<string, unknown>) => AMapMapInstance;
    Pixel: new (x: number, y: number) => AMapPixel;
    Marker: new (options: Record<string, unknown>) => AMapMarkerInstance;
    InfoWindow: new (options: Record<string, unknown>) => AMapInfoWindowInstance;
    MarkerClusterer?: new (
        map: AMapMapInstance,
        markers: AMapMarkerInstance[],
        options: {
            gridSize: number;
            maxZoom: number;
            averageCenter: boolean;
            renderClusterMarker: (context: {
                count: number;
                marker: AMapMarkerInstance;
            }) => void;
        }
    ) => AMapClustererInstance;
    Polygon: new (options: Record<string, unknown>) => AMapPolygonInstance;
    DistrictSearch: new (options: Record<string, unknown>) => {
        search: (
            keyword: string,
            callback: (status: string, result: AMapDistrictResult) => void
        ) => void;
    };
    Geolocation: new (options: Record<string, unknown>) => {
        getCurrentPosition: (
            callback: (status: string, result: AMapGeolocationResult) => void
        ) => void;
    };
    Geocoder: new (options: Record<string, unknown>) => {
        getAddress: (
            position: unknown,
            callback: (status: string, result: AMapGeocodeAddressResult) => void
        ) => void;
    };
    plugin: (plugins: string | string[], callback: () => void) => void;
}

export interface WindowWithWenwuAMap extends Window {
    AMap?: AMapNamespace;
    _AMapSecurityConfig?: AMapSecurityConfig;
}

declare global {
    interface Window {
        openArtifact?: (id: number) => void;
    }
}
