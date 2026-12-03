import type { WatermarkFont } from "./registry";

const PASSPHRASE_STORAGE_KEY = "wm:private-font-passphrase";
export const PRIVATE_FONT_SUBSET_CACHE = "watermark-private-font-subsets-v1";
const PRIVATE_FONT_PREVIEW_CACHE = "watermark-private-font-previews-v1";

let activePassphrase = "";
const previewBlobUrls = new Map<string, string>();
const previewInFlight = new Map<string, Promise<string>>();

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

export function isPrivateFontServiceConfigured(): boolean {
    return Boolean(getPrivateFontApiBase());
}

export function getStoredPrivateFontPassphrase(): string {
    if (activePassphrase) return activePassphrase;
    try {
        if (typeof window !== "undefined" && window.localStorage) {
            const saved = (window.localStorage.getItem(PASSPHRASE_STORAGE_KEY) || "").trim();
            if (saved) activePassphrase = saved;
            return saved;
        }
    } catch {
        // Storage may be unavailable in private browsing or Node tests.
    }
    return "";
}

export function setStoredPrivateFontPassphrase(passphrase: string): void {
    const trimmed = passphrase.trim();
    activePassphrase = trimmed;
    try {
        if (typeof window !== "undefined" && window.localStorage) {
            if (trimmed) window.localStorage.setItem(PASSPHRASE_STORAGE_KEY, trimmed);
            else window.localStorage.removeItem(PASSPHRASE_STORAGE_KEY);
        }
    } catch {
        // Keep in-memory passphrase even if storage writes are blocked.
    }
}

export function clearStoredPrivateFontPassphrase(): void {
    activePassphrase = "";
    try {
        if (typeof window !== "undefined" && window.localStorage) {
            window.localStorage.removeItem(PASSPHRASE_STORAGE_KEY);
        }
    } catch {
        // Ignore storage restrictions.
    }
}

export function isPrivateFontUrl(url: string, baseOverride?: string): boolean {
    const base = (baseOverride ?? getPrivateFontApiBase()).trim().replace(/\/+$/, "");
    if (!base || !url) return false;
    try {
        const targetOrigin = new URL(url).origin;
        const privateOrigin = new URL(base).origin;
        return targetOrigin === privateOrigin;
    } catch {
        return false;
    }
}

export function getPrivateFontHeaders(url: string, baseOverride?: string): Record<string, string> | undefined {
    const passphrase = getStoredPrivateFontPassphrase();
    if (!passphrase || !isPrivateFontUrl(url, baseOverride)) return undefined;
    return { Authorization: `Bearer ${passphrase}` };
}

function resolveAgainstBase(pathOrUrl: string | undefined, base: string): string | undefined {
    if (!pathOrUrl) return undefined;
    if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
    return `${base}/${pathOrUrl.replace(/^\/+/, "")}`;
}

export async function fetchPrivateFontCatalog(
    passphrase: string,
    baseOverride?: string,
): Promise<WatermarkFont[]> {
    const base = (baseOverride ?? getPrivateFontApiBase()).trim().replace(/\/+$/, "");
    if (!base) throw new Error("未配置私有字库服务地址");
    const token = passphrase.trim();
    if (!token) throw new Error("请输入私有字库口令");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
        const response = await fetch(`${base}/catalog.json`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
            cache: "no-store",
        });
        if (response.status === 401 || response.status === 403) {
            throw new Error("口令不正确，请检查后重试");
        }
        if (!response.ok) {
            throw new Error(`私有字库服务返回 ${response.status}`);
        }
        const items = (await response.json()) as WatermarkFont[];
        if (!Array.isArray(items) || !items.length) {
            throw new Error("私有字库清单为空");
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
            throw new Error("私有字库连接超时，请稍后重试");
        }
        throw error;
    } finally {
        clearTimeout(timer);
    }
}

export async function loadPrivatePreviewObjectUrl(previewUrl: string): Promise<string> {
    const cachedBlob = previewBlobUrls.get(previewUrl);
    if (cachedBlob) return cachedBlob;

    let pending = previewInFlight.get(previewUrl);
    if (!pending) {
        pending = (async () => {
            const headers = getPrivateFontHeaders(previewUrl);
            if (!headers) throw new Error("私有字库未解锁");

            let cache: Cache | undefined;
            try {
                if (typeof caches !== "undefined") {
                    cache = await caches.open(PRIVATE_FONT_PREVIEW_CACHE);
                    const saved = await cache.match(previewUrl);
                    if (saved) {
                        const blob = await saved.blob();
                        const objectUrl = URL.createObjectURL(blob);
                        previewBlobUrls.set(previewUrl, objectUrl);
                        return objectUrl;
                    }
                }
            } catch {
                // Ignore Cache Storage restrictions.
            }

            const response = await fetch(previewUrl, { headers });
            if (!response.ok) throw new Error(`预览图加载失败 (${response.status})`);
            const bytes = await response.arrayBuffer();
            if (cache) {
                void cache.put(previewUrl, new Response(bytes, { headers: { "Content-Type": "image/png" } })).catch(() => {});
            }
            const objectUrl = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
            previewBlobUrls.set(previewUrl, objectUrl);
            return objectUrl;
        })().finally(() => {
            previewInFlight.delete(previewUrl);
        });
        previewInFlight.set(previewUrl, pending);
    }
    return pending;
}

export async function clearPrivateFontCaches(): Promise<void> {
    for (const url of previewBlobUrls.values()) {
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }
    previewBlobUrls.clear();
    previewInFlight.clear();
    try {
        if (typeof caches !== "undefined") {
            await Promise.all([
                caches.delete(PRIVATE_FONT_SUBSET_CACHE).catch(() => false),
                caches.delete(PRIVATE_FONT_PREVIEW_CACHE).catch(() => false),
            ]);
        }
    } catch {
        // Ignore Cache Storage restrictions.
    }
}
