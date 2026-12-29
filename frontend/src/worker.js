// Compiled with a versioned allowlist. Never inspect, store or replay user requests.
const cacheName = 'lenssync-shell-' + BUILD_ID
const assets = SHELL_FILES
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(assets)))
})
// Normal waiting lifecycle keeps active streams on their original bundle.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('lenssync-shell-') && k !== cacheName)
            .map((k) => caches.delete(k)),
        ),
      ),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.search ||
    url.hash ||
    request.headers.has('Authorization')
  )
    return
  const path = url.pathname
  const shell =
    request.mode === 'navigate' &&
    ['/', '/camera', '/camera/', '/studio', '/library', '/library/', '/index.html'].includes(path)
  if (!shell && !assets.includes(path)) return
  event.respondWith(
    caches
      .open(cacheName)
      .then(async (cache) => (await cache.match(shell ? '/index.html' : path)) || fetch(request)),
  )
})
