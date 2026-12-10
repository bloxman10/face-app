const cachePrefix = 'identify-';
const cacheName = cachePrefix + 'v2';
const scope = self.registration.scope;
const entry = new URL('index.html', scope).href;
const manifest = new URL('manifest.webmanifest', scope).href;
const shell = [
  'index.html',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png'
].map(path => new URL(path, scope).href);
const localFiles = new Set([
  ...shell,
  new URL('labels.json', scope).href,
  new URL('model.tflite', scope).href
]);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...localFiles].map(url => new Request(url, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function cacheFirst(request) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if ((response.ok && response.status !== 206) || response.type === 'opaque') {
    try {
      await cache.put(request, response.clone());
    } catch (error) {
      console.warn('IDENTIFY cache:', error);
    }
  }
  return response;
}

async function networkFirst(request, cacheKey) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      try {
        await cache.put(cacheKey, response.clone());
      } catch (error) {
        console.warn('IDENTIFY cache:', error);
      }
    }
    return response;
  } catch {
    return (await cache.match(cacheKey)) ?? Response.error();
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  const appNavigation = request.mode === 'navigate'
    && (url.href.split('?')[0] === scope || url.href.split('?')[0] === entry);
  const engineAsset = url.origin === 'https://cdn.jsdelivr.net'
    && url.pathname.startsWith('/npm/@litertjs/');
  const fontAsset = url.origin === 'https://fonts.googleapis.com'
    || url.origin === 'https://fonts.gstatic.com';

  if (appNavigation) event.respondWith(networkFirst(request, entry));
  else if (url.href === manifest) event.respondWith(networkFirst(request, manifest));
  else if (localFiles.has(url.href) || engineAsset || fontAsset) event.respondWith(cacheFirst(request));
});
