// network first, cache as offline fallback (own files only)
const C = 'jarvis-v11';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'index.html', 'app.js', 'phone.js', 'main.js', 'live.js', 'v8.js', 'mem.js', 'v9.js', 'train.js', 'v10.js', 'v11.js', 'secret.js', 'manifest.webmanifest', 'privacy.html', 'icon-192.png', 'icon-512.png'])));});
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('version.json')) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request)));
});
