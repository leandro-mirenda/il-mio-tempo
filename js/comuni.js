'use strict';
/* Pezzi usati da tutte le schermate. */
const $ = (s, dove = document) => dove.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const semplice = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const confronta = (a, b) => String(a).localeCompare(String(b), 'it');

const ICONE = {
  task: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 12.500l2.800 2.800L16 9.500"/>',
  spese: '<path d="M17 7.500A6 6 0 107 14.500M17 16.500a6 6 0 01-10-2M4 10.500h8M4 13.500h7"/>',
  allenamenti: '<path d="M2 12h20M5 8v8M8 5.500v13M16 5.500v13M19 8v8"/>',
  impostazioni: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>',
  piu: '<path d="M12 5v14M5 12h14"/>',
  ok: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  chiudi: '<path d="M6 6l12 12M18 6L6 18"/>',
  prima: '<path d="M15 5l-7 7 7 7"/>',
  dopo: '<path d="M9 5l7 7-7 7"/>',
  cerca: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>',
  nuvola: '<path d="M7 18h10a4 4 0 00.600-7.950A6 6 0 006.200 11.100 3.500 3.500 0 007 18z"/>',
  attenzione: '<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>',
  cestino: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'
};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONE[n]}</svg>`;

/* ---------- date e numeri ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const oggi = () => iso(new Date());
const daIso = s => new Date(s + 'T12:00:00');
const piuGiorni = (s, n) => { const d = daIso(s); d.setDate(d.getDate() + n); return iso(d); };
const distanza = s => Math.round((daIso(s) - daIso(oggi())) / 86400000);
const giornoBreve = s => daIso(s).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== oggi().slice(0, 4) && { year: 'numeric' }) });
function giornoLungo(s) {
  const n = distanza(s);
  const t = daIso(s).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  return n === 0 ? 'Oggi' : n === -1 ? 'Ieri' : t[0].toUpperCase() + t.slice(1);
}
const mese = s => { const t = daIso(s.slice(0, 7) + '-01').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const lunedi = s => piuGiorni(s, -((daIso(s).getDay() + 6) % 7));
const euro = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' }).format(n || 0);
const num = (n, dec = 2) => new Intl.NumberFormat('it-IT', { maximumFractionDigits: dec }).format(n);
const tondo = (n, dec = 2) => Math.round(n * 10 ** dec) / 10 ** dec;
/* "12,50" oppure "1.234,50" oppure "12.5" -> numero; vuoto o sbagliato -> null */
function leggiNumero(t) {
  let s = String(t ?? '').replace(/[€\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^-?\d*\.?\d+$|^-?\d+\.$/.test(s) ? parseFloat(s) : null;
}
const scriviNumero = n => n === null || n === undefined || n === '' ? '' : String(n).replace('.', ',');
function durata(ore) {
  const m = Math.round((ore || 0) * 60), h = Math.floor(m / 60);
  return h ? h + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') : m + ' min';
}
const minSec = sec => Math.floor(sec / 60) + ':' + String(Math.round(sec % 60)).padStart(2, '0');

/* ---------- messaggi brevi, con "Annulla" quando serve ---------- */
let tempoMessaggio = null;
function messaggio(testo, etichetta, azione) {
  const m = $('#messaggio');
  m.innerHTML = `<span>${esc(testo)}</span>${azione ? `<button type="button">${esc(etichetta)}</button>` : ''}`;
  if (azione) $('button', m).onclick = () => { m.classList.remove('su'); azione(); };
  // un elemento popover sta sopra anche alle schede aperte
  if (m.showPopover) { if (m.matches(':popover-open')) m.hidePopover(); m.showPopover(); }
  m.classList.add('su');
  clearTimeout(tempoMessaggio);
  tempoMessaggio = setTimeout(() => m.classList.remove('su'), azione ? 7000 : 3500);
}
async function prova(f) {
  try { return await f(); }
  catch (e) {
    console.error(e);
    messaggio('Non sono riuscito a salvare sul dispositivo. Riprova.');
    return null;
  }
}

/* ---------- scheda che si apre sopra (modulo) ---------- */
/* apriModulo({ titolo, corpo, salva(form) -> true se fatto, elimina?, pronto?(form) }) */
function apriModulo({ titolo, corpo, salva: suSalva, elimina, pronto, tasto = 'Salva' }) {
  const d = $('#modulo');
  d.innerHTML = `<form novalidate autocomplete="off">
    <header><h2 id="modulo-titolo" tabindex="-1" autofocus>${esc(titolo)}</h2><button type="button" class="tondo" data-chiudi aria-label="Chiudi">${ic('chiudi')}</button></header>
    <div class="corpo">${corpo}${elimina ? `<button type="button" class="elimina" data-elimina>${ic('cestino')}Elimina</button>` : ''}</div>
    <footer><p class="errore" role="alert"></p><button type="submit" class="primario">${esc(tasto)}</button></footer></form>`;
  const f = $('form', d);
  let toccato = false;
  const chiudi = () => { if (!toccato || confirm('Chiudere senza salvare le modifiche?')) d.close(); };
  f.addEventListener('input', () => { toccato = true; $('.errore', f).textContent = ''; });
  f.addEventListener('click', e => {
    if (e.target.closest('[data-chiudi]')) chiudi();
    if (e.target.closest('[data-elimina]')) { d.close(); elimina(); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const b = $('[type=submit]', f);
    if (b.disabled) return;
    b.disabled = true;
    try { if (await suSalva(f)) d.close(); } finally { b.disabled = false; }
  });
  d.oncancel = e => { e.preventDefault(); chiudi(); };
  d.onmousedown = e => { if (e.target === d) chiudi(); };
  d.showModal();
  $('.corpo', d).scrollTop = 0;
  f.segnaToccato = () => { toccato = true; };
  if (pronto) pronto(f);
}
const erroreModulo = (f, testo, campo) => { $('.errore', f).textContent = testo; if (campo) campo.focus(); return false; };

/* gruppo di scelte a pulsanti: è fatto di radio, quindi funziona anche da tastiera */
const scelte = (nome, voci, attiva, classe = '') => `<div class="scelte ${classe}">${voci.map(([v, t]) =>
  `<label><input type="radio" name="${nome}" value="${esc(v)}"${v === attiva ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
const opzioni = (voci, attiva) => voci.map(v => { const [k, t] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(k)}"${k === attiva ? ' selected' : ''}>${esc(t)}</option>`; }).join('');
const campo = (etichetta, dentro, nota = '') => `<label class="campo"><span>${esc(etichetta)}</span>${dentro}${nota ? `<small>${esc(nota)}</small>` : ''}</label>`;
const vuoto = (testo, aiuto = '') => `<div class="vuoto"><p>${esc(testo)}</p>${aiuto ? `<p class="tenue">${esc(aiuto)}</p>` : ''}</div>`;

/* elimina con possibilità di annullare: la voce resta nel foglio, segnata come eliminata */
async function eliminaVoce(tipo, id, testo) {
  const prima = leggi(tipo, id);
  if (!prima) return;
  if (await prova(() => salva(tipo, { ...prima, eliminato: true }))) messaggio(testo, 'Annulla', () => prova(() => salva(tipo, { ...leggi(tipo, id), eliminato: false })));
}
