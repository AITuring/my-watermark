import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
    ActiveExhibitionsPayload,
    ArchiveExhibitionsPayload,
    ExhibitionItem,
} from "./types";

const ACTIVE_JSON_URL = `${import.meta.env.BASE_URL}museum-events/exhibitions_active.json`;
const ARCHIVE_JSON_URL = `${import.meta.env.BASE_URL}museum-events/exhibitions_archive.json`;

export function useMuseumEventsData() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [activePayload, setActivePayload] = useState<ActiveExhibitionsPayload | null>(null);

    const [archiveLoading, setArchiveLoading] = useState(false);
    const [archiveLoaded, setArchiveLoaded] = useState(false);
    const [archiveError, setArchiveError] = useState("");
    const [archiveEvents, setArchiveEvents] = useState<ExhibitionItem[]>([]);
    const archiveInFlightRef = useRef<Promise<void> | null>(null);

    const loadActive = useCallback(async (signal?: AbortSignal) => {
        setLoading(true);
        setError("");
        try {
            const resp = await fetch(ACTIVE_JSON_URL, { signal });
            if (!resp.ok) {
                throw new Error(`展讯加载失败（${resp.status}）`);
            }
            const json = (await resp.json()) as ActiveExhibitionsPayload;
            if (!json || !Array.isArray(json.events)) {
                throw new Error("展讯数据格式异常");
            }
            setActivePayload(json);
        } catch (err) {
            if (signal?.aborted) return;
            setError(err instanceof Error ? err.message : "无法读取展讯数据，请稍后重试");
        } finally {
            if (!signal?.aborted) setLoading(false);
        }
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        void loadActive(controller.signal);
        return () => controller.abort();
    }, [loadActive]);

    const ensureArchiveLoaded = useCallback(async () => {
        if (archiveLoaded || archiveInFlightRef.current) {
            return archiveInFlightRef.current ?? Promise.resolve();
        }
        const task = (async () => {
            setArchiveLoading(true);
            setArchiveError("");
            try {
                const resp = await fetch(ARCHIVE_JSON_URL);
                if (!resp.ok) {
                    throw new Error(`往期归档加载失败（${resp.status}）`);
                }
                const json = (await resp.json()) as ArchiveExhibitionsPayload;
                if (!json || !Array.isArray(json.events)) {
                    throw new Error("往期归档格式异常");
                }
                setArchiveEvents(json.events);
                setArchiveLoaded(true);
            } catch (err) {
                setArchiveError(err instanceof Error ? err.message : "往期归档暂时无法读取");
            } finally {
                setArchiveLoading(false);
                archiveInFlightRef.current = null;
            }
        })();
        archiveInFlightRef.current = task;
        return task;
    }, [archiveLoaded]);

    const activeEvents = useMemo(() => activePayload?.events ?? [], [activePayload]);

    const allLoadedEvents = useMemo(() => {
        if (!archiveEvents.length) return activeEvents;
        const seen = new Set(activeEvents.map((e) => e.id));
        const merged = [...activeEvents];
        for (const item of archiveEvents) {
            if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
            }
        }
        return merged;
    }, [activeEvents, archiveEvents]);

    return {
        loading,
        error,
        reload: () => void loadActive(),
        lastRefresh: activePayload?.last_refresh ?? "",
        totalArchiveCount: activePayload?.total_archive ?? archiveEvents.length,
        activeEvents,
        archiveEvents,
        allLoadedEvents,
        archiveLoading,
        archiveLoaded,
        archiveError,
        ensureArchiveLoaded,
    };
}
