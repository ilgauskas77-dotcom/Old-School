'use strict';

const scope = new URL(self.registration.scope);
const cachePrefix = 'spv-old-school:' + scope.pathname + ':';
// Stable cache and worker source. Keep this worker unchanged across releases:
// a person who chose Offline should not have a newer version installed silently.
// Switching Online retires this worker and removes this pinned release; switching
// Offline again downloads the then-current release into a new cache.
const cacheName = cachePrefix + 'offline-selected';
const shellURL = new URL('./', scope).href;
const files = [
  'index.html',
  'manifest.webmanifest',
  'update.js',
  'recovery.html',
  'recovery.js',
  'recovery.css',
  'platform.js',
  'style.css',
  'app.js',
  'navigation.js',
  'navigation.css',
  'viewport.js',
  'timesheet-grid.css',
  'desktop-layout.js',
  'desktop-layout.css',
  'review-notice.js',
  'ilgo-intro.js',
  'ilgo-intro.css',
  'pdf.js',
  'photo-attachments.js',
  'vendor/pdf-lib.min.js',
  'vendor/fontkit.min.js',
  'vendor/pdf-viewer.min.mjs',
  'vendor/pdf-viewer.worker.min.mjs',
  'assets/SPV-Blank-Timesheet.pdf',
  'assets/layout.json',
  'assets/font-regular.otf',
  'assets/font-bold.otf',
  'assets/shopfitting-update.jpg',
  'assets/spv-hero-u68.webp',
  'old-school-favicon-v007u68.ico',
  'old-school-apple-v007u68.png',
  'apple-touch-icon.png',
  'apple-touch-icon-precomposed.png',
  'favicon.ico',
  'icons/old-school-v007u68-16.png',
  'icons/old-school-v007u68-32.png',
  'icons/old-school-v007u68-152.png',
  'icons/old-school-v007u68-167.png',
  'icons/old-school-v007u68-192.png',
  'icons/old-school-v007u68-512.png',
  'icons/old-school-v007u68-maskable-576.png'
];
const staticURLs = new Set(files.map(path => new URL(path, scope).href));
staticURLs.add(shellURL);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    // addAll only stores the release if all required files arrive.
    await cache.addAll([...staticURLs].map(url => new Request(url, { cache: 'reload' })));
    // The previous worker must not keep an old release waiting behind a
    // still-open Safari / Home Screen window. Only activate after full caching.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  url.hash = '';
  if (!staticURLs.has(url.href)) return;

  // OFFLINE means the user's chosen release stays pinned until they explicitly
  // switch Online. Clearing the cache when switching Online makes the next
  // request fall through to the latest network version.
  // Drafts, photos, API requests and external sites never enter this cache.
  event.respondWith((async () => {
    const hit = await caches.match(url.href, { cacheName });
    return hit || fetch(new Request(event.request, { cache: 'no-store' }));
  })());
});
