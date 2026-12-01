const CACHE = 'mytools-ocr-offline-v2';
export async function prepareOffline(progress: (message: string) => void, signal?: AbortSignal): Promise<void> {
    if (!import.meta.env.PROD) throw new Error('开发预览不提供离线副本；发布版可保存完整离线包。');
    if (!('serviceWorker' in navigator) || !('caches' in window)) throw new Error('当前浏览器无法保存离线副本。');
    const assertActive = () => {
        if (signal?.aborted) {
            const err = new Error('离线准备已取消');
            err.name = 'AbortError';
            throw err;
        }
    };
    assertActive();
    const existing = await navigator.serviceWorker.getRegistration('/ocr');
    const registration = existing && new URL(existing.scope).pathname === '/ocr' ? existing : await navigator.serviceWorker.register('/ocr-offline-sw.js', { scope: '/ocr', updateViaCache: 'none' });
    if (navigator.onLine && existing) await registration.update().catch(() => {});
    const worker = registration.installing || registration.waiting || registration.active;
    if (worker && worker.state !== 'activated') await new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            const err = new Error('离线准备已取消');
            err.name = 'AbortError';
            reject(err);
            return;
        }
        const onAbort = () => {
            const err = new Error('离线准备已取消');
            err.name = 'AbortError';
            reject(err);
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        worker.addEventListener('statechange', () => {
            if (worker.state === 'activated') {
                signal?.removeEventListener('abort', onAbort);
                resolve();
            }
            if (worker.state === 'redundant') {
                signal?.removeEventListener('abort', onAbort);
                reject(new Error('离线服务初始化失败。'));
            }
        });
    });
    assertActive();
    const cache = await caches.open(CACHE);
    let networkAvailable = navigator.onLine;
    const fresh = (url: string) => fetch(`${url}?ocr-refresh=${Date.now()}`, { cache: 'no-store', signal, headers: url === '/ocr' ? { Accept: 'text/html' } : undefined });
    async function jsonList(url: string): Promise<string[]> {
        assertActive();
        let response: Response | undefined;
        if (networkAvailable) {
            try { response = await fresh(url); if (!response.ok) throw new Error('unavailable'); }
            catch (err) {
                if (signal?.aborted) throw err;
                networkAvailable = false;
                response = await cache.match(url);
            }
        } else response = await cache.match(url);
        if (!response?.ok) throw new Error('离线包尚未下载完整，请联网后重试。');
        const value: unknown = await response.json();
        if (!Array.isArray(value) || value.some(path => typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//'))) throw new Error('离线资源清单无效。');
        return value;
    }
    const files = [...new Set(['/ocr', '/ocr-offline-manifest.json', '/ocr/assets/files.json', ...await jsonList('/ocr-offline-manifest.json'), ...await jsonList('/ocr/assets/files.json')])];
    for (let i = 0; i < files.length; i++) {
        assertActive();
        progress(`正在保存离线资源 ${i + 1}/${files.length}`);
        const file = files[i];
        const cached = await cache.match(file);
        const mutable = ['/ocr', '/ocr-offline-manifest.json', '/ocr/assets/files.json'].includes(file);
        if (cached?.ok && (!mutable || !networkAvailable)) continue;
        const response = mutable ? await fresh(file) : await fetch(file, { cache: 'no-cache', signal });
        if (!response.ok || (file !== '/ocr' && response.headers.get('content-type')?.includes('text/html'))) throw new Error('离线资源下载失败，请联网后重试。');
        await cache.put(file, response);
    }
    for (const file of files) if (!(await cache.match(file))?.ok) throw new Error('离线包未完整保存，请检查浏览器存储空间。');
    // Prune stale hashed JS/CSS or removed assets from previous deployments.
    const allowedPaths = new Set(files);
    const existingKeys = await cache.keys();
    await Promise.all(
        existingKeys
            .filter(request => !allowedPaths.has(new URL(request.url).pathname))
            .map(request => cache.delete(request))
    );
    // Persistence is best effort; private mode and OS storage eviction can still remove a cache.
    void navigator.storage?.persist?.().catch(() => false);
}
