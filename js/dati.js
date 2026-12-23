'use strict';
/* Dati: tutto sta sul dispositivo (IndexedDB) e si vede subito; la sincronizzazione con Google avviene dopo, quando c'è rete.
   Una voce "sporca" è una voce modificata qui e non ancora confermata da Google. */
const TIPI = ['task', 'spese', 'allenamenti'];
const D = {
  voci: { task: new Map(), spese: new Map(), allenamenti: new Map() },
  meta: { url: '', chiave: '', da: 0, archivio: '', ultimaSync: 0, ultimaCopia: '', mancanti: [], confronto: -1 },
  stato: { inCorso: false, errore: '', dettaglio: '' },
  pronto: false
};

/* ---------- archivio sul dispositivo ---------- */
let bancaDati = null;
const promessa = r => new Promise((si, no) => { r.onsuccess = () => si(r.result); r.onerror = () => no(r.error); });
function apriBanca() {
  const r = indexedDB.open('il-mio-tempo-app' + (window.PROFILO ? '-' + window.PROFILO : ''), 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('voci', { keyPath: 'k' });
    r.result.createObjectStore('meta', { keyPath: 'k' });
  };
  return promessa(r);
}
/* Scrive tutto insieme: o riesce tutto, o non cambia niente. */
function registra(voci, togli, meta) {
  return new Promise((si, no) => {
    const t = bancaDati.transaction(['voci', 'meta'], 'readwrite');
    (voci || []).forEach(v => t.objectStore('voci').put(v));
    (togli || []).forEach(k => t.objectStore('voci').delete(k));
    if (meta) t.objectStore('meta').put({ k: 'meta', ...D.meta });
    t.oncomplete = () => si();
    t.onerror = t.onabort = () => no(t.error || new Error('scrittura annullata'));
  });
}
async function carica() {
  const t = bancaDati.transaction(['voci', 'meta']);
  const [voci, meta] = await Promise.all([promessa(t.objectStore('voci').getAll()), promessa(t.objectStore('meta').get('meta'))]);
  TIPI.forEach(x => D.voci[x].clear());
  voci.forEach(v => { if (D.voci[v.tipo]) D.voci[v.tipo].set(v.id, v); });
  if (meta) { delete meta.k; Object.assign(D.meta, meta); }
}

/* ---------- avvisi al resto dell'app ---------- */
const ascoltatori = [];
const suCambio = f => ascoltatori.push(f);
const avvisa = cosa => ascoltatori.forEach(f => f(cosa));
const canale = 'BroadcastChannel' in window ? new BroadcastChannel('il-mio-tempo-app' + (window.PROFILO || '')) : null;
if (canale) canale.onmessage = async () => { await carica(); avvisa('dati'); };   // un'altra finestra dell'app ha salvato
const diffondi = () => { if (canale) canale.postMessage(1); };

/* ---------- uso quotidiano ---------- */
const tutteLeVoci = () => TIPI.flatMap(t => [...D.voci[t].values()]);
const lista = tipo => [...D.voci[tipo].values()].filter(v => !v.dati.eliminato).map(v => v.dati);
const leggi = (tipo, id) => { const v = D.voci[tipo].get(id); return v ? v.dati : null; };
const daInviare = () => tutteLeVoci().filter(v => v.sporco).length;
const rifiutate = () => tutteLeVoci().filter(v => v.rifiutata);
const nuovoId = () => crypto.randomUUID();

async function salva(tipo, dati) {
  const prima = D.voci[tipo].get(dati.id);
  const ora = Math.max(Date.now(), prima ? (Date.parse(prima.dati.modificato) || 0) + 1 : 0);
  const d = { ...dati, modificato: new Date(ora).toISOString() };
  if (!d.creato) d.creato = d.modificato;
  const v = { k: tipo + '/' + d.id, tipo, id: d.id, dati: d, rev: prima ? prima.rev : 0, sporco: true };
  await registra([v]);
  D.voci[tipo].set(d.id, v);
  diffondi();
  avvisa('dati');
  sincronizzaTraPoco();
  return d;
}

/* ---------- sincronizzazione ---------- */
const collegato = () => !!(D.meta.url && D.meta.chiave);
const urlValido = u => /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(u);
let attesa = null, rifai = false, falliti = 0;
function sincronizzaTraPoco(ms = 1200) {
  clearTimeout(attesa);
  attesa = setTimeout(sincronizza, ms);
}

async function chiama(url, corpo) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 60000);
  let testo;
  try {
    // testo semplice e senza cookie: così il browser non chiede permessi preliminari che Google non sa dare
    const r = await fetch(url, { method: 'POST', body: JSON.stringify(corpo), credentials: 'omit', cache: 'no-store', signal: stop.signal });
    testo = await r.text();
  } catch { throw { tipo: 'rete' }; }
  finally { clearTimeout(timer); }
  let j;
  try { j = JSON.parse(testo); } catch { throw { tipo: 'risposta' }; }
  if (!j || !j.ok) throw { tipo: j && j.errore === 'chiave' ? 'chiave' : 'script', dettaglio: j && j.dettaglio || '' };
  return j;
}

async function sincronizza() {
  clearTimeout(attesa);
  if (!D.pronto || !collegato()) return;
  if (D.stato.inCorso) { rifai = true; return; }
  if (navigator.onLine === false) { avvisa('stato'); return; }
  D.stato.inCorso = true;
  avvisa('stato');
  let cambiato = false;
  try {
    for (let giro = 0; giro < 5; giro++) {
      rifai = false;
      const invio = tutteLeVoci().filter(v => v.sporco && !v.rifiutata);
      const mandate = new Map(invio.map(v => [v.k, v.dati.modificato]));
      const r = await chiama(D.meta.url, { chiave: D.meta.chiave, azione: 'sincronizza', da: D.meta.da,
        modifiche: invio.map(v => ({ tipo: v.tipo, id: v.id, base: v.rev, dati: v.dati })) });
      if (await applica(r, mandate)) cambiato = true;
      if (!rifai) break;
    }
    D.stato.errore = ''; D.stato.dettaglio = ''; falliti = 0;
  } catch (e) {
    D.stato.errore = e && e.tipo || 'interno';
    D.stato.dettaglio = e && (e.dettaglio || e.message) || '';
    if (D.stato.errore === 'interno') console.error(e);
    falliti++;
    if (!document.hidden) sincronizzaTraPoco(Math.min(300000, 15000 * 2 ** falliti));
  } finally {
    D.stato.inCorso = false;
    if (cambiato) { diffondi(); avvisa('dati'); }
    avvisa('stato');
  }
}

/* Mette insieme la risposta di Google e quello che c'è qui. Restituisce true se è cambiato qualcosa. */
async function applica(r, mandate) {
  const scrivi = new Map(), togli = [];
  let cambiato = false;
  if (D.meta.archivio && D.meta.archivio !== r.archivio) {
    // è stato collegato un altro foglio: tutto quello che c'è qui va mandato anche lì
    tutteLeVoci().forEach(v => { const n = { ...v, rev: 0, sporco: true, rifiutata: undefined }; D.voci[v.tipo].set(v.id, n); scrivi.set(n.k, n); });
    rifai = true;
  }
  const viste = new Set();
  for (const x of r.voci) {
    if (!D.voci[x.tipo]) continue;
    const k = x.tipo + '/' + x.dati.id, qui = D.voci[x.tipo].get(x.dati.id);
    viste.add(k);
    if (qui && qui.sporco && mandate.get(k) !== qui.dati.modificato) {
      // modificata di nuovo mentre la richiesta era in viaggio: tengo la mia e la rimando
      rifai = true;
      if (x.dati.modificato === mandate.get(k)) { const n = { ...qui, rev: x.rev }; D.voci[x.tipo].set(n.id, n); scrivi.set(k, n); }
      continue;
    }
    const n = { k, tipo: x.tipo, id: x.dati.id, dati: x.dati, rev: x.rev, sporco: false };
    if (!qui || JSON.stringify(qui.dati) !== JSON.stringify(x.dati)) cambiato = true;
    D.voci[x.tipo].set(n.id, n);
    scrivi.set(k, n);
  }
  for (const x of r.rifiutate || []) {
    const qui = D.voci[x.tipo] && D.voci[x.tipo].get(x.id);
    if (qui && qui.dati.modificato === mandate.get(qui.k)) { const n = { ...qui, rifiutata: x.motivo }; D.voci[x.tipo].set(n.id, n); scrivi.set(n.k, n); }
  }
  D.meta.da = r.rev;
  D.meta.archivio = r.archivio;
  D.meta.ultimaSync = Date.now();
  D.meta.ultimaCopia = r.ultimaCopia || '';

  // righe cancellate a mano dal foglio: me ne accorgo perché i conti non tornano
  const note = tutteLeVoci().filter(v => v.rev > 0);
  if (note.length === r.conteggio) { D.meta.mancanti = []; D.meta.confronto = -1; }
  else if (r.da > 0 && D.meta.confronto !== r.conteggio) { D.meta.da = 0; rifai = true; }   // richiedo l'elenco completo
  else if (!(r.da > 0)) {
    const via = note.filter(v => !viste.has(v.k));
    if (via.length <= Math.max(5, note.length * 0.1)) {
      via.forEach(v => {
        if (v.sporco) { const n = { ...v, rev: 0 }; D.voci[v.tipo].set(v.id, n); scrivi.set(n.k, n); rifai = true; }
        else { D.voci[v.tipo].delete(v.id); togli.push(v.k); scrivi.delete(v.k); cambiato = true; }
      });
      D.meta.mancanti = [];
    } else {
      // ne mancano troppe: potrebbe essere un errore, quindi non cancello niente e chiedo
      D.meta.mancanti = via.map(v => v.k);
      D.meta.confronto = r.conteggio;
    }
  }
  await registra([...scrivi.values()], togli, true);
  return cambiato;
}

/* Scelta dell'utente quando nel foglio mancano molte voci. */
async function risolviMancanti(rimetti) {
  const k = new Set(D.meta.mancanti), scrivi = [], togli = [];
  tutteLeVoci().filter(v => k.has(v.k)).forEach(v => {
    if (rimetti) { const n = { ...v, rev: 0, sporco: true }; D.voci[v.tipo].set(v.id, n); scrivi.push(n); }
    else { D.voci[v.tipo].delete(v.id); togli.push(v.k); }
  });
  D.meta.mancanti = []; D.meta.confronto = -1;
  await registra(scrivi, togli, true);
  avvisa('dati');
  sincronizza();
}

/* Prova il collegamento prima di salvarlo. */
async function collega(url, chiave) {
  url = url.trim(); chiave = chiave.trim();
  if (!urlValido(url) && !window.PROFILO) throw { tipo: 'indirizzo' };
  if (!chiave) throw { tipo: 'chiave' };
  await chiama(url, { chiave, azione: 'prova' });
  D.meta.url = url; D.meta.chiave = chiave;
  D.meta.da = 0;
  await registra(null, null, true);
  diffondi();
  await sincronizza();
}

/* ---------- file di backup ---------- */
const contenutoBackup = () => ({ app: 'Il Mio Tempo', versione: 2, creato: new Date().toISOString(),
  voci: Object.fromEntries(TIPI.map(t => [t, [...D.voci[t].values()].map(v => v.dati)])) });

/* Aggiunge quello che manca e aggiorna solo le voci più vecchie di quelle del file. Non cancella niente. */
async function importa(testo) {
  let b;
  try { b = JSON.parse(testo); } catch { b = null; }
  if (!b || b.app !== 'Il Mio Tempo' || b.versione !== 2 || !b.voci || typeof b.voci !== 'object') throw new Error('Questo file non è un backup di questa app.');
  const scrivi = [];
  let nuove = 0, aggiornate = 0;
  for (const t of TIPI) for (const d of Array.isArray(b.voci[t]) ? b.voci[t] : []) {
    if (!d || typeof d.id !== 'string' || !d.id || !Date.parse(d.modificato)) continue;
    const qui = D.voci[t].get(d.id);
    if (qui && Date.parse(qui.dati.modificato) >= Date.parse(d.modificato)) continue;
    qui ? aggiornate++ : nuove++;
    scrivi.push({ k: t + '/' + d.id, tipo: t, id: d.id, dati: normale(t, d), rev: qui ? qui.rev : 0, sporco: true });
  }
  await registra(scrivi);
  scrivi.forEach(v => D.voci[v.tipo].set(v.id, v));
  diffondi();
  avvisa('dati');
  sincronizzaTraPoco();
  return { nuove, aggiornate };
}
/* Garantisce che una voce importata abbia tutti i campi che le schermate si aspettano. */
const MODELLI = {
  task: { titolo: '', area: '', stato: 'fare', quando: '', note: '', fatto_il: '' },
  spese: { data: '', importo: null, categoria: '', nota: '' },
  allenamenti: { data: '', tipo: '', ore: null, split: '', macchina: '', km: null, rpe: null, esercizi: [], nota: '' }
};
const normale = (t, d) => ({ creato: d.modificato, eliminato: false, extra: {}, ...MODELLI[t], ...d });

/* ---------- avvio ---------- */
async function avviaDati() {
  bancaDati = await apriBanca();
  await carica();
  D.pronto = true;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  addEventListener('online', () => { falliti = 0; avvisa('stato'); sincronizzaTraPoco(300); });
  addEventListener('offline', () => avvisa('stato'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { falliti = 0; sincronizzaTraPoco(200); } });
  setInterval(() => { if (!document.hidden && !falliti) sincronizza(); }, 60000);
  sincronizzaTraPoco(200);
}
