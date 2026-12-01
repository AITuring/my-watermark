import AMapLoader from "@amap/amap-jsapi-loader";

type WindowWithAMapLoader = Window & {
    AMap?: unknown;
    _AMapSecurityConfig?: {
        securityJsCode?: string;
        serviceHost?: string;
    };
};

/** Shared AMap 2.0 loader. Each caller declares the plugins it needs. */
export async function loadAMap<T = unknown>(plugins: string[] = []): Promise<T> {
    const amapWindow = window as WindowWithAMapLoader;
    amapWindow._AMapSecurityConfig = {
        securityJsCode: "8d5961ba4c131a09904cab742029ca42",
    };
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
