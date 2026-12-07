// Offline support. Network first (so a new deploy is picked up straight away), cache as the fallback.
const VERSION = 'dead-acre-v1.1.0';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'src/ui/style.css', 'src/main.js', 'src/config.js', 'src/store.js', 'src/audio.js',
  'src/sim/base.js', 'src/sim/combat.js', 'src/sim/data.js', 'src/sim/events.js', 'src/sim/grid.js', 'src/sim/log.js', 'src/sim/loot.js',
  'src/sim/night.js', 'src/sim/people.js', 'src/sim/raid.js', 'src/sim/rng.js', 'src/sim/save.js', 'src/sim/sim.js', 'src/sim/state.js', 'src/sim/world.js',
  'src/render/buildings.js', 'src/render/gfx.js', 'src/render/units.js', 'src/render/view.js', 'src/render/worldView.js',
  'src/ui/fmt.js', 'src/ui/icons.js', 'src/ui/input.js', 'src/ui/modals.js', 'src/ui/panels.js', 'src/ui/ui.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname.includes('/api/')) return; // the leaderboard always goes to the network
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
