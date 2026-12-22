import type { ImageType } from "@/types";

export function resolveTargetImages(
    images: ImageType[],
    selectedIds: ReadonlySet<string>,
    currentImg: ImageType | null
): ImageType[] {
    if (selectedIds.size > 0) {
        const matched = images.filter((img) => selectedIds.has(img.id));
        if (matched.length > 0) return matched;
    }
    return currentImg ? [currentImg] : [];
}

export function toggleImageSelection(
    images: ImageType[],
    previous: ReadonlySet<string>,
    targetId: string,
    anchorId: string | null,
    options?: { shiftKey?: boolean }
): Set<string> {
    if (options?.shiftKey && anchorId) {
        const anchorIndex = images.findIndex((img) => img.id === anchorId);
        const targetIndex = images.findIndex((img) => img.id === targetId);
        if (anchorIndex !== -1 && targetIndex !== -1) {
            const next = new Set(previous);
            const [start, end] = anchorIndex <= targetIndex
                ? [anchorIndex, targetIndex]
                : [targetIndex, anchorIndex];
            for (let i = start; i <= end; i += 1) {
                next.add(images[i].id);
            }
            return next;
        }
    }

    const next = new Set(previous);
    if (next.has(targetId)) {
        if (next.size > 1) {
            next.delete(targetId);
        }
    } else {
        next.add(targetId);
    }
    return next;
}

export function reconcileSelectionAfterDelete(
    remaining: ImageType[],
    previous: ReadonlySet<string>,
    deletedId: string,
    nextCurrentId: string | null
): Set<string> {
    if (remaining.length === 0) return new Set();
    const validIds = new Set(remaining.map((img) => img.id));
    const next = new Set<string>();
    previous.forEach((id) => {
        if (id !== deletedId && validIds.has(id)) next.add(id);
    });
    if (next.size === 0) {
        const fallback = nextCurrentId && validIds.has(nextCurrentId)
            ? nextCurrentId
            : remaining[0].id;
        next.add(fallback);
    }
    return next;
}
