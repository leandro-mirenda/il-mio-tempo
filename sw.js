// Copia offline dell'app. La versione la scrive da solo strumenti/prepara_sito.sh.
const VERSIONE = '20261224-104400';
const PREFISSO = 'il-mio-tempo-';
const CACHE = PREFISSO + VERSIONE;
const FONT = PREFISSO + 'font';
const FILE = ['./', 'index.html', 'manifest.webmanifest', 'css/guscio.css', 'js/ponte.js', 'js/avvio.js', 'app.bin', 'icons/icona-180.png', 'icons/icona-192.png', 'icons/icona-512.png'];
const CSS_FONT = 'https://fonts.googleapis.com/css2?family=Lexend:wght@300..800&display=swap';
const LIBRERIE = ['Chart.js/4.4.1/chart.umd.min.js', 'd3/7.8.5/d3.min.js', 'gsap/3.12.5/gsap.min.js'].map(f => 'https://cdnjs.cloudflare.com/ajax/libs/' + f);

async function salvaApp() {
  const c = await caches.open(CACHE);
  await c.addAll(FILE.map(f => new Request(f, { cache: 'reload' })));
}
/* Font e librerie dei grafici restano sul dispositivo, così l'app è uguale anche offline. */
async function salvaFont() {
  const c = await caches.open(FONT);
  await Promise.all(LIBRERIE.map(async u => { if (!await c.match(u)) { const r = await fetch(u); if (r.ok) await c.put(u, r); } }));
  const r = await fetch(CSS_FONT);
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
    const f = await caches.open(FONT);
    if ((await Promise.all([CSS_FONT, ...LIBRERIE].map(u => f.match(u)))).includes(undefined)) await salvaFont().catch(() => {});
  })());
});

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;   // le richieste ai dati passano dirette
  if (['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'].includes(u.hostname)) {
    e.respondWith(caches.open(FONT).then(async c => await c.match(e.request.url) || fetch(e.request)));
    return;
  }
  if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('index.html')) || fetch(e.request);
  })());
});
