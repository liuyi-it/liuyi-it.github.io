const version = 'pianyu-__VERSION__'
const paths = ['/', ...__ASSETS__]
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(paths.map((path) => new Request(path, { cache: 'reload' })))),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('pianyu-') && key !== version) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.search ||
    !paths.includes(url.pathname)
  )
    return
  event.respondWith(
    caches
      .open(version)
      .then(async (cache) => (await cache.match(request, { ignoreVary: true })) || fetch(request)),
  )
})
