import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const RECOVERABLE_DYNAMIC_IMPORT_PATTERNS = [
    /Failed to fetch dynamically imported module/i,
    /Importing a module script failed/i,
    /error loading dynamically imported module/i,
    /Expected a JavaScript-or-Wasm module script/i,
    /MIME type of ["']text\/html["']/i,
    /ChunkLoadError/i,
    /Loading chunk [\d]+ failed/i,
    /Unable to preload CSS/i,
];

const DEFAULT_RETRY_COUNT = 1;
const DEFAULT_RETRY_DELAY_MS = 300;

const isStylesheetPreloadError = (error: unknown) =>
    /Unable to preload CSS/i.test(error instanceof Error ? error.message : String(error));

// Vite marks a stylesheet as seen before its request succeeds. Retrying that
// import can therefore resolve without CSS. Remember failures (also shared CSS
// from speculative imports), then recover on the next real navigation only.
let failedStylesheetPreload: unknown;
if (typeof window !== "undefined") {
    window.addEventListener("vite:preloadError", (event: Event & { payload?: unknown }) => {
        if (isStylesheetPreloadError(event.payload)) failedStylesheetPreload = event.payload;
    });
}

export function isRecoverableDynamicImportError(error: unknown): boolean {
    const message =
        error instanceof Error
            ? `${error.name} ${error.message}`
            : String(error ?? "");

    return RECOVERABLE_DYNAMIC_IMPORT_PATTERNS.some((pattern) =>
        pattern.test(message)
    );
}

const GLOBAL_RELOAD_FLAG_KEY = getReloadFlagKey("global");
const PRESERVED_OFFLINE_CACHES = [
    /^mytools-ocr-offline-/i,
    /^people-sort-onnx-/i,
];

function readSessionFlag(key: string): string | null {
    try {
        return sessionStorage.getItem(key);
    } catch {
        return null;
    }
}

function writeSessionFlag(key: string, value: string): boolean {
    try {
        sessionStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

function clearSessionFlag(key: string): void {
    try {
        sessionStorage.removeItem(key);
    } catch {
        // Storage may be unavailable in restricted contexts.
    }
}

function isPreservedOfflineCache(cacheName: string): boolean {
    return PRESERVED_OFFLINE_CACHES.some((pattern) => pattern.test(cacheName));
}

function isScopedOcrWorker(registration: ServiceWorkerRegistration): boolean {
    return typeof registration.scope === "string" && /\/ocr\/?$/i.test(registration.scope);
}

async function clearStaleApplicationState(): Promise<void> {
    try {
        if ("serviceWorker" in navigator) {
            const registrations = await navigator.serviceWorker.getRegistrations();
            await Promise.all(
                registrations
                    .filter((registration) => !isScopedOcrWorker(registration))
                    .map((registration) => registration.unregister())
            );
        }
        if ("caches" in window) {
            const cacheNames = await caches.keys();
            await Promise.all(
                cacheNames
                    .filter((cacheName) => !isPreservedOfflineCache(cacheName))
                    .map((cacheName) => caches.delete(cacheName))
            );
        }
    } catch (error) {
        console.warn("清理旧页面资源失败，将继续刷新页面", error);
    }
}

export async function recoverFromStaleDeployment(force = false): Promise<boolean> {
    if (!force) {
        if (readSessionFlag(GLOBAL_RELOAD_FLAG_KEY) === "1") {
            return false;
        }
        // Without a reload marker, a browser that denies storage could loop.
        if (!writeSessionFlag(GLOBAL_RELOAD_FLAG_KEY, "1")) {
            return false;
        }
    } else {
        writeSessionFlag(GLOBAL_RELOAD_FLAG_KEY, "1");
    }

    await clearStaleApplicationState();
    window.location.reload();
    return true;
}

function getReloadFlagKey(key: string): string {
    return `dynamic-import-reload:${key}`;
}

async function wait(ms: number): Promise<void> {
    await new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function importWithRecovery<T>(
    importer: () => Promise<T>,
    key: string,
    retryCount = DEFAULT_RETRY_COUNT
): Promise<T> {
    let lastError: unknown;

    for (let attempt = 0; attempt <= retryCount; attempt += 1) {
        try {
            if (failedStylesheetPreload) throw failedStylesheetPreload;
            const module = await importer();
            if (failedStylesheetPreload) throw failedStylesheetPreload;
            clearSessionFlag(getReloadFlagKey(key));
            clearSessionFlag(GLOBAL_RELOAD_FLAG_KEY);
            return module;
        } catch (error) {
            lastError = error;

            const isLastAttempt = attempt === retryCount;
            if (!isRecoverableDynamicImportError(error) || isStylesheetPreloadError(error) || isLastAttempt) {
                break;
            }

            await wait(DEFAULT_RETRY_DELAY_MS);
        }
    }

    if (!isRecoverableDynamicImportError(lastError)) {
        throw lastError;
    }

    const reloadFlagKey = getReloadFlagKey(key);
    const hasReloaded = readSessionFlag(reloadFlagKey) === "1" ||
        readSessionFlag(GLOBAL_RELOAD_FLAG_KEY) === "1";
    if (!hasReloaded && writeSessionFlag(reloadFlagKey, "1")) {
        const reloaded = await recoverFromStaleDeployment();
        if (reloaded) {
            return new Promise<T>(() => {});
        }
    }

    // CSS remains poisoned for this document; changing routes must not start a
    // new automatic reload loop after recovery has already failed once.
    if (!isStylesheetPreloadError(lastError)) {
        clearSessionFlag(reloadFlagKey);
        clearSessionFlag(GLOBAL_RELOAD_FLAG_KEY);
    }
    throw lastError;
}

export function lazyWithImportRecovery<T extends ComponentType<object>>(
    importer: () => Promise<{ default: T }>,
    key: string
): LazyExoticComponent<T> {
    return lazy(() => importWithRecovery(importer, key));
}
