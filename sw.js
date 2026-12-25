// Guarda no celular o que é pesado, para não baixar de novo a cada partida. Mudou arquivo de lib/ ou model/: aumente a versão.
const V = 'tiroar-2', HEAVY = /\/(lib|model|img|snd)\//;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('tiroar-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = async () => { const r = await fetch(e.request); if (r.status === 200) { const k = await caches.open(V), c = r.clone(); e.waitUntil(k.put(e.request, c).catch(() => {})); } return r; };
  e.respondWith(HEAVY.test(u.pathname) ? caches.match(e.request).then(r => r || net()) : net().catch(async () => await caches.match(e.request) || Response.error()));
});
