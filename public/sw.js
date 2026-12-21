const CACHE_NAME = "preem-static-v1";
const AUDIO_CACHE = "preem-audio-v1";
const STATIC_ASSETS = [
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-512-maskable.png",
  "/apple-touch-icon.png",
  "/preem-logo.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== AUDIO_CACHE)
            .map((k) => caches.delete(k)),
        ),
      ),
  );
  self.clients.claim();
});

// Audio caching: cache-first strategy for Supabase storage audio files.
// The cache key is the pathname (without query params) so that different
// signed URLs for the same file hit the same cache entry.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Only cache audio files from Supabase storage.
  const isAudio =
    url.hostname.includes("supabase") &&
    url.pathname.includes("/storage/v1/object/") &&
    (url.pathname.endsWith(".mp3") ||
      url.pathname.endsWith(".m4a") ||
      url.pathname.endsWith(".wav") ||
      url.pathname.endsWith(".flac") ||
      url.pathname.endsWith(".aac") ||
      url.pathname.endsWith(".ogg"));

  if (isAudio) {
    const cacheKey = url.origin + url.pathname;
    event.respondWith(
      caches.open(AUDIO_CACHE).then(async (cache) => {
        const cached = await cache.match(cacheKey);
        if (cached) return cached;
        try {
          const response = await fetch(event.request);
          if (response.ok) {
            cache.put(cacheKey, response.clone());
          }
          return response;
        } catch {
          // Offline and not cached — return a 503 so the player can show
          // an "offline" state instead of a confusing network error.
          return new Response("Offline — audio not cached", {
            status: 503,
            statusText: "Service Unavailable",
          });
        }
      }),
    );
    return;
  }

  // Deliberately narrow: only the exact static assets above are ever served
  // from cache. Pages, API routes, Supabase storage (non-audio), and Paystack
  // all go straight to the network.
  if (event.request.method !== "GET") return;
  const isStaticAsset = STATIC_ASSETS.includes(url.pathname);
  if (!isStaticAsset) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (!response.ok) return response;
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return response;
      });
    }),
  );
});
