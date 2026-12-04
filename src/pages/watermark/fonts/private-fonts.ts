import type { WatermarkFont } from "./registry";

/** Passphrase key used by earlier builds; removed on load so no stale secret lingers. */
const LEGACY_PASSPHRASE_STORAGE_KEY = "wm:private-font-passphrase";

function readConfiguredBase(): string {
    try {
        return (import.meta.env.VITE_PRIVATE_FONT_API_BASE ?? "").trim().replace(/\/+$/, "");
    } catch {
        return "";
    }
}

export function getPrivateFontApiBase(): string {
    return readConfiguredBase();
}

/** True when the extended (R2-hosted) font service is configured for this build. */
export function isPrivateFontServiceConfigured(): boolean {
    return Boolean(getPrivateFontApiBase());
}

export function clearLegacyPrivateFontPassphrase(): void {
    try {
        if (typeof window !== "undefined" && window.localStorage) {
            window.localStorage.removeItem(LEGACY_PASSPHRASE_STORAGE_KEY);
        }
    } catch {
        // Storage may be unavailable in private browsing or Node tests.
    }
}

export function isPrivateFontUrl(url: string, baseOverride?: string): boolean {
    const base = (baseOverride ?? getPrivateFontApiBase()).trim().replace(/\/+$/, "");
    if (!base || !url) return false;
    try {
        return new URL(url).origin === new URL(base).origin;
    } catch {
        return false;
    }
}

function resolveAgainstBase(pathOrUrl: string | undefined, base: string): string | undefined {
    if (!pathOrUrl) return undefined;
    if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
    return `${base}/${pathOrUrl.replace(/^\/+/, "")}`;
}

/** Fetch the extended font catalog hosted on R2. No passphrase is required. */
export async function fetchPrivateFontCatalog(baseOverride?: string): Promise<WatermarkFont[]> {
    const base = (baseOverride ?? getPrivateFontApiBase()).trim().replace(/\/+$/, "");
    if (!base) throw new Error("未配置扩展字库服务地址");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`${base}/catalog.json`, {
            signal: controller.signal,
            cache: "no-cache",
        });
        if (!response.ok) {
            throw new Error(`扩展字库服务返回 ${response.status}`);
        }
        const items = (await response.json()) as WatermarkFont[];
        if (!Array.isArray(items) || !items.length) {
            throw new Error("扩展字库清单为空");
        }
        return items.map((item) => ({
            ...item,
            private: true,
            cssUrl: resolveAgainstBase(item.cssUrl, base),
            metadataUrl: resolveAgainstBase(item.metadataUrl, base),
            previewUrl: resolveAgainstBase(item.previewUrl ?? `/previews/preview-${item.id}.png`, base),
        }));
    } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
            throw new Error("扩展字库连接超时，请稍后重试");
        }
        throw error;
    } finally {
        clearTimeout(timer);
    }
}
