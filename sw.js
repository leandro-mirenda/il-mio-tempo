// Copia offline dell'app. La versione la scrive da solo strumenti/prepara_sito.sh.
const VERSIONE = '20261223-175608';
const PREFISSO = 'il-mio-tempo-';
const CACHE = PREFISSO + VERSIONE;
const FONT = PREFISSO + 'font';
const FILE = ['./', 'index.html', 'manifest.webmanifest', 'css/stile.css', 'js/comuni.js', 'js/dati.js', 'js/task.js', 'js/spese.js', 'js/allena.js', 'js/app.js',
  'icons/icona-180.png', 'icons/icona-192.png', 'icons/icona-512.png'];
const CSS_FONT = 'https://fonts.googleapis.com/css2?family=Lexend:wght@400..700&display=swap';

async function salvaApp() {
  const c = await caches.open(CACHE);
  await c.addAll(FILE.map(f => new Request(f, { cache: 'reload' })));
}
/* Lexend viene salvato sul dispositivo, così il font è lo stesso anche offline. */
async function salvaFont() {
  const c = await caches.open(FONT), r = await fetch(CSS_FONT);
  if (!r.ok) return;
  const css = await r.clone().text();
  const file = [...css.matchAll(/\/\* (latin|latin-ext) \*\/[^}]*?url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(m => m[2]);
  await Promise.all(file.map(async u => { if (!await c.match(u)) await c.put(u, await fetch(u)); }));
  await c.put(CSS_FONT, r);
}

self.addEventListener('install', e => e.waitUntil(salvaApp().then(() => salvaFont().catch(() => {})).then(() => self.skipWaiting())));
// toglie solo le proprie copie vecchie: sullo stesso sito può esserci anche un'altra app
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith(PREFISSO) && n !== CACHE && n !== FONT).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('message', e => {
  if (e.data !== 'controlla') return;
  e.waitUntil((async () => {
    if ((await (await caches.open(CACHE)).keys()).length < FILE.length) await salvaApp().catch(() => {});
    if (!await (await caches.open(FONT)).match(CSS_FONT)) await salvaFont().catch(() => {});
  })());
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;   // le richieste ai dati passano dirette
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT).then(async c => await c.match(e.request.url) || fetch(e.request)));
    return;
  }
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('index.html')) || fetch(e.request);
  })());
});
