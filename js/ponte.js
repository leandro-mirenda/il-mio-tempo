'use strict';
/* PONTE. La tua app originale salva i dati con window.claude.use('db'). Qui c'è un archivio con gli stessi comandi, che però
   tiene tutto sul dispositivo (IndexedDB) e poi si sincronizza con il foglio Google. L'app non si accorge della differenza.
   Una voce "sporca" è una voce cambiata qui e non ancora confermata da Google; "base" è l'ultima versione concordata,
   e serve a unire le modifiche quando la stessa voce è stata cambiata in due posti. */
const PONTE = (() => {
  const TIPI = ['registro', 'task', 'offerte', 'mazzi', 'benessere', 'giornata', 'fatti', 'recap', 'impostazioni', 'mappa', 'altri'];
  const COLLEZIONI = { todo: 'task', offerte: 'offerte', mazzi: 'mazzi', benessere: 'benessere', giornata: 'giornata', tasks: 'fatti', recap: 'recap', settings: 'impostazioni', debug: 'locale' };
  const CHIAVE_DENTRO = { task: 'id', mazzi: 'id', benessere: 'date', giornata: 'date', fatti: 'date', recap: 'date' };   // campo che ripete il codice della voce
  const UTENTE = 'io', MAPPA = 'data/users/' + UTENTE + '/profile';
  const VOCI = new Map([...TIPI, 'locale'].map(t => [t, new Map()]));
  const meta = { url: '', chiave: '', da: 0, archivio: '', ultimaSync: 0, ultimaCopia: '', ultimeTabelle: '', mancanti: [], confronto: -1, problemi: [] };
  const stato = { inCorso: false, errore: '', dettaglio: '', falliti: 0 };
  let pronto = false, contatore = 0;

  /* ---------- archivio sul dispositivo ---------- */
  let banca = null;
  const promessa = r => new Promise((si, no) => { r.onsuccess = () => si(r.result); r.onerror = () => no(r.error); });
  function apriBanca() {
    const r = indexedDB.open('il-mio-tempo-app' + (window.PROFILO ? '-' + window.PROFILO : ''), 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      // "voci" era della prima versione di prova: resta com'è, non si cancella niente
      for (const n of ['voci', 'meta', 'documenti']) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: 'k' });
    };
    r.onblocked = () => avvisa('bloccato');
    return promessa(r);
  }
  /* Scrive tutto insieme: o riesce tutto, o non cambia niente. */
  function registra(voci, togli, conMeta) {
    return new Promise((si, no) => {
      const t = banca.transaction(['documenti', 'meta'], 'readwrite'), s = t.objectStore('documenti');
      (voci || []).forEach(v => { const { n, ...x } = v; s.put(x); });
      (togli || []).forEach(k => s.delete(k));
      if (conMeta) t.objectStore('meta').put({ k: 'meta2', ...meta });
      t.oncomplete = () => si();
      t.onerror = t.onabort = () => no(Object.assign(new Error('Salvataggio sul dispositivo non riuscito'), { code: 'internal', causa: t.error }));
    });
  }
  async function carica() {
    const t = banca.transaction(['documenti', 'meta']), m = t.objectStore('meta');
    const [voci, nuovo, vecchio] = await Promise.all([promessa(t.objectStore('documenti').getAll()), promessa(m.get('meta2')), promessa(m.get('meta'))]);
    const cambiati = new Set(), visti = new Set();
    voci.forEach(v => {
      if (!VOCI.has(v.tipo)) return;
      visti.add(v.k);
      const q = VOCI.get(v.tipo).get(v.id);
      if (q && q.rev === v.rev && q.modificato === v.modificato && q.sporco === v.sporco) return;
      metti(v); cambiati.add(v.tipo);
    });
    VOCI.forEach((m, t) => m.forEach((v, id) => { if (!visti.has(v.k)) { m.delete(id); cambiati.add(t); } }));
    if (nuovo) { delete nuovo.k; Object.assign(meta, nuovo); }
    else if (vecchio) { meta.url = vecchio.url || ''; meta.chiave = vecchio.chiave || ''; }   // il collegamento fatto nella prima versione resta valido
    return cambiati;
  }
  const metti = v => { v.n = ++contatore; VOCI.get(v.tipo).set(v.id, v); return v; };

  /* ---------- avvisi ---------- */
  const ascoltatori = [];
  const avvisa = cosa => ascoltatori.forEach(f => { try { f(cosa); } catch (e) { console.error(e); } });
  const canale = 'BroadcastChannel' in window ? new BroadcastChannel('il-mio-tempo-ponte' + (window.PROFILO || '')) : null;
  if (canale) canale.onmessage = () => inFila(async () => { notifica(await carica()); avvisa('stato'); });   // un'altra finestra dell'app ha salvato
  const diffondi = () => { if (canale) canale.postMessage(1); };

  /* ---------- confronti e unione ---------- */
  const copia = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
  const oggetto = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const ordinato = v => Array.isArray(v) ? v.map(ordinato) : oggetto(v) ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, ordinato(v[k])])) : v;
  const testoDi = v => v === undefined ? '' : JSON.stringify(ordinato(v));
  // nel foglio una cella vuota e un campo mancante sono la stessa cosa
  const forma = d => testoDi(d && Object.fromEntries(Object.entries(d).filter(([, v]) => v !== '' && v !== null)));
  const uguali = (a, b) => forma(a) === forma(b);

  /* base = com'era, mio = come l'ho cambiato qui, suo = come è stato cambiato altrove. Se hanno toccato cose diverse restano entrambe;
     se hanno toccato la stessa, vince la modifica più recente. */
  function unisci(base, mio, suo, vinceMio) {
    const b = testoDi(base), m = testoDi(mio), s = testoDi(suo);
    if (m === s || m === b) return suo;
    if (s === b) return mio;
    if (Array.isArray(mio) && Array.isArray(suo)) return unisciListe(Array.isArray(base) ? base : [], mio, suo, vinceMio);
    if (oggetto(mio) && oggetto(suo)) {
      // la stessa carta di studio creata in due posti: quella mai studiata non cancella le risposte già date
      if (!oggetto(base) && 'box' in mio && 'box' in suo && (mio.n || 0) !== (suo.n || 0)) return (mio.n || 0) > (suo.n || 0) ? mio : suo;
      const o = {}, bb = oggetto(base) ? base : {};
      for (const k of new Set([...Object.keys(suo), ...Object.keys(mio)])) { const v = unisci(bb[k], mio[k], suo[k], vinceMio); if (v !== undefined) o[k] = v; }
      return o;
    }
    return vinceMio ? mio : suo;
  }
  function unisciListe(base, mio, suo, vinceMio) {
    const tutti = [...base, ...mio, ...suo];
    let chiave = null;
    if (tutti.every(oggetto)) {
      const c = ['id', 'd', 'k', 't', 'ts', 'date', 'nome', 'titolo'].find(c => [base, mio, suo].every(l => l.every(x => ['string', 'number'].includes(typeof x[c])) && new Set(l.map(x => x[c])).size === l.length));
      if (c) chiave = x => x[c];
    } else if (tutti.every(x => typeof x === 'string')) chiave = x => x;
    if (!chiave) return vinceMio ? mio : suo;
    const mappa = l => new Map(l.map(x => [chiave(x), x])), B = mappa(base), M = mappa(mio), S = mappa(suo), fuori = [];
    for (const k of new Set([...M.keys(), ...S.keys()])) {
      if (M.has(k) && S.has(k)) fuori.push(unisci(B.get(k), M.get(k), S.get(k), vinceMio));
      else {   // c'è solo da una parte: aggiunta oppure tolta dall'altra. Si toglie solo se di qua non era stata cambiata.
        const c = M.has(k) ? M.get(k) : S.get(k);
        if (!B.has(k) || testoDi(B.get(k)) !== testoDi(c)) fuori.push(c);
      }
    }
    return fuori;
  }
  function unisciVoce(qui, x) {
    const vinceMio = (Date.parse(qui.modificato) || 0) >= (Date.parse(x.modificato) || 0), base = qui.base || null;
    const n = { k: qui.k, tipo: qui.tipo, id: qui.id, rev: x.rev, sporco: true, unito: true, base: { dati: x.dati, eliminato: x.eliminato }, modificato: qui.modificato };
    const mioUguale = base && uguali(qui.dati, base.dati), suoUguale = base && uguali(x.dati, base.dati);
    if (qui.eliminato && x.eliminato) Object.assign(n, { dati: x.dati, eliminato: true });
    else if (qui.eliminato) Object.assign(n, suoUguale ? { dati: x.dati, eliminato: true } : { dati: x.dati, eliminato: false });   // cambiata altrove mentre la toglievo: resta
    else if (x.eliminato) Object.assign(n, mioUguale ? { dati: x.dati, eliminato: true } : { dati: qui.dati, eliminato: false });
    else Object.assign(n, { dati: unisci(base ? base.dati : undefined, qui.dati, x.dati, vinceMio), eliminato: false });
    if (n.eliminato === x.eliminato && uguali(n.dati, x.dati)) return pulita(x);
    return n;
  }
  const pulita = x => ({ k: x.tipo + '/' + x.id, tipo: x.tipo, id: x.id, dati: x.dati, eliminato: !!x.eliminato, modificato: x.modificato, rev: x.rev, sporco: false, base: null });

  /* ---------- scritture ---------- */
  let fila = Promise.resolve();
  const inFila = f => { const p = fila.then(f); fila = p.catch(() => {}); return p; };   // una alla volta, così non si sovrappongono
  const errore = (code, m) => Object.assign(new Error(m), { code });

  function nuovaVoce(tipo, id, dati) {   // dati = null vuol dire "togli"
    const q = VOCI.get(tipo).get(id);
    if (dati === null) { if (!q || q.eliminato) return null; }
    else {
      const c = CHIAVE_DENTRO[tipo];
      if (c && dati[c] === id) delete dati[c];
      if (q && !q.eliminato && testoDi(q.dati) === testoDi(dati)) return null;
    }
    const ora = Math.max(Date.now(), q ? (Date.parse(q.modificato) || 0) + 1 : 0);
    return { k: tipo + '/' + id, tipo, id, dati: dati === null ? q.dati : dati, eliminato: dati === null, modificato: new Date(ora).toISOString(), rev: q ? q.rev : 0,
      sporco: tipo !== 'locale', base: q ? (q.sporco ? q.base : { dati: q.dati, eliminato: q.eliminato }) : null, unito: !!(q && q.sporco && q.unito) };
  }
  const GIORNO = /^days\/(\d{4}-\d{2}-\d{2})$/;
  /* Un giorno dell'app contiene una lista di voci (spese, ore, allenamenti). Qui e nel foglio ogni voce sta per conto suo. */
  function vociDelGiorno(giorno, doc) {
    const entrate = doc && Array.isArray(doc.entries) ? doc.entries.filter(oggetto) : [], ci = new Set(), fuori = [];
    entrate.forEach(e => {
      const { id: suo, ...resto } = e, id = suo ? String(suo) : crypto.randomUUID();
      ci.add(id);
      fuori.push(nuovaVoce('registro', id, { ...resto, data: giorno }));
    });
    VOCI.get('registro').forEach(v => { if (!v.eliminato && v.dati.data === giorno && !ci.has(v.id)) fuori.push(nuovaVoce('registro', v.id, null)); });
    return fuori.filter(Boolean);
  }
  async function applicaScrittura(voci) {
    if (!voci.length) return;
    await registra(voci);
    voci.forEach(metti);
    notifica(new Set(voci.map(v => v.tipo)));
    diffondi();
    if (voci.some(v => v.sporco)) { avvisa('stato'); sincronizzaTraPoco(); }
  }
  const scrivi = (percorso, dati) => inFila(() => {
    const d = dati === null ? null : copia(dati), g = GIORNO.exec(percorso);
    if (d !== null && !oggetto(d)) throw errore('invalid_argument', 'Il documento deve essere un oggetto');
    if (g) return applicaScrittura(vociDelGiorno(g[1], d));
    const [tipo, id] = doveSta(percorso);
    return applicaScrittura([nuovaVoce(tipo, id, d)].filter(Boolean));
  });
  const aggiorna = (percorso, campi) => inFila(() => {
    const ora = leggiDoc(percorso);
    if (!ora) throw errore('not_found', 'Il documento non esiste');
    const d = Object.assign(ora, copia(campi)), g = GIORNO.exec(percorso);
    if (g) return applicaScrittura(vociDelGiorno(g[1], d));
    const [tipo, id] = doveSta(percorso);
    return applicaScrittura([nuovaVoce(tipo, id, d)].filter(Boolean));
  });

  /* ---------- letture ---------- */
  function doveSta(percorso) {
    if (percorso === MAPPA) return ['mappa', 'profilo'];
    if (percorso.startsWith(MAPPA + '/')) return ['mappa', percorso.slice(MAPPA.length + 1)];
    const p = percorso.split('/');
    return p.length === 2 && COLLEZIONI[p[0]] ? [COLLEZIONI[p[0]], p[1]] : ['altri', percorso];
  }
  function doveStanno(collezione) {
    if (collezione.startsWith(MAPPA + '/')) return ['mappa', collezione.slice(MAPPA.length + 1) + '/'];
    return COLLEZIONI[collezione] ? [COLLEZIONI[collezione], ''] : ['altri', collezione + '/'];
  }
  function datiDi(v) {
    const d = copia(v.dati), c = CHIAVE_DENTRO[v.tipo];
    if (c && d[c] === undefined) d[c] = v.id;
    return d;
  }
  function giorni() {
    const g = new Map();
    VOCI.get('registro').forEach(v => { if (v.eliminato || !v.dati.data) return; const l = g.get(v.dati.data); l ? l.push(v) : g.set(v.dati.data, [v]); });
    return g;
  }
  function giornoIntero(data, voci) {
    voci.sort((a, b) => (a.dati.ts || 0) - (b.dati.ts || 0) || (a.id < b.id ? -1 : 1));
    return { date: data, entries: voci.map(v => { const { data: _, ...e } = copia(v.dati); return { id: v.id, ...e, nota: e.nota || '' }; }) };
  }
  function leggiDoc(percorso) {
    const g = GIORNO.exec(percorso);
    if (g) { const v = giorni().get(g[1]); return v ? giornoIntero(g[1], v) : null; }
    const [tipo, id] = doveSta(percorso), v = VOCI.get(tipo).get(id);
    return v && !v.eliminato ? datiDi(v) : null;
  }
  const firmaDoc = percorso => {
    const g = GIORNO.exec(percorso);
    if (g) return (giorni().get(g[1]) || []).map(v => v.n).join();
    const [tipo, id] = doveSta(percorso), v = VOCI.get(tipo).get(id);
    return v && !v.eliminato ? String(v.n) : '';
  };
  function righe(q) {
    let l;
    if (q.percorso === 'days') l = [...giorni()].map(([d, v]) => ({ id: d, firma: v.map(x => x.n).sort().join(), campo: c => c === 'date' ? d : undefined, leggi: () => giornoIntero(d, v) }));
    else {
      const [tipo, prefisso] = doveStanno(q.percorso);
      l = [];
      VOCI.get(tipo).forEach(v => {
        if (v.eliminato || !v.id.startsWith(prefisso)) return;
        const id = v.id.slice(prefisso.length);
        if (tipo === 'mappa' && !prefisso || id.includes('/')) return;
        l.push({ id, firma: String(v.n), campo: c => v.dati[c] !== undefined ? v.dati[c] : c === CHIAVE_DENTRO[tipo] ? v.id : undefined, leggi: () => datiDi(v) });
      });
    }
    if (q.ordine) {
      const [c, verso] = q.ordine, s = verso === 'desc' ? -1 : 1;
      l = l.map(x => [x.campo(c), x]).filter(x => x[0] !== undefined && x[0] !== null).sort((a, b) => a[0] < b[0] ? -s : a[0] > b[0] ? s : a[1].id < b[1].id ? -s : s).map(x => x[1]);
    } else l.sort((a, b) => a.id < b.id ? -1 : 1);
    return q.quanti ? l.slice(0, q.quanti) : l;
  }

  /* ---------- gli stessi comandi del database di Claude ---------- */
  const osservatori = new Set();
  const fotoDoc = (percorso, dati) => ({ id: percorso.split('/').pop(), exists: dati !== null, ref: doc(percorso), data: () => dati === null ? undefined : copia(dati) });
  function fotoLista(q, l, prima) {
    const d = r => { let x; return { id: r.id, exists: true, ref: doc(q.percorso + '/' + r.id), data: () => copia(x || (x = r.leggi())) }; };
    const docs = l.map(d);
    return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f), docChanges: () => {
      const c = [], ora = new Set(l.map(r => r.id));
      l.forEach((r, i) => { const f = prima.get(r.id); if (f === undefined) c.push({ type: 'added', doc: docs[i] }); else if (f !== r.firma) c.push({ type: 'modified', doc: docs[i] }); });
      prima.forEach((_, id) => { if (!ora.has(id)) c.push({ type: 'removed', doc: { id, exists: false, data: () => undefined } }); });
      return c;
    } };
  }
  function osserva(tipo, controlla, cb) {
    const o = { tipo, attivo: true, gira() { if (!o.attivo) return; let s; try { s = controlla(); } catch (e) { console.error(e); return; } if (s) try { cb(s); } catch (e) { setTimeout(() => { throw e; }); } } };
    osservatori.add(o);
    Promise.resolve().then(() => o.gira());
    return () => { o.attivo = false; osservatori.delete(o); };
  }
  function notifica(tipi) { if (tipi && tipi.size) [...osservatori].forEach(o => { if (tipi.has(o.tipo)) o.gira(); }); }
  function doc(percorso) {
    percorso = String(percorso).replace(/^\/+|\/+$/g, '');
    return {
      id: percorso.split('/').pop(), path: percorso,
      get: async () => { await fila; return fotoDoc(percorso, leggiDoc(percorso)); },
      set: (d, o) => o && o.merge && leggiDoc(percorso) ? aggiorna(percorso, d) : scrivi(percorso, d),
      update: d => aggiorna(percorso, d),
      delete: () => scrivi(percorso, null),
      collection: n => collezione(percorso + '/' + n),
      onSnapshot(cb) { let prima = null; return osserva(GIORNO.test(percorso) ? 'registro' : doveSta(percorso)[0], () => { const f = firmaDoc(percorso); if (f === prima) return null; prima = f; return fotoDoc(percorso, leggiDoc(percorso)); }, cb); }
    };
  }
  function collezione(percorso, q) {
    q = q || { percorso: String(percorso).replace(/^\/+|\/+$/g, '') };
    return {
      path: q.percorso,
      doc: id => doc(q.percorso + '/' + (id || crypto.randomUUID())),
      add: async d => { const r = doc(q.percorso + '/' + crypto.randomUUID()); await r.set(d); return r; },
      orderBy: (campo, verso) => collezione(null, { ...q, ordine: [campo, verso || 'asc'] }),
      limit: n => collezione(null, { ...q, quanti: n }),
      get: async () => { await fila; return fotoLista(q, righe(q), new Map()); },
      onSnapshot(cb) {
        let prima = null;
        return osserva(q.percorso === 'days' ? 'registro' : doveStanno(q.percorso)[0], () => {
          const l = righe(q), ora = new Map(l.map(r => [r.id, r.firma]));
          if (prima && prima.size === ora.size && l.every(r => prima.get(r.id) === r.firma)) return null;
          const s = fotoLista(q, l, prima || new Map()); prima = ora; return s;
        }, cb);
      }
    };
  }
  const db = { doc, collection: n => collezione(n) };

  /* Salvare un file: sull'iPhone si apre il menu di condivisione (Salva su File), sul Mac parte lo scaricamento. */
  async function salvaFile({ filename, data }) {
    const file = new File([data], filename, { type: /\.json$/.test(filename) ? 'application/json' : 'text/plain' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (e) { throw errore(e.name === 'AbortError' ? 'declined' : 'internal', e.message); }
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = filename;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    return { status: 'saved' };
  }
  // Claude dentro l'app ("sample") e i collegamenti a Calendario e Drive ("mcp") qui non esistono: l'app sa già farne a meno
  window.claude = { use: async nome => { await avvio; return { db, user: { id: async () => UTENTE }, downloads: { save: salvaFile } }[nome] || null; } };

  /* ---------- sincronizzazione ---------- */
  const collegato = () => !!(meta.url && meta.chiave);
  const urlValido = u => /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/.test(u);
  const tutte = () => TIPI.flatMap(t => [...VOCI.get(t).values()]);
  const daInviare = () => tutte().filter(v => v.sporco).length;
  const rifiutate = () => tutte().filter(v => v.rifiutata);
  let attesa = null, rifai = false, falliti = 0, corsa = null, fresco = true;   // fresco = rileggi davvero il foglio, senza la risposta veloce
  function sincronizzaTraPoco(ms = 1200) { clearTimeout(attesa); attesa = setTimeout(sincronizza, ms); }

  async function chiama(url, corpo) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 90000);
    let testo;
    try {
      // testo semplice e senza cookie: così il browser non chiede permessi preliminari che Google non sa dare
      const r = await fetch(url, { method: 'POST', body: JSON.stringify({ v: 2, ...corpo }), credentials: 'omit', cache: 'no-store', signal: stop.signal });
      testo = await r.text();
    } catch { throw { tipo: 'rete' }; }
    finally { clearTimeout(timer); }
    let j;
    try { j = JSON.parse(testo); } catch { throw { tipo: 'risposta' }; }
    if (!j || !j.ok) throw { tipo: j && j.errore === 'chiave' ? 'chiave' : 'script', dettaglio: j && j.dettaglio || '' };
    return j;
  }
  /* Le modifiche partono a gruppi, così anche la prima importazione non è una richiesta enorme. */
  function gruppo() {
    const g = [];
    let peso = 0, resto = false;
    for (const v of tutte()) {
      if (!v.sporco || v.rifiutata) continue;
      const m = { tipo: v.tipo, id: v.id, base: v.rev, dati: v.dati, eliminato: v.eliminato, modificato: v.modificato, unito: !!v.unito };
      const p = JSON.stringify(m).length;
      if (g.length && (g.length >= 400 || peso + p > 600000)) { resto = true; break; }
      g.push(m); peso += p;
    }
    return [g, resto];
  }
  function sincronizza(subito) {
    clearTimeout(attesa);
    if (subito === true) fresco = true;
    if (!pronto || !collegato()) return Promise.resolve();
    if (corsa) { rifai = true; return corsa; }
    if (navigator.onLine === false) { avvisa('stato'); return Promise.resolve(); }
    corsa = lavora().finally(() => { corsa = null; avvisa('stato'); });
    return corsa;
  }
  async function lavora() {
    stato.inCorso = true; avvisa('stato');
    try {
      for (let giro = 0; giro < 60; giro++) {
        rifai = false;
        const [modifiche, resto] = gruppo();
        const r = await chiama(meta.url, { chiave: meta.chiave, azione: 'sincronizza', da: meta.da, quante: tutte().filter(v => v.rev > 0).length, avvisi: meta.problemi.length, fresco, modifiche });
        fresco = false;
        await inFila(() => applica(r, new Map(modifiche.map(m => [m.tipo + '/' + m.id, m.modificato]))));
        if (!rifai && !resto) break;
      }
      stato.errore = ''; stato.dettaglio = ''; stato.falliti = falliti = 0;
    } catch (e) {
      stato.errore = e && e.tipo || 'interno';
      stato.dettaglio = e && (e.dettaglio || e.message) || '';
      if (stato.errore === 'interno') console.error(e);
      stato.falliti = ++falliti;
      if (!document.hidden) sincronizzaTraPoco(Math.min(300000, 15000 * 2 ** falliti));
    } finally { stato.inCorso = false; }
  }

  /* Mette insieme la risposta di Google e quello che c'è qui. */
  async function applica(r, mandate) {
    meta.ultimaSync = Date.now();
    meta.ultimaCopia = r.ultimaCopia || meta.ultimaCopia;
    meta.ultimeTabelle = r.ultimeTabelle || meta.ultimeTabelle;
    if (r.invariato) { await registra(null, null, true); return; }
    const scrivi = new Map(), togli = [], cambiati = new Set();
    const cambia = (v, prima) => { if (!prima || prima.eliminato !== v.eliminato || testoDi(prima.dati) !== testoDi(v.dati)) cambiati.add(v.tipo); else v.uguale = prima.n; scrivi.set(v.k, v); };
    const qui = x => scrivi.get(x.tipo + '/' + x.id) || VOCI.get(x.tipo).get(x.id);
    if (meta.archivio && meta.archivio !== r.archivio) {
      // è stato collegato un altro foglio: tutto quello che c'è qui va mandato anche lì
      tutte().forEach(v => cambia({ ...v, rev: 0, sporco: true, base: null, rifiutata: undefined }, v));
      rifai = true;
    }
    const viste = new Set((r.problemi || []).map(p => p.k).filter(Boolean));
    for (const x of r.voci || []) {
      if (!TIPI.includes(x.tipo)) continue;
      const k = x.tipo + '/' + x.id, q = qui(x);
      viste.add(k);
      if (q && q.sporco && mandate.get(k) !== q.modificato) {
        // cambiata di nuovo mentre la richiesta era in viaggio, oppure non ancora mandata
        if (x.modificato === mandate.get(k)) cambia({ ...q, rev: x.rev, base: { dati: x.dati, eliminato: x.eliminato }, unito: false }, q);
        else if (x.rev !== q.rev || !q.base) cambia(unisciVoce(q, x), q);
        rifai = true;
        continue;
      }
      cambia(pulita(x), q);
    }
    for (const x of r.conflitti || []) {
      if (!TIPI.includes(x.tipo)) continue;
      viste.add(x.tipo + '/' + x.id);
      const q = qui(x);
      cambia(q && q.sporco ? unisciVoce(q, x) : pulita(x), q);
      rifai = true;
    }
    for (const x of r.rifiutate || []) {
      const q = VOCI.has(x.tipo) && qui(x);
      if (q && q.modificato === mandate.get(q.k)) scrivi.set(q.k, { ...q, rifiutata: x.motivo, uguale: q.n });
    }
    Object.assign(meta, { da: r.rev, archivio: r.archivio, problemi: r.problemi || [] });

    // righe cancellate a mano dal foglio: me ne accorgo perché i conti non tornano
    const note = tutte().map(v => scrivi.get(v.k) || v).concat([...scrivi.values()].filter(v => !VOCI.get(v.tipo).has(v.id))).filter(v => v.rev > 0);
    if (note.length === r.conteggio) { meta.mancanti = []; meta.confronto = -1; }
    else if (r.da > 0 && meta.confronto !== r.conteggio) { meta.da = 0; rifai = true; }   // richiedo l'elenco completo
    else if (!(r.da > 0)) {
      const via = note.filter(v => !viste.has(v.k));
      meta.confronto = r.conteggio;
      if (via.length <= Math.max(5, note.length * 0.05)) {
        via.forEach(v => {
          if (v.sporco) { scrivi.set(v.k, { ...v, rev: 0, base: null, uguale: v.n }); rifai = true; }
          else { togli.push(v.k); scrivi.delete(v.k); cambiati.add(v.tipo); }
        });
        meta.mancanti = [];
      } else meta.mancanti = via.map(v => v.k);   // ne mancano troppe: potrebbe essere un errore, quindi non cancello niente e chiedo
    }
    const voci = [...scrivi.values()].map(({ uguale, ...v }) => [v, uguale]);
    await registra(voci.map(x => x[0]), togli, true);
    voci.forEach(([v, uguale]) => { metti(v); if (uguale) v.n = uguale; });   // stesso contenuto: l'app non va ridisegnata
    togli.forEach(k => { const i = k.indexOf('/'); VOCI.get(k.slice(0, i)).delete(k.slice(i + 1)); });
    if (voci.length || togli.length) diffondi();
    notifica(cambiati);
  }

  /* Scelta dell'utente quando nel foglio mancano molte voci. */
  const risolviMancanti = rimetti => inFila(async () => {
    const k = new Set(meta.mancanti), l = tutte().filter(v => k.has(v.k));
    meta.mancanti = []; meta.confronto = -1;
    if (rimetti) { const n = l.map(v => ({ ...v, rev: 0, sporco: true, base: null })); await registra(n, null, true); n.forEach(metti); }
    else { await registra(null, l.map(v => v.k), true); l.forEach(v => VOCI.get(v.tipo).delete(v.id)); notifica(new Set(l.map(v => v.tipo))); }
    sincronizzaTraPoco(50);
  });
  /* Prova il collegamento prima di salvarlo. */
  async function collega(url, chiave) {
    url = url.trim(); chiave = chiave.trim();
    if (!urlValido(url) && !window.PROFILO) throw { tipo: 'indirizzo' };
    if (!chiave) throw { tipo: 'chiave' };
    await chiama(url, { chiave, azione: 'prova' });
    Object.assign(meta, { url, chiave, da: 0 });
    await registra(null, null, true);
    diffondi();
    await sincronizza();
    if (stato.errore) throw { tipo: stato.errore, dettaglio: stato.dettaglio };
  }
  const copiaSuDrive = async () => { const r = await chiama(meta.url, { chiave: meta.chiave, azione: 'copia' }); meta.ultimaCopia = r.ultimaCopia; await registra(null, null, true); avvisa('stato'); };

  /* Tabelle Soldi e Tempo nel Drive. "prepara" dà la firma dei dati di adesso e la funzione che crea i due file Excel.
     Si mandano solo dopo aver sincronizzato, così un dispositivo rimasto indietro non riporta le tabelle a com'erano. */
  async function inviaTabelle(prepara, forza) {
    await avvio;
    if (!collegato() || navigator.onLine === false) throw { tipo: 'rete' };
    await sincronizza();
    if (stato.errore) throw { tipo: stato.errore, dettaglio: stato.dettaglio };
    if (tutte().some(v => v.sporco && !v.rifiutata) || meta.mancanti.length) throw { tipo: 'attesa' };
    const { firma, crea } = prepara(), corpo = { chiave: meta.chiave, azione: 'tabelle', da: meta.da, firma, forza: !!forza };
    let r = await chiama(meta.url, corpo);
    if (r.esito === 'serve') r = await chiama(meta.url, { ...corpo, file: await crea() });
    if (r.esito === 'indietro') throw { tipo: 'attesa' };
    meta.ultimeTabelle = r.ultimeTabelle || meta.ultimeTabelle;
    await registra(null, null, true);
    avvisa('stato');
    return r.esito;
  }

  /* Buste paga e calendari: lo script li legge soltanto. Il PDF resta sul dispositivo il tempo di leggerne i numeri. */
  async function leggi(azione, altro) {
    await avvio;
    if (!collegato() || navigator.onLine === false) throw { tipo: 'rete' };
    return chiama(meta.url, { ...altro, chiave: meta.chiave, azione });
  }
  const bustePaga = async id => { const r = await leggi('bustepaga', id ? { id } : {}); return id ? r.pdf : r.file; };
  const calendario = async (quale, da, a) => (await leggi('calendario', { quale, da, a })).eventi;
  /* Prima di importare o correggere qualcosa il dispositivo deve essere aggiornato: altrimenti lavorerebbe su dati vecchi. */
  async function allineato() {
    await avvio;
    if (!collegato() || navigator.onLine === false) throw { tipo: 'rete' };
    await sincronizza();
    if (stato.errore) throw { tipo: stato.errore, dettaglio: stato.dettaglio };
    if (meta.mancanti.length) throw { tipo: 'attesa' };
  }
  const esiste = (t, id) => VOCI.get(t).has(id);   // anche se è stata eliminata

  /* ---------- copia completa in un file ---------- */
  const copiaCompleta = () => JSON.stringify({ app: 'Il Mio Tempo', versione: 3, creato: new Date().toISOString(),
    voci: tutte().filter(v => !v.eliminato).map(v => ({ tipo: v.tipo, id: v.id, dati: v.dati, modificato: v.modificato })) });
  /* Aggiunge quello che manca e aggiorna solo le voci più vecchie di quelle del file. Non cancella niente. */
  const caricaCopia = testo => inFila(async () => {
    let b;
    try { b = JSON.parse(testo); } catch { b = null; }
    if (!b || b.app !== 'Il Mio Tempo' || b.versione !== 3 || !Array.isArray(b.voci)) throw new Error('Questo file non è una copia completa di questa app.');
    const nuove = [];
    let aggiunte = 0;
    for (const x of b.voci) {
      if (!x || !TIPI.includes(x.tipo) || typeof x.id !== 'string' || !x.id || !oggetto(x.dati) || !Date.parse(x.modificato)) continue;
      const q = VOCI.get(x.tipo).get(x.id);
      if (q && (Date.parse(q.modificato) >= Date.parse(x.modificato) || !q.eliminato && uguali(q.dati, x.dati))) continue;
      const v = nuovaVoce(x.tipo, x.id, copia(x.dati));
      if (!v) continue;
      v.modificato = new Date(x.modificato).toISOString();
      nuove.push(v);
      if (!q) aggiunte++;
    }
    await applicaScrittura(nuove);
    return { nuove: aggiunte, aggiornate: nuove.length - aggiunte };
  });

  const avvio = (async () => {
    banca = await apriBanca();
    banca.onversionchange = () => banca.close();
    await carica();
    pronto = true;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  })();
  avvio.then(() => {
    addEventListener('online', () => { falliti = 0; sincronizza(true); });
    addEventListener('offline', () => avvisa('stato'));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { falliti = 0; sincronizza(true); } else if (daInviare()) sincronizza(); });
    setInterval(() => { if (!document.hidden && !stato.errore) sincronizza(); }, 60000);
  }, () => {});

  return { avvio, meta, stato, db, collegato, sincronizza, collega, daInviare, rifiutate, risolviMancanti, copiaSuDrive, inviaTabelle, bustePaga, calendario, allineato, esiste, ordinato, copiaCompleta, caricaCopia, salvaFile,
    ascolta: f => ascoltatori.push(f), quante: t => [...VOCI.get(t).values()].filter(v => !v.eliminato).length, voce: (t, id) => { const v = VOCI.get(t).get(id); return v && !v.eliminato ? copia(v.dati) : null; },
    prova: { unisci, VOCI, uguali } };
})();
