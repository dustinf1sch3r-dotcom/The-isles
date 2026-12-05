// Keeps The Isles playable offline: the game is a page and its scripts, cached on first visit and refreshed when online.
const CACHE = 'the-isles-v55';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'lib/three.module.js', 'lib/three.core.js', 'src/rand.js', 'src/world.js', 'src/art.js', 'src/main.js',
  'src/sim.js', 'src/ui.js', 'src/tracks.js', 'src/ambient.js', 'src/folk.js', 'src/seasons.js', 'src/place.js', 'src/homeland.js', 'src/rough.js', 'src/trade.js', 'src/villages.js', 'src/knowledge.js', 'src/livingmap.js', 'src/voices.js', 'src/revamp/goods.js', 'src/revamp/market.js', 'src/revamp/land.js', 'src/revamp/buildings.js', 'src/revamp/encounters.js', 'src/revamp/families.js', 'src/revamp/familypanel.js', 'src/revamp/hook.js', 'src/revamp/rule.js', 'src/revamp/satellites.js', 'src/revamp/roads.js', 'lib/fonts/alegreya-400.ttf', 'lib/fonts/alegreya-700.ttf', 'src/marks.js', 'src/daughters.js', 'src/look.js', 'src/town.js', 'src/satview.js', 'src/woodui.js',
  'src/region/gen.js', 'src/region/sites.js', 'src/region/ways.js', 'src/region/climate.js', 'src/regionmap.js', 'src/blocks.js', 'src/isoart.js', 'src/grade.js', 'src/revamp.js', 'src/revamp/headman.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
