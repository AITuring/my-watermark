import { useCallback, useEffect, useState } from "react";
import type { RelicCatalog } from "./types";

const CATALOG_URL = `${import.meta.env.BASE_URL}relics/catalog.json`;

let cachedCatalog: RelicCatalog | null = null;
let inflightRequest: Promise<RelicCatalog> | null = null;

async function fetchRelicCatalog(force = false): Promise<RelicCatalog> {
    if (!force && cachedCatalog) return cachedCatalog;
    if (!force && inflightRequest) return inflightRequest;

    inflightRequest = fetch(CATALOG_URL, { headers: { Accept: "application/json" } })
        .then(async (res) => {
            if (!res.ok) {
                throw new Error(`图录数据加载失败（HTTP ${res.status}）`);
            }
            const data = (await res.json()) as RelicCatalog;
            if (!data || !Array.isArray(data.entries)) {
                throw new Error("图录数据格式异常");
            }
            cachedCatalog = data;
            return data;
        })
        .finally(() => {
            inflightRequest = null;
        });

    return inflightRequest;
}

export function useRelicsCatalog() {
    const [catalog, setCatalog] = useState<RelicCatalog | null>(() => cachedCatalog);
    const [loading, setLoading] = useState<boolean>(() => !cachedCatalog);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async (force = false) => {
        setLoading(true);
        setError(null);
        try {
            const data = await fetchRelicCatalog(force);
            setCatalog(data);
        } catch (err) {
            setError(err instanceof Error ? err.message : "无法读取图录数据");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!cachedCatalog) {
            void load(false);
        }
    }, [load]);

    return {
        catalog,
        loading,
        error,
        reload: () => void load(true),
    };
}
