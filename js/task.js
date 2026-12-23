'use strict';
/* Schermata Task */
const STATI = [['fare', 'Da fare'], ['attesa', 'In attesa'], ['pausa', 'In pausa'], ['fatto', 'Fatto']];
const NOME_STATO = Object.fromEntries(STATI);
const NOME_DATA = { fare: 'Scadenza', attesa: 'Data del sollecito', pausa: 'Data di ripresa', fatto: 'Data' };
const vistaT = { filtro: 'oggi', area: '', testo: '', cerca: false, fatte: 30 };

const perOggi = t => (t.stato === 'fare' || t.stato === 'attesa') && t.quando && t.quando <= oggi();
const ordineTask = (a, b) => confronta(a.quando || '9999', b.quando || '9999') || confronta(b.creato, a.creato);
const aree = () => [...new Set(lista('task').map(t => t.area).filter(Boolean).concat('Altro'))].sort((a, b) => (a === 'Altro') - (b === 'Altro') || confronta(a, b));

function quandoTask(t) {
  if (!t.quando || t.stato === 'fatto') return '';
  const n = distanza(t.quando), g = giornoBreve(t.quando);
  if (t.stato === 'pausa') return `<span>Riprendi ${n === 0 ? 'oggi' : 'il ' + g}</span>`;
  const p = t.stato === 'attesa' ? 'Sollecito' : 'Scade';
  if (n < 0) return `<span class="tardi">${p} ${g} · ${n === -1 ? 'ieri' : -n + ' giorni fa'}</span>`;
  if (n === 0) return `<span class="adesso">${p} oggi</span>`;
  return `<span>${p} ${n === 1 ? 'domani' : g}</span>`;
}
function rigaTask(t) {
  const fatto = t.stato === 'fatto';
  const info = [t.area ? `<span>${esc(t.area)}</span>` : '', vistaT.filtro === 'oggi' && t.stato === 'attesa' ? '<span>In attesa</span>' : '', quandoTask(t)].filter(Boolean);
  return `<li class="voce${fatto ? ' fatta' : ''}"><button type="button" class="spunta" data-spunta="${esc(t.id)}" aria-pressed="${fatto}" aria-label="${fatto ? 'Riapri' : 'Segna come fatta'}: ${esc(t.titolo)}"><i>${ic('ok')}</i></button>
    <button type="button" class="apri" data-apri="${esc(t.id)}"><strong>${esc(t.titolo)}</strong><span class="info">${info.join('')}</span></button></li>`;
}
const gruppoTask = (titolo, voci) => voci.length ? `<section class="gruppo"><h2>${titolo} <b>${voci.length}</b></h2><ul class="elenco">${voci.map(rigaTask).join('')}</ul></section>` : '';

function vistaTask() {
  const tutte = lista('task');
  const conta = { oggi: tutte.filter(perOggi).length };
  STATI.forEach(([s]) => { conta[s] = tutte.filter(t => t.stato === s).length; });
  const cerca = semplice(vistaT.testo.trim());
  let voci = tutte.filter(t => (!vistaT.area || t.area === vistaT.area) && (!cerca || semplice(t.titolo + ' ' + t.note + ' ' + t.area).includes(cerca)));
  let corpo;
  if (cerca) {   // la ricerca guarda dappertutto
    corpo = STATI.map(([s, n]) => gruppoTask(n, voci.filter(t => t.stato === s).sort(ordineTask))).join('') || vuoto('Nessuna task trovata.');
  } else if (vistaT.filtro === 'oggi') {
    voci = voci.filter(perOggi).sort(ordineTask);
    corpo = gruppoTask('In ritardo', voci.filter(t => t.quando < oggi())) + gruppoTask('Oggi', voci.filter(t => t.quando === oggi())) || vuoto('Niente in scadenza.', conta.fare ? `Hai ${conta.fare} task da fare senza fretta.` : '');
  } else if (vistaT.filtro === 'fare') {
    voci = voci.filter(t => t.stato === 'fare').sort(ordineTask);
    const g = oggi(), sett = piuGiorni(g, 7);
    corpo = gruppoTask('In ritardo', voci.filter(t => t.quando && t.quando < g)) + gruppoTask('Oggi', voci.filter(t => t.quando === g)) +
      gruppoTask('Prossimi 7 giorni', voci.filter(t => t.quando > g && t.quando <= sett)) + gruppoTask('Più avanti', voci.filter(t => t.quando > sett)) +
      gruppoTask('Senza data', voci.filter(t => !t.quando)) || vuoto('Niente da fare.');
  } else if (vistaT.filtro === 'fatto') {
    voci = voci.filter(t => t.stato === 'fatto').sort((a, b) => confronta(b.fatto_il || b.modificato, a.fatto_il || a.modificato));
    corpo = (gruppoTask('Fatte', voci.slice(0, vistaT.fatte)) || vuoto('Ancora nessuna task fatta.')) + (voci.length > vistaT.fatte ? '<button type="button" class="largo" data-altre>Mostra altre</button>' : '');
  } else {
    corpo = gruppoTask(NOME_STATO[vistaT.filtro], voci.filter(t => t.stato === vistaT.filtro).sort(ordineTask)) || vuoto('Nessuna task qui.');
  }
  const linguette = [['oggi', 'Oggi'], ['fare', 'Da fare'], ['attesa', 'In attesa'], ['pausa', 'In pausa'], ['fatto', 'Fatte']];
  return `${testata('Task', `<button type="button" class="tondo" data-cerca aria-label="Cerca e filtra" aria-expanded="${vistaT.cerca}">${ic('cerca')}</button>`, 'Nuova task')}
    ${vistaT.cerca ? `<div class="filtri"><input type="search" data-testo placeholder="Cerca nelle task" aria-label="Cerca nelle task" value="${esc(vistaT.testo)}">
      <select data-area aria-label="Area"><option value="">Tutte le aree</option>${opzioni(aree(), vistaT.area)}</select></div>` : ''}
    ${cerca ? '' : `<div class="linguette" role="group" aria-label="Quali task">${linguette.map(([k, n]) => `<button type="button" data-filtro="${k}" aria-pressed="${vistaT.filtro === k}">${n} <b>${conta[k]}</b></button>`).join('')}</div>`}
    <div id="risultati">${corpo}</div>`;
}

const conLog = (t, testo) => ({ ...t.extra, log: [...(Array.isArray(t.extra.log) ? t.extra.log : []), { t: Date.now(), x: testo }].slice(-60) });
async function cambiaStato(id, stato) {
  const t = leggi('task', id);
  if (!t) return;
  const fatto = stato === 'fatto';
  const nuovo = { ...t, stato, fatto_il: fatto ? new Date().toISOString() : '', extra: conLog(t, fatto ? 'Segnata come fatta' : 'Riaperta') };
  if (await prova(() => salva('task', nuovo))) messaggio(fatto ? 'Task fatta' : 'Task riaperta', 'Annulla', () => prova(() => salva('task', { ...leggi('task', id), stato: t.stato, fatto_il: t.fatto_il, extra: t.extra })));
}

function moduloTask(id) {
  const t = id ? leggi('task', id) : { titolo: '', area: vistaT.area || 'Altro', stato: 'fare', quando: '', note: '', fatto_il: '', extra: {} };
  if (!t) return;
  const collegate = (Array.isArray(t.extra.link) ? t.extra.link : []).map(x => leggi('task', x)).filter(x => x && !x.eliminato);
  const log = Array.isArray(t.extra.log) ? t.extra.log : [];
  apriModulo({
    titolo: id ? 'Task' : 'Nuova task',
    corpo: `${campo('Titolo', `<textarea name="titolo" rows="2" maxlength="160" enterkeyhint="done">${esc(t.titolo)}</textarea>`)}
      <fieldset><legend>Stato</legend>${scelte('stato', STATI, t.stato, 'quarti')}</fieldset>
      <div class="campo"><label for="t-quando" data-nome-data>${NOME_DATA[t.stato]}</label><input type="date" id="t-quando" name="quando" value="${esc(t.quando)}">
        <div class="rapide"><button type="button" data-giorni="0">Oggi</button><button type="button" data-giorni="1">Domani</button><button type="button" data-giorni="7">7 giorni</button><button type="button" data-giorni="">Nessuna</button></div></div>
      ${campo('Area', `<select name="area">${opzioni([...new Set([...aree(), t.area].filter(Boolean)), ['+', 'Nuova area…']], t.area)}</select>`)}
      <label class="campo" data-nuova-area hidden><span>Nome della nuova area</span><input name="nuovaArea" maxlength="40"></label>
      ${campo('Note', `<textarea name="note" rows="6" maxlength="20000">${esc(t.note)}</textarea>`)}
      ${collegate.length ? `<div class="campo"><span>Task collegate</span><ul class="collegate">${collegate.map(x => `<li>${esc(x.titolo)} <small>${NOME_STATO[x.stato] || ''}</small></li>`).join('')}</ul></div>` : ''}
      ${log.length ? `<details><summary>Storico (${log.length})</summary><ul class="storico">${log.slice().reverse().map(l => `<li>${l.t ? `<small>${esc(new Date(l.t).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' }))}</small>` : ''}${esc(l.x)}</li>`).join('')}</ul></details>` : ''}`,
    elimina: id && (() => eliminaVoce('task', id, 'Task eliminata')),
    pronto(f) {
      if (!id) f.titolo.focus();
      f.titolo.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); f.requestSubmit(); } });
      f.addEventListener('change', e => {
        if (e.target.name === 'stato') $('[data-nome-data]', f).textContent = NOME_DATA[f.stato.value];
        if (e.target.name === 'area') { const n = $('[data-nuova-area]', f); n.hidden = f.area.value !== '+'; if (!n.hidden) f.nuovaArea.focus(); }
      });
      f.addEventListener('click', e => {
        const b = e.target.closest('[data-giorni]');
        if (b) { f.quando.value = b.dataset.giorni === '' ? '' : piuGiorni(oggi(), +b.dataset.giorni); f.segnaToccato(); }
      });
    },
    async salva(f) {
      const titolo = f.titolo.value.replace(/\s+/g, ' ').trim();
      if (!titolo) return erroreModulo(f, 'Scrivi il titolo.', f.titolo);
      const area = f.area.value === '+' ? f.nuovaArea.value.trim() : f.area.value;
      if (!area) return erroreModulo(f, 'Scrivi il nome della nuova area.', f.nuovaArea);
      const ora = id ? leggi('task', id) || t : { ...t, id: nuovoId() };   // parto dalla versione più recente, non da quella di quando ho aperto
      const stato = f.stato.value, quando = f.quando.value;
      const nuovo = { ...ora, titolo, area, stato, quando, note: f.note.value };
      if (stato !== ora.stato) nuovo.fatto_il = stato === 'fatto' ? new Date().toISOString() : '';
      if (id) {
        const cambi = [stato !== ora.stato && 'Stato: ' + NOME_STATO[stato], quando !== ora.quando && (quando ? 'Data: ' + giornoBreve(quando) : 'Data tolta')].filter(Boolean);
        if (cambi.length) nuovo.extra = conLog(ora, cambi.join(' · '));
      }
      if (!await prova(() => salva('task', nuovo))) return false;
      messaggio(id ? 'Task salvata' : 'Task aggiunta');
      return true;
    }
  });
}

const eventiTask = {
  click(e) {
    const b = s => e.target.closest(s);
    let x;
    if ((x = b('[data-spunta]'))) return void cambiaStato(x.dataset.spunta, leggi('task', x.dataset.spunta).stato === 'fatto' ? 'fare' : 'fatto');
    if ((x = b('[data-apri]'))) return moduloTask(x.dataset.apri);
    if ((x = b('[data-filtro]'))) { vistaT.filtro = x.dataset.filtro; vistaT.fatte = 30; return disegna(); }
    if (b('[data-altre]')) { vistaT.fatte += 50; return disegna(); }
    if (b('[data-cerca]')) {
      vistaT.cerca = !vistaT.cerca;
      if (!vistaT.cerca) { vistaT.testo = ''; vistaT.area = ''; }
      disegna();
      if (vistaT.cerca) $('[data-testo]').focus();
      return;
    }
    if (b('[data-nuovo]')) moduloTask(null);
  },
  input(e) { if (e.target.matches('[data-testo]')) { vistaT.testo = e.target.value; disegna(); } },
  change(e) { if (e.target.matches('[data-area]')) { vistaT.area = e.target.value; disegna(); } }
};
