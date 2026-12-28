const CACHE_NAME = "lithium-pwa-v26";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css?v=26",
  "./pdf-engine.js?v=26",
  "./extras-hub.js?v=26",
  "./app.js?v=26",
  "./manifest.json",
  "./icon-192.png?v=2",
  "./icon-512.png?v=2",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css",
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        ASSETS.map((url) => {
          if (url.startsWith("http")) return cache.add(url);
          return fetch(new Request(url, { cache: "reload" })).then((res) => {
            if (res && res.ok) return cache.put(url, res);
          });
        })
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (!event.request.url.startsWith("http")) return;

  const url = new URL(event.request.url);
  if (
    url.hostname === "generativelanguage.googleapis.com" ||
    url.hostname === "api.groq.com" ||
    url.hostname === "openrouter.ai" ||
    url.hostname === "image.pollinations.ai" ||
    url.hostname === "api.cricapi.com" ||
    url.hostname === "static.cricinfo.com" ||
    url.hostname === "www.espncricinfo.com" ||
    url.hostname === "cricbuzz-live.vercel.app" ||
    url.hostname === "api.mymemory.translated.net" ||
    url.hostname === "translate.googleapis.com" ||
    url.hostname === "en.wikipedia.org" ||
    url.hostname === "api.rss2json.com" ||
    url.hostname === "ok.surf" ||
    url.hostname === "saurav.tech" ||
    url.hostname === "nominatim.openstreetmap.org" ||
    url.hostname === "api.allorigins.win" ||
    url.hostname.includes("tile.openstreetmap.org") ||
    url.hostname.includes("arcgisonline.com") ||
    url.hostname.includes("basemaps.cartocdn.com") ||
    url.hostname.includes("youtube.com") ||
    url.hostname.includes("youtube-nocookie.com") ||
    url.hostname.includes("googlevideo.com")
  ) return;

  const isSameOriginCode =
    url.origin === self.location.origin &&
    !/\.(png|jpg|jpeg|svg|ico|webp)$/i.test(url.pathname);

  if (isSameOriginCode) {
    event.respondWith(
      fetch(new Request(event.request, { cache: "no-cache" }))
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true }).then((c) => {
            if (c) return c;
            if (event.request.mode === "navigate") return caches.match("./index.html");
            return new Response("", { status: 503, statusText: "Offline" });
          })
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((res) => {
          if (res && res.status === 200 && res.type !== "opaque") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(event.request, { ignoreSearch: true }).then(
            (c) => c || new Response("", { status: 503, statusText: "Offline" })
          )
        );
    })
  );
});
