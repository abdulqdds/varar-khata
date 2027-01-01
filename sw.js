// ভাড়ার খাতা: lets the website open like an installed app, also without internet.
// Only this site's own files are kept. Ledger data (Supabase) and fonts always come from the network, never from here.
// Paths are relative, so it works at the site root (Vercel) and in a sub-folder (GitHub Pages).
// Raise the version when the list of files below changes (v2: new icons, asked for as icon-….png?v=2; v3: icons drawn anew in v98).
const CACHE = 'bharar-khata-app-v3';
const PAGE = new URL('./', self.location).href;
const PAGE_WAIT = 3000;
const SHELL = ['./', 'manifest.webmanifest', 'icon-192.png?v=3', 'icon-512.png?v=3', 'icon-maskable-512.png?v=3', 'apple-touch-icon.png?v=3'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bharar-khata-app-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, Google Fonts: straight to the network
  // the offline app in offline/ has its own service worker and its own saved copy: leave its requests alone
  if (url.pathname.startsWith(new URL('offline/', self.location).pathname)) return;

  // the page itself: the newest from the network, but on a slow or broken connection the saved copy opens after PAGE_WAIT
  // (the download goes on behind it, so the next opening is up to date)
  if (req.mode === 'navigate') {
    if (url.pathname !== new URL(PAGE).pathname && !url.pathname.endsWith('/index.html')) return; // not the app, e.g. /api/…
    const net = fetch(req).then(async res => {
      if (res.ok) { const copy = res.clone(); await caches.open(CACHE).then(c => c.put(PAGE, copy)).catch(() => {}); }
      return res;
    });
    const late = new Promise(ok => setTimeout(ok, PAGE_WAIT)).then(() => caches.match(PAGE)).then(hit => hit || net);
    e.waitUntil(net.then(() => {}, () => {}));
    e.respondWith(Promise.race([net, late]).catch(() => caches.match(PAGE)).then(r => r || Response.error()));
    return;
  }

  // icons and the manifest: saved copy at once, refreshed in the background
  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req)
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
          return res;
        })
        .catch(() => hit || Response.error());
      return hit || net;
    })
  );
});
