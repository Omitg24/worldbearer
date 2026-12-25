// Plantilla del service worker: vite.config.ts pone la versión y la lista al compilar (dist/sw.js).
// Guarda lo imprescindible al instalarse y lo demás (los otros temas) cuando se usa. Solo toca los archivos de la app:
// el mapa y las calles van directos a sus servidores, y tus datos están en IndexedDB.
const CACHE = 'worldbearer-__VERSION__', CORE = __CORE__;

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))));
// sin skipWaiting: la versión nueva espera a que se cierren las ventanas abiertas, que aún usan los archivos de la suya
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(L => Promise.all(L.filter(k => k.startsWith('worldbearer-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

const keep = async (req, res) => { if (res.ok) await (await caches.open(CACHE)).put(req, res.clone()); return res; };
self.addEventListener('fetch', e => {
  const { request: r } = e;
  if (r.method !== 'GET' || !r.url.startsWith(self.registration.scope)) return;
  // la página, siempre la última; sin red, la guardada
  if (r.mode === 'navigate') return e.respondWith(fetch(r).catch(async () => await caches.match('./', { cacheName: CACHE }) ?? Response.error()));
  e.respondWith(caches.match(r, { cacheName: CACHE }).then(hit => hit ?? fetch(r).then(res => keep(r, res))));
});
