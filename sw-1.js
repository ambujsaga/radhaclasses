/* Radha Classes service worker: app offline kholne ke liye shell + SDK + images cache karta hai.
   Firebase ka live data (chat, courses, etc.) index.html ke andar local storage me save hota hai. */
var V = 'v2';
var SHELL = 'rc-shell-' + V, RUN = 'rc-run-' + V;
var SHELL_FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
var HOSTS_OK = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'i.ibb.co'];
var NEVER = /firebaseio\.com|firestore\.googleapis\.com|identitytoolkit|securetoken|firebaseinstallations|emailjs\.com|openrouter\.ai|youtube|googlevideo/i;

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(SHELL).then(function (c) {
      return Promise.all(SHELL_FILES.map(function (u) { return c.add(u).catch(function () {}); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return k !== SHELL && k !== RUN; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function trim(cache, max) {
  cache.keys().then(function (ks) { if (ks.length > max) cache.delete(ks[0]).then(function () { trim(cache, max); }); });
}

function swr(req, cacheName, max) {
  return caches.open(cacheName).then(function (c) {
    return c.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) { c.put(req, res.clone()); if (max) trim(c, max); }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (x) { return; }
  if (!/^https?:$/.test(url.protocol) || NEVER.test(url.href)) return;

  /* page kholna: pehle network, na mile to saved page */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) { var cp = res.clone(); caches.open(SHELL).then(function (c) { c.put('./index.html', cp); }); }
        return res;
      }).catch(function () {
        return caches.match('./index.html', { ignoreSearch: true }).then(function (r) { return r || caches.match('./', { ignoreSearch: true }); })
          .then(function (r) { return r || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }); });
      })
    );
    return;
  }

  /* apni site ki files (manifest, icons) */
  if (url.origin === self.location.origin) {
    e.respondWith(swr(req, SHELL, 0));
    return;
  }

  /* Firebase SDK, fonts, images (gallery/teachers/courses) */
  if (HOSTS_OK.indexOf(url.hostname) >= 0 || req.destination === 'image') {
    e.respondWith(swr(req, RUN, 250));
  }
});
