// Minimal passive FLUX PWA Service Worker (installability support only).
// Never caches /api/* or dynamic RSC routes so tenant auth & telemetry remain fresh.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
