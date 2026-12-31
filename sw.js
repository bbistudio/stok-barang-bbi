/**
 * sw.js — Service Worker for PRODUK STOK BBI (Offline-ready Android PWA)
 */

const CACHE_NAME = 'bbi-stok-cache-v21';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './db.js',
  './firebase-sync.js',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Jangan cache request POST/API ke Google Apps Script atau Firebase
  if (
    request.method !== 'GET' ||
    request.url.includes('script.google.com') ||
    request.url.includes('googleapis.com')
  ) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        return res;
      })
      .catch(() => caches.match(request))
  );
});
