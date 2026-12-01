const EXTERNAL_OR_INLINE_URL = /^(?:https?:|data:|blob:)/i;

export interface AssetUrlOptions {
    cdnBase?: string;
    appBase?: string;
}

function readViteAssetEnv(): AssetUrlOptions {
    try {
        return {
            cdnBase: import.meta.env.VITE_ASSET_CDN_BASE,
            appBase: import.meta.env.BASE_URL,
        };
    } catch {
        return {};
    }
}

export function normalizeAssetCdnBase(raw?: string): string {
    const trimmed = (raw ?? "").trim();
    if (!trimmed) return "";
    return trimmed.replace(/\/+$/, "");
}

function normalizeAppBase(raw?: string): string {
    const trimmed = (raw ?? "/").trim();
    if (!trimmed || trimmed === "/") return "/";
    const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
    return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

export function getAssetCdnBase(): string {
    return normalizeAssetCdnBase(readViteAssetEnv().cdnBase);
}

/**
 * Resolve a large static asset path (song-paintings thumbnails, face ONNX/TFJS
 * models, or 3D river scenes) against VITE_ASSET_CDN_BASE when configured, or
 * transparently fall back to the local app base path.
 */
export function resolveExternalAssetUrl(assetPath: string, options: AssetUrlOptions = {}): string {
    const trimmed = assetPath.trim();
    if (!trimmed || EXTERNAL_OR_INLINE_URL.test(trimmed)) return trimmed;

    const env = options.cdnBase === undefined || options.appBase === undefined ? readViteAssetEnv() : {};
    const normalizedPath = trimmed.replace(/^\/+/, "");
    const cdnBase = normalizeAssetCdnBase(options.cdnBase ?? env.cdnBase);
    if (cdnBase) {
        return `${cdnBase}/${normalizedPath}`;
    }

    const appBase = normalizeAppBase(options.appBase ?? env.appBase);
    return `${appBase}${normalizedPath}`;
}

/**
 * Resolve an external asset into an absolute URL suitable for Web Worker
 * fetch() and Cache Storage keys.
 */
export function resolveWorkerAssetUrl(
    assetPath: string,
    origin: string,
    options: AssetUrlOptions = {},
): string {
    const resolved = resolveExternalAssetUrl(assetPath, options);
    if (EXTERNAL_OR_INLINE_URL.test(resolved)) return resolved;
    return new URL(resolved, origin).href;
}
