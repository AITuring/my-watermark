import { useEffect, useState } from "react";

/** Keep the previous frame visible until its replacement is decoded. */
export function useStableWatermarkImage(url: string, scope = '') {
    const [image, setImage] = useState<{scope: string; element: HTMLImageElement}>();
    useEffect(() => {
        if (!url) { setImage(undefined); return; }
        let cancelled = false;
        const next = new Image();
        next.crossOrigin = "anonymous";
        next.onload = async () => {
            try { await next.decode(); } catch { /* onload already succeeded */ }
            if (!cancelled) setImage({scope, element: next});
        };
        next.src = url;
        return () => { cancelled = true; next.onload = null; };
    }, [url, scope]);
    return url && image?.scope === scope ? image.element : undefined;
}
