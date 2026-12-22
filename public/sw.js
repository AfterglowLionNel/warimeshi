/* Only the public offline notice goes in Cache Storage. Next.js assets use HTTP caching. */
const CACHE_NAME = "warimeshi-v10-table"
const OFFLINE = "/offline.html"

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME)
    await cache.add(new Request(OFFLINE, { cache: "reload" }))
    await self.skipWaiting()
  })())
})

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(name => name.startsWith("warimeshi-") && name !== CACHE_NAME)
      .map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

async function navigation(request) {
  try {
    return await fetch(request)
  } catch {
    const offline = await caches.match(OFFLINE, { cacheName: CACHE_NAME }).catch(() => null)
    return offline || new Response("オフラインです。通信が戻ったら、もう一度開いてください。", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    })
  }
}

self.addEventListener("fetch", event => {
  const { request } = event
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.endsWith("/events")) return
  const router = request.headers.has("RSC") || request.headers.has("Next-Router-State-Tree") ||
    request.headers.has("Next-Router-Prefetch") || url.searchParams.has("_rsc")
  if (router || url.pathname.startsWith("/api/") || url.pathname.startsWith("/.well-known/")) {
    event.respondWith(fetch(request).catch(() => new Response("Offline", {
      status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    })))
  } else if (request.mode === "navigate") {
    event.respondWith(navigation(request))
  }
})
