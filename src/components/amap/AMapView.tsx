import { useEffect, useRef, useState } from "react";
import { loadAMap } from "./load-amap";

export interface AMapInstance {
    destroy(): void;
    resize?(): void;
}

export interface AMapSdk {
    Map: new (container: HTMLElement, options: Record<string, unknown>) => AMapInstance;
}

interface AMapViewProps {
    className?: string;
    /** Memoize options, plugins and callbacks to avoid recreating the map. */
    options?: Record<string, unknown>;
    plugins?: string[];
    onReady?: (map: AMapInstance, sdk: AMapSdk) => void;
    onError?: (error: unknown) => void;
}

const DEFAULT_OPTIONS = { zoom: 15 };
const DEFAULT_PLUGINS: string[] = [];

/** Give the container a height through className. The map is destroyed on unmount. */
export function AMapView({ className, options = DEFAULT_OPTIONS, plugins = DEFAULT_PLUGINS, onReady, onError }: AMapViewProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [status, setStatus] = useState("地图加载中…");

    useEffect(() => {
        let cancelled = false;
        let map: AMapInstance | undefined;
        let observer: ResizeObserver | undefined;
        setStatus("地图加载中…");
        void loadAMap<AMapSdk>(plugins).then((sdk) => {
            if (cancelled || !containerRef.current) return;
            map = new sdk.Map(containerRef.current, options);
            observer = new ResizeObserver(() => map?.resize?.());
            observer.observe(containerRef.current);
            onReady?.(map, sdk);
            setStatus("");
        }).catch((error: unknown) => {
            if (cancelled) return;
            observer?.disconnect();
            map?.destroy();
            map = undefined;
            setStatus("地图加载失败");
            onError?.(error);
        });
        return () => {
            cancelled = true;
            observer?.disconnect();
            map?.destroy();
        };
    }, [options, plugins, onReady, onError]);

    return <div className={className} style={{ position: "relative" }}>
        <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
        {status && <div role="status" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>{status}</div>}
    </div>;
}
