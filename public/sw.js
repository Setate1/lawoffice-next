/* The service worker.
 *
 * One rule decides everything here: a page is never served from the cache.
 * Every screen in this app is built for the person who is signed in, so a
 * cached page could show one user's cases to the next, or show a case that
 * has since been closed. Navigations always go to the network, and if the
 * network is down the browser shows its own offline page rather than a stale
 * copy of the office.
 *
 * What is cached is the shell that carries no data: the stylesheet, the
 * script, the fonts, the icons and the manifest. Those are fetched fresh
 * first and fall back to the cache only when the network fails, so a new
 * deploy shows up on the next load instead of waiting for a cache to expire.
 */

const CACHE = 'law-office-shell-v1';

const SHELL = [
  '/manifest.webmanifest',
  '/style.css',
  '/app.js',
  '/fonts.css',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/fonts/cairo-arabic.woff2',
  '/fonts/cairo-latin.woff2',
  '/fonts/noto-naskh-arabic.woff2',
  '/fonts/noto-naskh-latin.woff2'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  // A page, or anything the app asks for as data (a fetch, an RSC payload):
  // straight to the network, never through a cache.
  if (request.mode === 'navigate' || request.destination === 'document' || request.destination === '') return;

  // Anything that is not part of the data-free shell: leave it alone.
  if (SHELL.indexOf(url.pathname) === -1) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || Response.error()))
  );
});
