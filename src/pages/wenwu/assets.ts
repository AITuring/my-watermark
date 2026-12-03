import historyIcon from "@/assets/history/thumbnails/split_002.webp?url";
import { resolveExternalAssetUrl } from "@/utils/asset-url";

export { historyIcon };

export const historyImages = Object.values(
    import.meta.glob("@/assets/history/thumbnails/split_*.webp", { eager: true, query: "?url", import: "default" })
) as string[];

export const wenwuTypeIcons = Object.fromEntries(
    Object.entries(
        import.meta.glob("@/assets/wenwu-type/thumbnails/*.webp", { eager: true, query: "?url", import: "default" })
    ).map(([path, url]) => [
        (path.split("/").pop() || "").replace(".webp", ""),
        url as string,
    ])
) as Record<string, string>;

export const eraIcons = Object.fromEntries(
    Object.entries(
        import.meta.glob("@/assets/era/thumbnails/*.webp", { eager: true, query: "?url", import: "default" })
    ).map(([path, url]) => [
        (path.split("/").pop() || "").replace(".webp", ""),
        url as string,
    ])
) as Record<string, string>;

export const resolveArtifactImageUrl = (imagePath?: string) => {
    const fileName = imagePath?.split("/").pop();

    if (!fileName) return undefined;

    return resolveExternalAssetUrl(`wenwu/artifacts/${encodeURIComponent(fileName)}`);
};

export const resolveArtifactThumbnailUrl = (thumbnailFile?: string) => {
    if (!thumbnailFile) return undefined;

    return resolveExternalAssetUrl(`wenwu/thumbnails/${encodeURIComponent(thumbnailFile)}`);
};
