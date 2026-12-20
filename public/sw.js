// The first, single-player-only deployment of this domain registered a caching service worker at /.
// The full site does not use one, so this version removes it and clears its caches; browsers pick it
// up automatically because they re-fetch /sw.js, and visitors then get the real site (with Online).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
    })(),
  );
});
