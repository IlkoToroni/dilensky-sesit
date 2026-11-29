'use strict';

var CACHE = 'dilensky-sesit-v3';
var ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/format.js',
  './js/db.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/favicon-32.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

function assetUrl(path) {
  return new URL(path, self.location).href;
}

function inApp(url) {
  var root = new URL('./', self.location);
  return url.origin === root.origin && url.pathname.indexOf(root.pathname) === 0;
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(ASSETS.map(function (path) {
        var url = assetUrl(path);
        return fetch(new Request(url, { cache: 'reload' })).then(function (response) {
          if (!response.ok) throw new Error(url);
          if (response.redirected) return null;
          return cache.put(url, response);
        });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) {
        return key !== CACHE;
      }).map(function (key) {
        return caches.delete(key);
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url = new URL(request.url);
  if (!inApp(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(function (fresh) {
        if (fresh.ok && !fresh.redirected) {
          var copy = fresh.clone();
          var indexCopy = fresh.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put(request, copy);
            cache.put(assetUrl('./index.html'), indexCopy);
          });
        }
        return fresh;
      }).catch(function () {
        return caches.match(request).then(function (cached) {
          return cached
            || caches.match(assetUrl('./index.html'))
            || caches.match(assetUrl('./'));
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (fresh) {
        if (fresh.ok && !fresh.redirected) {
          var copy = fresh.clone();
          caches.open(CACHE).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return fresh;
      });
    })
  );
});
