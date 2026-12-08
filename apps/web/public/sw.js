// Bump SHELL cache only when precache list/strategy changes — not every deploy.
const CACHE_NAME = "mytripspots-shell-v7";
// Runtime: last good HTML + hashed Next chunks (URLs change each build → safe to cache by full URL).
const RUNTIME_CACHE = "mytripspots-runtime-v1778718648";
const DOCUMENT_KEY = "mytripspots-root-doc";

const SHELL_FILES = ["/manifest.json"];
const RUNTIME_PREFIX = "mytripspots-runtime-";
/** Keep current + one prior runtime cache so offline users survive a deploy before revisiting online. */
const RUNTIME_CACHE_GENERATIONS_TO_KEEP = 2;

function offlineResponse() {
  return new Response("", { status: 503, statusText: "Network error", headers: { "Cache-Control": "no-store" } });
}

function offlineDocument() {
  return new Response("<!DOCTYPE html><html><body>Offline</body></html>", {
    status: 503,
    statusText: "Offline",
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
  });
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)));
});

function sortedRuntimeCaches(keys) {
  return keys.filter((k) => k.startsWith(RUNTIME_PREFIX)).sort();
}

function runtimeCachesToKeep(keys) {
  const runtimes = sortedRuntimeCaches(keys);
  const keep = new Set([CACHE_NAME, RUNTIME_CACHE]);
  for (const name of runtimes.slice(-RUNTIME_CACHE_GENERATIONS_TO_KEEP)) {
    keep.add(name);
  }
  return keep;
}

async function matchRuntimeCache(request) {
  const primary = await caches.open(RUNTIME_CACHE);
  const direct = await primary.match(request);
  if (direct) return direct;
  const keys = await caches.keys();
  const legacyNames = sortedRuntimeCaches(keys).filter((k) => k !== RUNTIME_CACHE);
  for (let i = legacyNames.length - 1; i >= 0; i -= 1) {
    const legacy = await caches.open(legacyNames[i]);
    const hit = await legacy.match(request);
    if (hit) return hit;
  }
  return null;
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      const keep = runtimeCachesToKeep(keys);
      return Promise.all(keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))).then(() =>
        self.clients.claim()
      );
    })
  );
});

function cacheableResponse(res) {
  return res && res.ok && res.type === "basic";
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Let the browser handle these directly (avoids synthetic 503 for icons when offline).
  if (url.pathname === "/icon.svg" || url.pathname === "/favicon.ico") return;

  // API: never use caches.match — a stale cached 200 for /api/ping breaks offline detection.
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(event.request, { cache: "no-store" }).catch(() => offlineResponse()));
    return;
  }

  // Hashed Next assets: cache-first in production (offline replay). On localhost, network-first so dev/HMR never
  // serves a stale chunk for the same URL (otherwise old bundles + wrong source maps cause confusing errors).
  if (url.pathname.startsWith("/_next/static/")) {
    const isLocalDev =
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]";
    if (isLocalDev) {
      event.respondWith(
        fetch(event.request)
          .then((response) => {
            if (cacheableResponse(response)) {
              void caches.open(RUNTIME_CACHE).then((cache) => cache.put(event.request, response.clone()));
            }
            return response.clone();
          })
          .catch(() => matchRuntimeCache(event.request).then((cached) => cached || offlineResponse()))
      );
      return;
    }
    event.respondWith(
      matchRuntimeCache(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((response) => {
            if (cacheableResponse(response)) {
              void caches.open(RUNTIME_CACHE).then((cache) => cache.put(event.request, response.clone()));
            }
            return response;
          })
          .catch(() => offlineResponse());
      })
    );
    return;
  }

  // Other /_next/* (HMR, dev manifests): network only — must still resolve to a Response for respondWith
  if (url.pathname.startsWith("/_next/")) {
    event.respondWith(fetch(event.request).catch(() => offlineResponse()));
    return;
  }

  // Navigation: prefer network, cache successful HTML for offline replay.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request, { cache: "no-cache" })
        .then(async (response) => {
          if (cacheableResponse(response)) {
            const cache = await caches.open(RUNTIME_CACHE);
            cache.put(event.request, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const hit = await matchRuntimeCache(event.request);
          if (hit) return hit;
          return offlineDocument();
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).catch(() => offlineResponse());
    })
  );
});
