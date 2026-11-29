/* OCR has its own scope and complete offline package; no user images are cached. */
const CACHE = 'mytools-ocr-offline-v1';
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
    event.respondWith((async () => {
        const cached = await (await caches.open(CACHE)).match(event.request, { ignoreSearch: event.request.mode === 'navigate', ignoreVary: true });
        if (event.request.mode === 'navigate') {
            try { const response = await fetch(event.request); if (response.ok) return response; } catch { /* Use the complete saved page below. */ }
        }
        if (cached) return cached;
        return fetch(event.request);
    })());
});
