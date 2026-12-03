import { useCallback, useEffect, useState } from "react";
import {
    parseWenwuProgress,
    serializeWenwuProgress,
    WENWU_PROGRESS_STORAGE_KEY,
    type WenwuProgressState,
} from "./model";

const EMPTY_PROGRESS: WenwuProgressState = {
    seenIds: new Set(),
    wishlistIds: new Set(),
};

function readLocalProgress(): WenwuProgressState {
    if (typeof window === "undefined") return EMPTY_PROGRESS;
    try {
        const raw = window.localStorage.getItem(WENWU_PROGRESS_STORAGE_KEY);
        if (!raw) return EMPTY_PROGRESS;
        return parseWenwuProgress(raw);
    } catch {
        return EMPTY_PROGRESS;
    }
}

function writeLocalProgress(state: WenwuProgressState): void {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(
            WENWU_PROGRESS_STORAGE_KEY,
            serializeWenwuProgress(state)
        );
    } catch {
        // Ignore storage quota or private-mode errors gracefully
    }
}

export function useWenwuProgress() {
    const [progress, setProgress] = useState<WenwuProgressState>(() => readLocalProgress());

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key !== WENWU_PROGRESS_STORAGE_KEY) return;
            setProgress(readLocalProgress());
        };
        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
    }, []);

    const updateProgress = useCallback(
        (updater: (prev: WenwuProgressState) => WenwuProgressState) => {
            setProgress((prev) => {
                const next = updater(prev);
                writeLocalProgress(next);
                return next;
            });
        },
        []
    );

    const toggleSeen = useCallback(
        (id: number) => {
            updateProgress((prev) => {
                const seenIds = new Set(prev.seenIds);
                const wishlistIds = new Set(prev.wishlistIds);
                if (seenIds.has(id)) {
                    seenIds.delete(id);
                } else {
                    seenIds.add(id);
                    // Once seen in person, gently clear from wishlist
                    wishlistIds.delete(id);
                }
                return { seenIds, wishlistIds };
            });
        },
        [updateProgress]
    );

    const toggleWishlist = useCallback(
        (id: number) => {
            updateProgress((prev) => {
                const seenIds = new Set(prev.seenIds);
                const wishlistIds = new Set(prev.wishlistIds);
                if (wishlistIds.has(id)) {
                    wishlistIds.delete(id);
                } else {
                    wishlistIds.add(id);
                }
                return { seenIds, wishlistIds };
            });
        },
        [updateProgress]
    );

    const mergeImportedProgress = useCallback(
        (imported: WenwuProgressState) => {
            updateProgress((prev) => {
                const seenIds = new Set(prev.seenIds);
                const wishlistIds = new Set(prev.wishlistIds);
                imported.seenIds.forEach((id) => seenIds.add(id));
                imported.wishlistIds.forEach((id) => {
                    if (!seenIds.has(id)) wishlistIds.add(id);
                });
                return { seenIds, wishlistIds };
            });
        },
        [updateProgress]
    );

    const clearAllProgress = useCallback(() => {
        updateProgress(() => ({ seenIds: new Set(), wishlistIds: new Set() }));
    }, [updateProgress]);

    return {
        progress,
        toggleSeen,
        toggleWishlist,
        mergeImportedProgress,
        clearAllProgress,
    };
}
