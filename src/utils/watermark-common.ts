export function debounce<TArgs extends unknown[]>(
    func: (...args: TArgs) => void,
    wait: number
) {
    let timeout: number | undefined;

    return function executedFunction(...args: TArgs) {
        const later = () => {
            if (timeout !== undefined) {
                window.clearTimeout(timeout);
            }
            func(...args);
        };

        if (timeout !== undefined) {
            window.clearTimeout(timeout);
        }
        timeout = window.setTimeout(later, wait);
    };
}

interface ExtendedNavigator extends Navigator {
    deviceMemory?: number;
}

function getDevicePerformance(): { cores: number; memory: number } {
    const extendedNavigator = navigator as ExtendedNavigator;
    const cores = navigator.hardwareConcurrency || 4;
    const memory = extendedNavigator.deviceMemory || 4;
    return { cores, memory };
}

export function adjustBatchSizeAndConcurrency(
    images: { file: File; width?: number; height?: number }[]
): {
    batchSize: number;
    globalConcurrency: number;
} {
    const { cores, memory } = getDevicePerformance();
    const totalSize = images.reduce((sum, img) => sum + img.file.size, 0);
    const avgSize = images.length > 0 ? totalSize / images.length / 1024 / 1024 : 0;
    const maxFileSizeMB = images.reduce((max, img) => Math.max(max, img.file.size / 1024 / 1024), 0);
    const maxPixels = images.reduce(
        (max, img) => Math.max(max, (img.width ?? 0) * (img.height ?? 0)),
        0
    );

    // Extreme-resolution or >100MB / >500MB total batches must process strictly
    // one image at a time to prevent concurrent canvas/decoder OOM crashes.
    if (maxPixels > 50_000_000 || maxFileSizeMB > 100 || totalSize > 500 * 1024 * 1024) {
        return { batchSize: 1, globalConcurrency: 1 };
    }

    if (maxPixels > 24_000_000 || maxFileSizeMB > 30 || avgSize > 20) {
        return {
            batchSize: Math.min(2, Math.max(1, Math.floor(cores / 2))),
            globalConcurrency: 2,
        };
    }

    const batchSize = Math.max(1, Math.min(Math.floor(cores / 2), 5));
    const globalConcurrency = Math.max(
        1,
        Math.min(Math.floor(memory * 2), 10)
    );

    if (avgSize > 5) {
        return {
            batchSize: Math.min(3, Math.max(1, batchSize - 1)),
            globalConcurrency: Math.min(4, Math.max(1, globalConcurrency - 2)),
        };
    }

    return { batchSize, globalConcurrency };
}
