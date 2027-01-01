// ভাড়ার খাতা (অফলাইন): the offline app keeps its page, icons and fonts on the device, so it opens without internet.
// Its ledger is saved inside the device (never sent anywhere). Raise the version when the list of files changes
// (v2: new icons, asked for as icon-….png?v=2; v3: icons drawn anew in v98).
const CACHE = 'bharar-khata-offline-v3';
const PAGE = new URL('./', self.location).href;
const PAGE_WAIT = 3000;
const SHELL = ['./', 'manifest.webmanifest', 'icon-192.png?v=3', 'icon-512.png?v=3', 'icon-maskable-512.png?v=3', 'apple-touch-icon.png?v=3'];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bharar-khata-offline-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// a saved copy at once when there is one, refreshed in the background when the internet is there
const savedFirst = req => caches.match(req).then(hit => {
  const net = fetch(req)
    .then(res => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; })
    .catch(() => hit || Response.error());
  return hit || net;
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // the Bangla font, so the app looks the same offline
  if (FONTS.includes(url.origin)) { e.respondWith(savedFirst(req)); return; }
  if (url.origin !== self.location.origin) return;
  // the page: the newest from the website when online (that is how updates arrive), the saved copy when offline, or after
  // PAGE_WAIT on a slow connection (the download goes on behind it, so the next opening is up to date)
  if (req.mode === 'navigate') {
    const net = fetch(req).then(async res => {
      if (res.ok) { const copy = res.clone(); await caches.open(CACHE).then(c => c.put(PAGE, copy)).catch(() => {}); }
      return res;
    });
    const late = new Promise(ok => setTimeout(ok, PAGE_WAIT)).then(() => caches.match(PAGE)).then(hit => hit || net);
    e.waitUntil(net.then(() => {}, () => {}));
    e.respondWith(Promise.race([net, late]).catch(() => caches.match(PAGE)).then(r => r || Response.error()));
    return;
  }
  e.respondWith(savedFirst(req));
});