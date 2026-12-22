// Tosspon app offline engine. build_app.py fills in VERSION and FILES.
// A new build changes VERSION, so phones fetch the new files the next time
// they are online and switch over by themselves.
const VERSION = '49bd0f99cbe7';
const FILES = ["./", "fonts/Figtree-400.woff2", "fonts/Fraunces-700.woff2", "fonts/Inter-400.woff2", "fonts/Jersey10-400.woff2", "fonts/Mali-400.woff2", "fonts/Mali-500.woff2", "fonts/fonts.css", "icons/app-180.png", "icons/app-192.png", "icons/app-512.png", "icons/tab-box.png", "icons/tab-plan.png", "index.html", "manifest.webmanifest", "recipebox.html", "store.js", "sync.js", "week.html"];
const CACHE = 'tosspon-' + VERSION;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tosspon-') && k !== CACHE && k !== 'tosspon-extra').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin;
  // Shared data and sync files: try the network first, fall back to the last copy.
  if (same && /\/shared\.json$/.test(url.pathname)) {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open('tosspon-extra').then(x => x.put(url.pathname, c)) } return r })
      .catch(() => caches.match(url.pathname, { ignoreSearch: true })));
    return;
  }
  if (same) {
    // App files: straight from the phone, so it opens instantly and offline.
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit ||
      fetch(req).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
    return;
  }
  // Libraries the pages load from a CDN (the PDF maker): keep a copy once used.
  if (/^(cdnjs\.cloudflare\.com|fonts\.(googleapis|gstatic)\.com)$/.test(url.hostname)) {
    e.respondWith(caches.open('tosspon-extra').then(c => c.match(req).then(hit => hit ||
      fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r }))));
  }
});
