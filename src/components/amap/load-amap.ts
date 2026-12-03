import AMapLoader from "@amap/amap-jsapi-loader";

const DEFAULT_AMAP_SERVICE_HOST = "https://amap.aituring.xyz/_AMapService";

type AMapSecurityConfig = {
    securityJsCode?: string;
    serviceHost?: string;
};

type WindowWithAMapLoader = Window & {
    AMap?: unknown;
    _AMapSecurityConfig?: AMapSecurityConfig;
};

export function getAMapServiceHost(): string {
    const configured = (import.meta.env.VITE_AMAP_SERVICE_HOST ?? "").trim().replace(/\/+$/, "");
    return configured || DEFAULT_AMAP_SERVICE_HOST;
}

export function getAMapSecurityConfig(): AMapSecurityConfig {
    return {
        serviceHost: getAMapServiceHost(),
    };
}

/** Shared AMap 2.0 loader. Each caller declares the plugins it needs. */
export async function loadAMap<T = unknown>(plugins: string[] = []): Promise<T> {
    const amapWindow = window as WindowWithAMapLoader;
    amapWindow._AMapSecurityConfig = getAMapSecurityConfig();
    return (AMapLoader.load({
        key: "55b6c2fbb0875490d011d74ad99aac31",
        version: "2.0",
        plugins,
    }) as Promise<T>).catch((error: unknown) => {
        // Allow a later attempt after a network failure without resetting a live SDK.
        if (!amapWindow.AMap) {
            (AMapLoader as typeof AMapLoader & { reset?: () => void }).reset?.();
        }
        throw error;
    });
}
