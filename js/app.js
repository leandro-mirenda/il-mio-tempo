'use strict';
/* Cornice dell'app: menu, testata, stato della sincronizzazione, impostazioni. */
const PAGINE = {
  task: { nome: 'Task', vista: () => vistaTask(), eventi: () => eventiTask },
  spese: { nome: 'Spese', vista: () => vistaSpese(), eventi: () => eventiSpese },
  allenamenti: { nome: 'Allenamenti', vista: () => vistaAllenamenti(), eventi: () => eventiAllenamenti },
  impostazioni: { nome: 'Impostazioni', vista: () => vistaImpostazioni(), eventi: () => eventiImpostazioni }
};
const pagina = () => { const p = location.hash.slice(2); return PAGINE[p] ? p : 'task'; };

/* ---------- stato della sincronizzazione, sempre scritto a parole ---------- */
function stato() {
  const n = daInviare(), resto = n ? ` · ${n} da inviare` : '';
  if (!collegato()) return ['avviso', 'Non collegata'];
  if (navigator.onLine === false) return ['fermo', 'Offline' + resto];
  if (D.stato.inCorso) return ['fermo', 'Sincronizzo…'];
  if (D.stato.errore === 'rete') return ['fermo', 'Google non risponde' + resto];
  if (D.stato.errore || D.meta.mancanti.length || rifiutate().length) return ['avviso', 'Da controllare'];
  return n ? ['fermo', `${n} da inviare`] : ['ok', 'Sincronizzata'];
}
const bollino = () => { const [t, s] = stato(); return `<a class="stato ${t}" href="#/impostazioni">${ic(t === 'ok' ? 'ok' : t === 'avviso' ? 'attenzione' : 'nuvola')}<span>${esc(s)}</span></a>`; };
const testata = (titolo, extra, nuovo) => `<header class="testata"><h1>${titolo}</h1><span class="stato-qui">${bollino()}</span>${extra}</header>
  ${nuovo ? `<button type="button" class="primario nuovo" data-nuovo>${ic('piu')}<span>${nuovo}</span></button>` : ''}`;

/* ---------- impostazioni ---------- */
const ERRORI = {
  indirizzo: "L'indirizzo non è quello giusto: deve cominciare con https://script.google.com/macros/s/ e finire con /exec.",
  chiave: 'La chiave non è quella dello script. Copiala di nuovo dalla funzione "mostraChiave".',
  rete: 'Non riesco a raggiungere Google. Se internet funziona, controlla che nella distribuzione "Chi può accedere" sia "Chiunque".',
  risposta: 'Google ha risposto in modo inatteso. Controlla di aver copiato l\'indirizzo della distribuzione "App web" e che "Chi può accedere" sia "Chiunque".',
  script: 'Lo script Google ha avuto un problema.',
  interno: "L'app ha avuto un problema."
};
const spiega = e => (ERRORI[e.tipo] || ERRORI.interno) + (e.dettaglio || e.message ? ' ' + (e.dettaglio || e.message) : '');
const quandoE = t => t ? new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : 'mai';
/* un codice solo con indirizzo e chiave, da copiare sull'altro dispositivo */
const codice = () => 'IMT1.' + btoa(JSON.stringify([D.meta.url, D.meta.chiave]));
function leggiCodice(t) {
  try { const [u, k] = JSON.parse(atob(t.trim().replace(/^IMT1\./, ''))); return typeof u === 'string' && typeof k === 'string' ? [u, k] : null; } catch { return null; }
}

function vistaImpostazioni() {
  const c = collegato(), m = D.meta, no = rifiutate();
  const errore = D.stato.errore && navigator.onLine !== false ? `<p class="riquadro">${esc(spiega({ tipo: D.stato.errore, dettaglio: D.stato.dettaglio }))}</p>` : '';
  return `${testata('Impostazioni', '', '')}
    ${m.mancanti.length ? `<section class="carta"><h2>Nel foglio mancano ${m.mancanti.length} voci</h2><p>Qui ci sono ancora. Sono state cancellate per errore dal foglio Google?</p>
      <div class="tasti"><button type="button" class="primario" data-mancanti="rimetti">Rimettile nel foglio</button><button type="button" data-mancanti="togli">Toglile anche qui</button></div></section>` : ''}
    ${no.length ? `<section class="carta"><h2>${no.length === 1 ? 'Una voce non è stata accettata' : no.length + ' voci non sono state accettate'}</h2><ul class="storico">${no.map(v => `<li>${esc(v.dati.titolo || v.dati.nota || v.dati.categoria || v.dati.tipo)}: ${esc(v.rifiutata)}</li>`).join('')}</ul><p>Modificale e salva per riprovare.</p></section>` : ''}
    <section class="carta"><h2>Sincronizzazione</h2>
      ${c ? `<dl><div><dt>Stato</dt><dd>${esc(stato()[1])}</dd></div><div><dt>Ultima sincronizzazione</dt><dd>${quandoE(m.ultimaSync)}</dd></div><div><dt>Ultima copia di sicurezza su Drive</dt><dd>${quandoE(m.ultimaCopia)}</dd></div></dl>${errore}
        <div class="tasti"><button type="button" class="primario" data-sincronizza>Sincronizza ora</button><button type="button" data-copia-codice>Copia il codice per l'altro dispositivo</button></div>
        <p class="tenue">Il codice contiene la chiave dei tuoi dati: incollalo solo nella tua app, non mandarlo a nessuno.</p>
        <details><summary>Cambia collegamento</summary>${moduloCollega()}</details>`
      : `<p>L'app non è ancora collegata a Google. Puoi già usarla: i dati restano su questo dispositivo e partono appena la colleghi.</p>${moduloCollega()}`}</section>
    <section class="carta"><h2>File di backup</h2><p>${TIPI.map(t => `${lista(t).length} ${PAGINE[t].nome.toLowerCase()}`).join(', ')} su questo dispositivo.</p>
      <div class="tasti"><button type="button" data-esporta>Salva un file di backup</button><label class="tasto">Importa un file<input type="file" accept=".json,application/json" data-importa></label></div>
      <p class="tenue">Importare aggiunge quello che manca e non cancella niente.</p></section>
    <section class="carta"><h2>Aspetto</h2><label class="interruttore"><input type="checkbox" data-grande${localStorage.getItem('imt-grande') ? ' checked' : ''}><span>Testo più grande</span></label></section>`;
}
const moduloCollega = () => `<form data-collega novalidate autocomplete="off">${campo("Codice copiato dall'altro dispositivo", '<input name="codice" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="IMT1.…">')}
  <p class="tenue">Oppure, la prima volta:</p>${campo("Indirizzo dell'app web", '<input name="url" type="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec">')}
  ${campo('Chiave', '<input name="chiave" type="password" autocomplete="off" autocapitalize="off" spellcheck="false">')}<p class="errore" role="alert"></p><button type="submit" class="primario">Collega</button></form>`;

async function esporta() {
  const nome = `Il Mio Tempo - backup ${oggi()}.json`, file = new File([JSON.stringify(contenutoBackup())], nome, { type: 'application/json' });
  // sull'iPhone si apre il menu di condivisione (Salva su File); sul Mac scarica il file
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') messaggio('Non sono riuscito a salvare il file.'); }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = nome;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const eventiImpostazioni = {
  async click(e) {
    const b = s => e.target.closest(s);
    if (b('[data-sincronizza]')) { await sincronizza(); if (!D.stato.errore && navigator.onLine !== false) messaggio('Sincronizzazione completata'); return; }
    if (b('[data-copia-codice]')) {
      try { await navigator.clipboard.writeText(codice()); messaggio("Codice copiato. Incollalo nelle Impostazioni dell'altro dispositivo."); }
      catch { messaggio('Non riesco a copiare il codice.'); }
      return;
    }
    if (b('[data-esporta]')) return esporta();
    const m = b('[data-mancanti]');
    if (m) {
      const rimetti = m.dataset.mancanti === 'rimetti';
      if (rimetti || confirm(`Togliere ${D.meta.mancanti.length} voci anche da questo dispositivo?`)) await prova(() => risolviMancanti(rimetti));
    }
  },
  async change(e) {
    if (e.target.matches('[data-grande]')) { e.target.checked ? localStorage.setItem('imt-grande', '1') : localStorage.removeItem('imt-grande'); aspetto(); }
    if (e.target.matches('[data-importa]') && e.target.files[0]) {
      try { const r = await importa(await e.target.files[0].text()); messaggio(`Importazione finita: ${r.nuove} voci nuove, ${r.aggiornate} aggiornate`); }
      catch (err) { messaggio(err.message || 'Importazione non riuscita'); }
      e.target.value = '';
    }
  },
  async submit(e) {
    const f = e.target.closest('[data-collega]');
    if (!f) return;
    e.preventDefault();
    const err = $('.errore', f), b = $('[type=submit]', f);
    let url = f.url.value, chiave = f.chiave.value;
    if (f.codice.value.trim()) {
      const c = leggiCodice(f.codice.value);
      if (!c) { err.textContent = 'Questo codice non è completo: copialo di nuovo.'; return; }
      [url, chiave] = c;
    }
    err.textContent = ''; b.disabled = true; b.textContent = 'Provo il collegamento…';
    try { await collega(url, chiave); messaggio('Collegata a Google'); disegna(); }
    catch (x) { err.textContent = spiega(x); }
    finally { b.disabled = false; b.textContent = 'Collega'; }
  }
};

/* ---------- disegno ---------- */
const aspetto = () => document.documentElement.classList.toggle('grande', !!localStorage.getItem('imt-grande'));
function disegna() {
  const p = pagina(), v = $('#vista'), attivo = document.activeElement;
  // se si sta scrivendo (ricerca, collegamento) il campo non perde né il testo né il cursore
  if (p === 'impostazioni' && v.dataset.pagina === p && attivo && attivo.closest('[data-collega]')) return;
  const cursore = attivo && attivo.matches('[data-testo]') ? attivo.selectionStart : -1;
  v.innerHTML = PAGINE[p].vista();
  v.dataset.pagina = p;
  document.title = PAGINE[p].nome + ' · Il Mio Tempo';
  if (cursore >= 0 && $('[data-testo]')) { $('[data-testo]').focus(); $('[data-testo]').setSelectionRange(cursore, cursore); }
  document.querySelectorAll('#barra a').forEach(a => { a.dataset.p === p ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
}
function aggiornaStato() {
  if (pagina() === 'impostazioni') return disegna();
  const s = $('.stato-qui');
  if (s) s.innerHTML = bollino();
}

(async function avvia() {
  aspetto();
  $('#barra').innerHTML = Object.entries(PAGINE).map(([k, p]) => `<a href="#/${k}" data-p="${k}">${ic(k)}<span>${p.nome}</span></a>`).join('');
  try { await avviaDati(); }
  catch (e) {
    console.error(e);
    $('#vista').innerHTML = vuoto("Non riesco ad aprire l'archivio su questo dispositivo.", 'Chiudi e riapri l\'app. Se usi la navigazione privata, esci da quella modalità.');
    return;
  }
  for (const tipo of ['click', 'input', 'change', 'submit']) $('#vista').addEventListener(tipo, e => { const f = PAGINE[pagina()].eventi()[tipo]; if (f) f(e); });
  addEventListener('hashchange', () => { disegna(); scrollTo(0, 0); });
  suCambio(c => c === 'dati' ? disegna() : aggiornaStato());
  let giorno = oggi();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && oggi() !== giorno) { giorno = oggi(); disegna(); } });
  disegna();

  if ('serviceWorker' in navigator && !window.PROFILO) {
    const aveva = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (aveva) messaggio("C'è una versione nuova dell'app", 'Ricarica', () => location.reload()); });
    try {
      await navigator.serviceWorker.register('sw.js');
      const r = await navigator.serviceWorker.ready;
      if (navigator.onLine) r.active.postMessage('controlla');   // se la copia offline è sparita, la rifà
    } catch (e) { console.error(e); }
  }
})();
