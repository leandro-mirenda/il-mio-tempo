'use strict';
/* CORNICE. Apre la tua app (cifrata in app.bin), mostra lo stato della sincronizzazione e il collegamento a Google. */
const IMT = (() => {
  const P = PONTE, $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CSS_FONT = 'https://fonts.googleapis.com/css2?family=Lexend:wght@300..800&display=swap';
  const LIBRERIE = { 'd3/7.8.5/d3.min.js': 'sha384-su5kReKyYlIFrI62mbQRKXHzFobMa7BHp1cK6julLPbnYcCW9NIZKJiTODjLPeDh', 'gsap/3.12.5/gsap.min.js': 'sha384-g4NTh/Iv5PPU4xPyhEWqPcwtNXOvdaDI8LLnyYfyNZOjKJeYQyjzQ9X5275eBjpt' };
  let montata = false, nuovaVersione = false, versione = '', registrazione = null;

  /* ---------- apertura dell'app cifrata ---------- */
  const daBase64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  async function decifra(codice) {
    const r = await fetch('app.bin');
    if (!r.ok) throw new Error('Manca un pezzo dell\'app: riaprila quando hai internet.');
    const b = new Uint8Array(await r.arrayBuffer()), testo = t => new TextEncoder().encode(t), c = crypto.subtle;
    const k = await c.importKey('raw', daBase64(codice), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const [cifra, firma] = await Promise.all(['cifra', 'firma'].map(n => c.sign('HMAC', k, testo(n))));
    const iv = b.slice(0, 16), sigillo = b.slice(16, 48), corpo = b.slice(48), insieme = new Uint8Array(16 + corpo.length);
    insieme.set(iv); insieme.set(corpo, 16);
    if (!await c.verify('HMAC', await c.importKey('raw', firma, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']), sigillo, insieme)) throw new Error('Il codice dell\'app nel foglio (Impostazioni, riga _app) non è quello giusto.');
    const chiaro = await c.decrypt({ name: 'AES-CBC', iv }, await c.importKey('raw', cifra, 'AES-CBC', false, ['decrypt']), corpo);
    return new Response(new Blob([chiaro]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  const pausa = ms => new Promise(f => setTimeout(f, ms));
  async function monta(codice) {
    if (montata) return;
    montata = true;
    const radice = document.documentElement, mostra = () => { if (radice.classList.contains('imt-monto')) radice.classList.replace('imt-monto', 'imt-pronta'); };
    try {
      const d = new DOMParser().parseFromString(await decifra(codice), 'text/html');
      // gli script letti così non partono da soli: li ricreo e li avvio nell'ordine giusto
      const script = [...d.querySelectorAll('script')].filter(x => !x.type || x.type === 'text/javascript'), posti = [];
      script.forEach((x, i) => { const segno = d.createElement('i'); segno.hidden = true; segno.dataset.script = i; x.replaceWith(segno); });
      // l'app si monta di nascosto e compare già in ordine e con i dati: prima si vedeva per un attimo tutta da sistemare
      radice.classList.add('imt-monto');
      setTimeout(mostra, 4000);   // se qualcosa si blocca, si mostra lo stesso
      document.head.append(...[...d.head.children].filter(x => x.matches('style')));
      document.body.className = d.body.className;
      document.body.replaceChildren(...[...d.head.querySelectorAll('[data-script]')], ...d.body.childNodes, crea('<div class="modal-overlay" id="imtOv"></div>'));
      for (let i = 0; i < script.length; i++) {
        const v = script[i], n = document.createElement('script');
        for (const a of v.attributes) n.setAttribute(a.name, a.value);
        const attesa = v.src ? new Promise(f => { n.onload = n.onerror = f; }) : null;
        if (!v.src) n.textContent = v.textContent;
        document.querySelector(`[data-script="${i}"]`).replaceWith(n);
        await attesa;
      }
      stato();
      await Promise.race([Promise.all([pausa(60), document.fonts.ready]), pausa(800)]);   // il tempo di scrivere i dati e il carattere
      mostra();
    } catch (e) { radice.classList.remove('imt-monto'); montata = false; throw e; }
  }
  const crea = h => { const t = document.createElement('template'); t.innerHTML = h; return t.content.firstElementChild; };

  /* La Mappa vive in un riquadro a parte: le passo librerie e font già pronti, così si apre anche offline. */
  async function mappa(html) {
    for (const [f, integrity] of Object.entries(LIBRERIE)) {
      const url = 'https://cdnjs.cloudflare.com/ajax/libs/' + f;
      try { const t = await (await fetch(url, { integrity })).text(); html = html.replace(`<script src="${url}"></script>`, () => '<script>' + t.replace(/<\/script/gi, '<\\/script') + '</script>'); }
      catch (e) { console.error('Libreria non disponibile', f, e); }
    }
    try {
      let css = await (await fetch(CSS_FONT)).text();
      const m = /\/\* latin \*\/[^}]*?url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/.exec(css);
      const b = new Blob([await (await fetch(m[1])).arrayBuffer()], { type: 'font/woff2' }), dati = await new Promise((s, n) => { const l = new FileReader(); l.onload = () => s(l.result); l.onerror = n; l.readAsDataURL(b); });
      css = '@font-face{font-family:Lexend;font-weight:300 800;src:url(' + dati + ') format("woff2")}';
      html = html.replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]*>/, () => '<style>' + css + '</style>');
    } catch (e) { /* resta il collegamento normale */ }
    return html;
  }

  /* ---------- parole per lo stato ---------- */
  const ERRORI = {
    indirizzo: "L'indirizzo non è quello giusto: deve cominciare con https://script.google.com/macros/s/ e finire con /exec.",
    chiave: 'Google non riconosce la chiave. Copia di nuovo il codice dall\'altro dispositivo.',
    rete: 'Non riesco a raggiungere Google. Controlla la connessione: riprovo da solo.',
    risposta: 'Google ha risposto in modo inatteso. Riprovo da solo tra poco.',
    script: 'Lo script Google ha avuto un problema.',
    interno: "L'app ha avuto un problema."
  };
  const spiega = e => (ERRORI[e && e.tipo] || ERRORI.interno) + (e && (e.dettaglio || e.message) ? ' ' + (e.dettaglio || e.message) : '');
  const quando = t => t ? new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'mai';
  const modifiche = n => n === 1 ? '1 modifica' : n + ' modifiche';
  /* Ogni tanto Google non risponde per un momento: non è un guasto, finché non si ripete tre volte di fila. */
  const PASSEGGERO = /servizio .* (non riuscito|non disponibile)|service .* (failed|unavailable)|errore del server|errore interno|internal error|timeout|timed out|simultaneous|riprova pi[uù] tardi/i;
  const intoppo = () => P.stato.errore === 'script' && P.stato.falliti < 3 && PASSEGGERO.test(P.stato.dettaglio);
  const daControllare = () => P.collegato() && ((['chiave', 'script', 'interno'].includes(P.stato.errore) && !intoppo()) || P.meta.mancanti.length || P.meta.problemi.length || P.rifiutate().length);
  function parola() {
    const n = P.daInviare(), resto = n ? ' · ' + modifiche(n) + ' da inviare' : '';
    if (!P.collegato()) return 'Non collegata';
    if (daControllare()) return 'Sincronizzazione da controllare';
    if (navigator.onLine === false) return 'Offline' + resto;
    if (P.stato.inCorso && (n || !P.meta.ultimaSync)) return 'Sincronizzo…';   // il controllo di ogni minuto non si fa notare
    if (P.stato.errore) return 'In attesa di Google' + resto;
    return n ? modifiche(n) + ' da inviare' : 'Sincronizzata';
  }
  function stato() {
    const b = $('#imtStato');
    if (b) b.textContent = parola();
    avviso();
    if ($('#imtOv.open') && !$('#imtOv form :focus')) disegna();
  }
  /* Il riquadro giallo della tua app: compare solo quando serve. */
  function avviso() {
    const b = $('#syncBanner'), t = $('#syncText'), k = $('#syncNow');
    if (!b || !t) return;
    const n = P.daInviare(), offline = navigator.onLine === false, attesa = n && (offline || P.stato.errore);
    const testo = nuovaVersione ? "C'è una versione nuova dell'app." : daControllare() ? 'La sincronizzazione ha bisogno di te.'
      : attesa ? modifiche(n) + (n === 1 ? ' salvata su questo dispositivo: si invia da sola ' : ' salvate su questo dispositivo: si inviano da sole ') + (offline ? 'quando torna la connessione.' : 'appena Google risponde.') : '';
    b.hidden = !testo; t.textContent = testo;
    k.textContent = nuovaVersione ? 'Aggiorna' : 'Dettagli';
    b.classList.toggle('imt-nuova', nuovaVersione);
  }

  /* ---------- pannello ---------- */
  const codice = () => 'IMT1.' + btoa(JSON.stringify([P.meta.url, P.meta.chiave]));
  function leggiCodice(t) { try { const [u, k] = JSON.parse(atob(t.replace(/\s+/g, '').replace(/^IMT1\./, ''))); return typeof u === 'string' && typeof k === 'string' ? [u, k] : null; } catch { return null; } }
  const modulo = () => `<form data-imt-collega novalidate autocomplete="off">
      <div class="field"><label for="imtCodice">Codice copiato dall'altro dispositivo</label><input id="imtCodice" name="codice" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="IMT1.…"></div>
      <details><summary>Non hai il codice?</summary>
        <div class="field"><label for="imtUrl">Indirizzo dello script Google</label><input id="imtUrl" name="url" type="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec"></div>
        <div class="field"><label for="imtChiave">Chiave</label><input id="imtChiave" name="chiave" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></div></details>
      <p class="imt-errore" role="alert"></p><button type="submit" class="btn btn-primary">Collega</button></form>`;
  let mostraCodice = false;
  function disegna() {
    const o = $('#imtOv'), m = P.meta, no = P.rifiutate(), e = P.stato.errore;
    if (!o) return;
    o.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="imtTitolo">
      <div class="modal-head"><div class="modal-title" id="imtTitolo">Sincronizzazione</div><button class="modal-close" type="button" data-imt="chiudi" aria-label="Chiudi"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
      <dl class="imt-dati"><div><dt>Stato</dt><dd>${esc(parola())}</dd></div><div><dt>Ultima sincronizzazione</dt><dd>${quando(m.ultimaSync)}</dd></div><div><dt>Ultima copia di sicurezza su Drive</dt><dd>${quando(m.ultimaCopia)}</dd></div><div><dt>Ultimo invio delle tabelle Soldi e Tempo</dt><dd>${quando(m.ultimeTabelle)}</dd></div>${versione ? `<div><dt>Versione dell'app</dt><dd>${esc(versione)}</dd></div>` : ''}</dl>
      ${nuovaVersione ? '<div class="bk-row"><button type="button" class="btn btn-primary" data-imt="aggiorna">Aggiorna l\'app</button></div>' : ''}
      ${e && navigator.onLine !== false ? (intoppo() ? '<p class="goal-hint">Google non ha risposto per un momento. Riprovo da solo.</p>' : `<p class="imt-errore">${esc(spiega({ tipo: e, dettaglio: P.stato.dettaglio }))}</p>`) : ''}
      ${m.problemi.length ? `<p class="imt-errore">Nel foglio Google c'è qualcosa da sistemare. Puoi chiederlo a Claude:</p><ul>${m.problemi.slice(0, 8).map(p => `<li>scheda ${esc(p.tab)}, riga ${esc(p.riga)}: ${esc(p.motivo)}</li>`).join('')}</ul>` : ''}
      ${no.length ? `<p class="imt-errore">Google non ha accettato ${modifiche(no.length)}:</p><ul>${no.map(v => `<li>${esc(v.dati.titolo || v.dati.nota || v.id)}: ${esc(v.rifiutata)}</li>`).join('')}</ul>` : ''}
      ${m.mancanti.length ? `<p class="imt-errore">Nel foglio mancano ${m.mancanti.length} voci che qui ci sono ancora. Sono state cancellate per errore?</p><div class="bk-row"><button type="button" class="btn btn-primary" data-imt="rimetti">Rimettile nel foglio</button><button type="button" class="btn" data-imt="togli">Toglile anche qui</button></div>` : ''}
      <div class="bk-row"><button type="button" class="btn btn-primary" data-imt="sincronizza">Sincronizza ora</button><button type="button" class="btn" data-imt="copia">Copia di sicurezza adesso</button></div>
      <div class="fin-sec bk-sec">Collegare un altro dispositivo</div>
      ${mostraCodice ? `<div class="goal-hint">È come una password: incollalo solo nella tua app e non mandarlo a nessuno.</div><textarea id="imtTesto" readonly rows="6" aria-label="Codice">${esc(codice())}</textarea><div class="bk-row"><button type="button" class="btn" data-imt="copiaCodice">Copia</button>${navigator.share ? '<button type="button" class="btn" data-imt="condividi">Invia con AirDrop o Note</button>' : ''}<button type="button" class="btn" data-imt="codice">Nascondi</button></div>`
        : '<div class="bk-row"><button type="button" class="btn" data-imt="codice">Mostra il codice</button></div>'}
      <details><summary>Cambia collegamento</summary>${modulo()}</details>
      <div class="fin-sec bk-sec">Copia completa in un file</div>
      <div class="goal-hint">Contiene tutti i tuoi dati. Caricarla aggiunge quello che manca e non cancella niente.</div>
      <div class="bk-row"><button type="button" class="btn" data-imt="esporta">Salva un file</button><label class="btn">Carica un file<input type="file" accept=".json,application/json" data-imt-file></label></div>
      <p class="imt-esito" role="status"></p></div>`;
  }
  function pannello() { if (nuovaVersione) { location.reload(); return; } mostraCodice = false; disegna(); $('#imtOv').classList.add('open'); }
  const esito = t => { const e = $('.imt-esito'); if (e) e.textContent = t; };

  const AZIONI = {
    chiudi: () => { mostraCodice = false; $('#imtOv').classList.remove('open'); $('#imtOv').innerHTML = ''; },
    aggiorna: () => location.reload(),
    sincronizza: async () => { esito('Sincronizzo…'); if (registrazione) registrazione.update().catch(() => {}); await P.sincronizza(true); disegna(); esito(P.stato.errore ? '' : navigator.onLine === false ? 'Adesso non c\'è internet: riprovo da solo appena torna.' : 'Fatto.'); },
    copia: async () => { esito('Preparo la copia su Drive…'); await P.copiaSuDrive(); disegna(); esito('Copia salvata nel tuo Drive.'); },
    codice: () => { mostraCodice = !mostraCodice; disegna(); },
    copiaCodice: async () => { await navigator.clipboard.writeText(codice()); esito('Codice copiato.'); },
    condividi: async () => { try { await navigator.share({ text: codice() }); } catch (e) { if (e.name !== 'AbortError') throw e; } },
    esporta: async () => { try { await P.salvaFile({ filename: 'Il Mio Tempo - copia completa ' + new Date().toLocaleDateString('en-CA') + '.json', data: P.copiaCompleta() }); esito('File salvato.'); } catch (e) { if (e.code !== 'declined') throw e; } },
    rimetti: async () => { await P.risolviMancanti(true); disegna(); },
    togli: async () => { if (confirm('Togliere ' + P.meta.mancanti.length + ' voci anche da questo dispositivo?')) { await P.risolviMancanti(false); disegna(); } },
    riprova: () => avvia()
  };
  document.addEventListener('click', async e => {
    if (e.target.closest('[data-imt-apri]')) return pannello();
    if (e.target.id === 'imtOv') return AZIONI.chiudi();
    if (e.target.id === 'imtTesto') return e.target.select();
    const b = e.target.closest('[data-imt]');
    if (!b) return;
    b.disabled = true;
    try { await AZIONI[b.dataset.imt](); } catch (x) { console.error(x); esito('Non ci sono riuscito. ' + (x && x.tipo ? spiega(x) : x && x.message || '')); }
    b.disabled = false;
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#imtOv.open')) AZIONI.chiudi(); });
  document.addEventListener('change', async e => {
    const i = e.target;
    if (!i.matches || !i.matches('[data-imt-file]') || !i.files[0]) return;
    try {
      esito('Carico la copia…');
      const r = await P.caricaCopia(await i.files[0].text());
      if (!montata) return avvia();
      esito(`Fatto: ${r.nuove} voci nuove, ${r.aggiornate} aggiornate.`);
    } catch (x) { console.error(x); esito(x.message || 'Caricamento non riuscito.'); }
    i.value = '';
  });
  document.addEventListener('submit', async e => {
    const f = e.target.closest('[data-imt-collega]');
    if (!f) return;
    e.preventDefault();
    const err = f.querySelector('.imt-errore'), b = f.querySelector('[type=submit]');
    let url = f.url.value, chiave = f.chiave.value;
    if (f.codice.value.trim()) {
      const c = leggiCodice(f.codice.value);
      if (!c) { err.textContent = 'Questo codice non è completo: copialo di nuovo.'; return; }
      [url, chiave] = c;
    }
    err.textContent = ''; b.disabled = true; b.textContent = 'Collego e scarico i dati…';
    try { await P.collega(url, chiave); f.reset(); montata ? disegna() : await avvia(); }
    catch (x) { console.error(x); err.textContent = spiega(x); }
    finally { b.disabled = false; b.textContent = 'Collega'; }
  });

  /* ---------- prima dell'app: collegamento e primo scaricamento ---------- */
  const carta = h => { const v = $('#guscio'); if (v) v.innerHTML = h; };
  async function avvia() {
    try { await P.avvio; }
    catch (e) { console.error(e); return carta('<h1>Il Mio Tempo</h1><p>Non riesco ad aprire l\'archivio su questo dispositivo. Chiudi e riapri l\'app. Se usi la navigazione privata, esci da quella modalità.</p>'); }
    try {
      let app = P.voce('impostazioni', '_app');
      if (!app && !P.collegato()) return carta(`<h1>Il Mio Tempo</h1><p>Per vedere i tuoi dati collega questo dispositivo. Sull'altro, dove l'app funziona già, tocca la scritta <b>Sincronizzata</b> in alto e poi <b>Mostra il codice</b>.</p>${modulo()}`);
      if (!app) {
        carta('<h1>Il Mio Tempo</h1><p role="status">Scarico i tuoi dati. La prima volta può volerci qualche secondo…</p>');
        await P.sincronizza();
        app = P.voce('impostazioni', '_app');
      } else setTimeout(P.sincronizza, 400);
      if (app) return await monta(app.codice);
      if (P.stato.errore || navigator.onLine === false) return carta(`<h1>Il Mio Tempo</h1><p>${esc(P.stato.errore ? spiega({ tipo: P.stato.errore, dettaglio: P.stato.dettaglio }) : 'La prima volta serve internet per scaricare i tuoi dati.')}</p><button type="button" class="btn btn-primary" data-imt="riprova">Riprova</button><details><summary>Cambia collegamento</summary>${modulo()}</details>`);
      carta('<h1>Il Mio Tempo</h1><p>Il foglio Google è collegato ma ancora vuoto. Carica la copia completa dei tuoi dati.</p><label class="btn btn-primary">Carica la copia<input type="file" accept=".json,application/json" data-imt-file></label><p class="imt-esito" role="status"></p>');
    } catch (e) {
      console.error(e);
      carta(`<h1>Il Mio Tempo</h1><p>${esc(e && e.message || "L'app non si è aperta.")}</p><button type="button" class="btn btn-primary" data-imt="riprova">Riprova</button>`);
    }
  }
  P.ascolta(stato);
  addEventListener('online', stato); addEventListener('offline', stato);
  avvia();

  /* ---------- versioni nuove ----------
     Se non stai facendo niente l'app si ricarica da sola; se la stai usando compare l'avviso, per non perdere quello che scrivi. */
  let usata = false, scritto = false, nascostaDa = 0;
  ['pointerdown', 'keydown'].forEach(t => addEventListener(t, () => { usata = true; }, { capture: true, passive: true }));
  addEventListener('input', () => { scritto = true; }, true);
  const libera = () => !usata && !scritto && !$('.modal-overlay.open, #pfOv, #focusOverlay:not([hidden]), body.mappa-full') && !(document.activeElement && document.activeElement.matches('input, textarea, select, iframe'));
  function arrivata() {
    if (!montata || libera()) return location.reload();
    nuovaVersione = true; avviso();
    if ($('#imtOv.open') && !$('#imtOv form :focus')) disegna();
  }
  async function leggiVersione() {
    const n = (await caches.keys()).map(k => /^il-mio-tempo-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(k)).filter(Boolean).map(x => x.slice(1)).sort().pop();
    if (n) versione = new Date(+n[0], n[1] - 1, +n[2]).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) + ', ' + n[3] + ':' + n[4];
  }
  if ('serviceWorker' in navigator && !window.PROFILO) (async () => {
    const aveva = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (aveva) arrivata(); });
    if (aveva) leggiVersione().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { nascostaDa = Date.now(); return; }
      if (Date.now() - nascostaDa > 60000) usata = false;   // sei uscito e rientrato: finché non tocchi niente può ricaricarsi
      if (nuovaVersione && libera()) return location.reload();
      if (registrazione && navigator.onLine) registrazione.update().catch(() => {});
    });
    try {
      registrazione = await navigator.serviceWorker.register('sw.js');
      const r = await navigator.serviceWorker.ready;
      if (navigator.onLine) r.active.postMessage('controlla');   // se la copia offline è sparita, la rifà
    } catch (e) { console.error(e); }
  })();
  return { avviso, pannello, mappa, stato };
})();
