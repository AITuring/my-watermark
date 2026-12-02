import { useCallback, useMemo, useState } from "react";
import {
    CHECKLIST_STORAGE_KEY,
    LEGACY_FAVORITES_STORAGE_KEY,
    createChecklistBackup,
    parseChecklistBackup,
} from "./model";
import type { ExhibitionChecklistState, ExhibitionItem } from "./types";

function readInitialChecklist(): ExhibitionChecklistState {
    if (typeof window === "undefined") return { wishlist: [], visited: [] };
    try {
        const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as Partial<ExhibitionChecklistState>;
            const visited = Array.isArray(parsed.visited) ? parsed.visited.filter((x): x is string => typeof x === "string") : [];
            const visitedSet = new Set(visited);
            const wishlist = Array.isArray(parsed.wishlist)
                ? parsed.wishlist.filter((x): x is string => typeof x === "string" && !visitedSet.has(x))
                : [];
            return { wishlist, visited };
        }
        // Migrate legacy favorites seamlessly so existing users keep their saved exhibitions
        const legacy = window.localStorage.getItem(LEGACY_FAVORITES_STORAGE_KEY);
        if (legacy) {
            const ids = JSON.parse(legacy);
            if (Array.isArray(ids)) {
                const wishlist = [...new Set(ids.filter((x): x is string => typeof x === "string" && x.trim().length > 0))];
                const migrated: ExhibitionChecklistState = { wishlist, visited: [] };
                window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(migrated));
                return migrated;
            }
        }
    } catch {
        // Ignore storage errors
    }
    return { wishlist: [], visited: [] };
}

function persistChecklist(state: ExhibitionChecklistState) {
    try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Ignore storage quota errors
    }
}

export function useExhibitionChecklist(allLoadedEvents: ExhibitionItem[]) {
    const [state, setState] = useState<ExhibitionChecklistState>(readInitialChecklist);

    const updateState = useCallback((updater: (prev: ExhibitionChecklistState) => ExhibitionChecklistState) => {
        setState((prev) => {
            const next = updater(prev);
            persistChecklist(next);
            return next;
        });
    }, []);

    const toggleWish = useCallback(
        (eventId: string) => {
            updateState((prev) => {
                const inWish = prev.wishlist.includes(eventId);
                if (inWish) {
                    return { ...prev, wishlist: prev.wishlist.filter((id) => id !== eventId) };
                }
                return {
                    wishlist: [eventId, ...prev.wishlist],
                    visited: prev.visited.filter((id) => id !== eventId),
                };
            });
        },
        [updateState],
    );

    const toggleVisited = useCallback(
        (eventId: string) => {
            updateState((prev) => {
                const inVisited = prev.visited.includes(eventId);
                if (inVisited) {
                    return { ...prev, visited: prev.visited.filter((id) => id !== eventId) };
                }
                return {
                    wishlist: prev.wishlist.filter((id) => id !== eventId),
                    visited: [eventId, ...prev.visited],
                };
            });
        },
        [updateState],
    );

    const addManyWish = useCallback(
        (eventIds: string[]) => {
            if (!eventIds.length) return;
            updateState((prev) => {
                const visitedSetLocal = new Set(prev.visited);
                const existingWish = new Set(prev.wishlist);
                const additions = eventIds.filter((id) => !visitedSetLocal.has(id) && !existingWish.has(id));
                if (!additions.length) return prev;
                return {
                    ...prev,
                    wishlist: [...additions, ...prev.wishlist],
                };
            });
        },
        [updateState],
    );

    const clearWishlist = useCallback(() => {
        updateState((prev) => ({ ...prev, wishlist: [] }));
    }, [updateState]);

    const mergeBackupText = useCallback(
        (rawText: string) => {
            const incoming = parseChecklistBackup(rawText);
            updateState((prev) => {
                const visited = [...new Set([...incoming.visited, ...prev.visited])];
                const visitedSet = new Set(visited);
                const wishlist = [...new Set([...incoming.wishlist, ...prev.wishlist])].filter((id) => !visitedSet.has(id));
                return { wishlist, visited };
            });
            return {
                wishCount: incoming.wishlist.length,
                visitedCount: incoming.visited.length,
            };
        },
        [updateState],
    );

    const exportBackupJson = useCallback(() => {
        const payload = createChecklistBackup(state);
        const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], {
            type: "application/json;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `临展雷达清单-${new Date().toISOString().slice(0, 10)}.json`;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, [state]);

    const eventMap = useMemo(() => {
        const map = new Map<string, ExhibitionItem>();
        for (const event of allLoadedEvents) {
            map.set(event.id, event);
        }
        return map;
    }, [allLoadedEvents]);

    const wishlistSet = useMemo(() => new Set(state.wishlist), [state.wishlist]);
    const visitedSet = useMemo(() => new Set(state.visited), [state.visited]);

    const wishlistEvents = useMemo(
        () => state.wishlist.map((id) => eventMap.get(id)).filter((item): item is ExhibitionItem => Boolean(item)),
        [eventMap, state.wishlist],
    );

    const visitedEvents = useMemo(
        () => state.visited.map((id) => eventMap.get(id)).filter((item): item is ExhibitionItem => Boolean(item)),
        [eventMap, state.visited],
    );

    const hasUnresolvedSavedIds = useMemo(() => {
        return [...state.wishlist, ...state.visited].some((id) => !eventMap.has(id));
    }, [eventMap, state.visited, state.wishlist]);

    return {
        wishlistIds: state.wishlist,
        visitedIds: state.visited,
        wishlistSet,
        visitedSet,
        wishlistEvents,
        visitedEvents,
        hasUnresolvedSavedIds,
        toggleWish,
        addManyWish,
        toggleVisited,
        clearWishlist,
        mergeBackupText,
        exportBackupJson,
    };
}
