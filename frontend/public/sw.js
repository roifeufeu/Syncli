const SHARE_CACHE = "syncli-shared-files";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  if (
    url.origin === self.location.origin &&
    url.pathname === "/share-target" &&
    event.request.method === "POST"
  ) {
    event.respondWith(handleSharedFiles(event.request));
  }
});

async function handleSharedFiles(request) {
  try {
    const shareId = crypto.randomUUID();
    const cache = await caches.open(SHARE_CACHE);

    const cacheKey = new URL(`/__syncli-share/${shareId}`, self.location.origin)
      .href;

    // Conserver temporairement les fichiers partagés.
    await cache.put(
      cacheKey,
      new Response(request.body, {
        headers: {
          "Content-Type": request.headers.get("Content-Type"),
          "X-Created-At": String(Date.now()),
        },
      }),
    );

    // Nettoyer les anciens partages abandonnés.
    for (const key of await cache.keys()) {
      if (key.url === cacheKey) continue;

      const response = await cache.match(key);
      const createdAt = Number(response?.headers.get("X-Created-At"));

      if (Date.now() - createdAt > 24 * 60 * 60 * 1000) {
        await cache.delete(key);
      }
    }

    // Ouvrir Syncli avec le partage reçu.
    return Response.redirect(`${self.location.origin}/?shared=${shareId}`, 303);
  } catch (error) {
    console.error("[Syncli] Erreur de partage :", error);

    return Response.redirect(`${self.location.origin}/?shareError=1`, 303);
  }
}
