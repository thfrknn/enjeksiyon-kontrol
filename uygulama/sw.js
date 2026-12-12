/* Uygulama bağlantı yokken de açılsın. Önce ağ, olmazsa saklanan kopya; sunucu cevapları saklanmaz. */
var KASA = 'enjeksiyon-1';
var DOSYALAR = ['./', 'ekran.css', 'ayar.js', 'cekirdek.js', 'deneme.js', 'hat.js', 'ekran.js', 'manifest.webmanifest', 'resim/logo.webp', 'resim/yizumi.webp',
  'resim/haitian.webp', 'resim/ekin.webp', 'resim/simge-192.png'];
self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(KASA).then(function (k) { return k.addAll(DOSYALAR); }));
});
self.addEventListener('activate', function (e) {
  // Aynı adreste eski uygulama da var: yalnız bu uygulamanın eski kasaları silinir
  e.waitUntil(caches.keys().then(function (l) {
    return Promise.all(l.filter(function (a) { return a.indexOf('enjeksiyon-') === 0 && a !== KASA; }).map(function (a) { return caches.delete(a); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (c) {
    if (c.ok) { var kopya = c.clone(); e.waitUntil(caches.open(KASA).then(function (k) { return k.put(e.request, kopya); })); }
    return c;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (c) { return c || Response.error(); }); }));
});
