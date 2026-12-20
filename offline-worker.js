// Only cache this build's public files inside the application's scope.
const prefix = 'doula-ovin-' + self.registration.scope
const version = prefix + files.join('|')
const home = new URL('index.html', self.registration.scope).href
const urls = new Set(files.map(path => new URL(path, self.registration.scope).href))
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll([...urls].map(url => new Request(url, { cache: 'reload' })))))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== version) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (req.mode === 'navigate') url.search = ''
  const key = url.href === self.registration.scope ? home : url.href
  if (!urls.has(key)) return
  event.respondWith((async () => {
    const cache = await caches.open(version)
    if (key === home) {
      try {
        const res = await fetch(req)
        if (res.ok) return res
      } catch { /* offline */ }
    }
    return (await cache.match(key)) || fetch(req)
  })())
})
