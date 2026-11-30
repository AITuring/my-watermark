import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/** Called inside RouteReady, so speculative preloads and failed routes are not counted. */
export function usePageOpen(path: string) {
    const location = useLocation();
    const recorded = useRef<string | null>(null);
    useEffect(() => {
        if (!import.meta.env.PROD || typeof window === 'undefined') return;
        const visit = `${location.key}:${path}`;
        if (recorded.current === visit) return;
        // Allow isolation guards to finish document navigation before recording.
        const timer = window.setTimeout(() => {
            recorded.current = visit;
            const eventId = crypto.randomUUID();
            const body = JSON.stringify({ path, eventId });
            // Statistics must never block opening a tool or surface an error there.
            void fetch('/api/usage', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body, keepalive: true,
            }).catch(() => {});
        }, 300);
        return () => window.clearTimeout(timer);
    }, [location.key, path]);
}
