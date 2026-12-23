'use strict';
/* Schermata Allenamenti */
const TIPI_SPORT = ['Palestra pesi', "Corsa all'aperto", 'Cardio', 'Allenamento Hyrox', 'Circuito', 'Calcio', 'Mobilità e stretching'];
const SPLIT = ['Petto e tricipiti', 'Schiena e bicipiti', 'Gambe, polpacci e spalle', 'Sessione libera'];
const MACCHINE = ['Tapis roulant', 'Bike', 'Air bike', 'Vogatore', 'SkiErg'];
const ELASTICI = ['Molto leggero', 'Leggero', 'Medio', 'Forte', 'Molto forte'];
const ESERCIZI = {
  'Petto': ['Panca piana con bilanciere', 'Panca inclinata con bilanciere', 'Panca piana con manubri', 'Panca inclinata con manubri', 'Croci con manubri', 'Croci ai cavi', 'Chest press', 'Pectoral machine', 'Fly alla macchina', 'Piegamenti'],
  'Tricipiti': ['Dips', 'French press', 'Push down ai cavi', 'Estensioni sopra la testa', 'Panca presa stretta', 'Kickback'],
  'Dorsali / schiena': ['Stacco da terra', 'Trazioni', 'Stacco da terra al multipower (Smith machine)', 'Stacco con trap bar', 'Lat machine', 'Rematore con bilanciere', 'Rematore con manubrio', 'Rematore prono con manubri', 'Pulley basso', 'T-bar row', 'Pull over ai cavi', 'Chin up'],
  'Bicipiti': ['Curl con bilanciere', 'Curl con manubri', 'Curl a martello', 'Curl alla panca Scott', 'Curl ai cavi'],
  'Avambracci': ['Curl dei polsi'], 'Trapezi': ['Scrollate'], 'Lombari': ['Hyperextension'],
  'Quadricipiti': ['Squat', 'Leg press', 'Affondi', 'Leg extension', 'Squat bulgaro', 'Hack squat', 'Front squat'],
  'Femorali': ['Leg curl', 'Stacco rumeno', 'Good morning'], 'Glutei': ['Hip thrust', 'Slanci ai cavi'],
  'Polpacci': ['Calf in piedi', 'Calf seduto', 'Calf alla pressa'],
  'Spalle': ['Military press', 'Alzate laterali', 'Alzate frontali', 'Lento con manubri', 'Arnold press', 'Alzate a 90° (deltoide posteriore)', 'Face pull'],
  'Addominali / core': ['Crunch al cavo alto', 'Alzate gambe alla sbarra', 'Plank', 'Plank laterale', 'Crunch con peso sopra la testa', 'Crunch su panca declinata con peso', 'Crunch', 'Leg raise a terra', 'Russian twist', 'Ab wheel']
};
const MUSCOLO = Object.fromEntries(Object.entries(ESERCIZI).flatMap(([m, l]) => l.map(n => [n, m])));
const A_TEMPO = ['Plank', 'Plank laterale'];
/* dati arrivati dalla vecchia app che il modulo non fa modificare, ma che si devono poter leggere */
const ALTRI_DATI = { allen: 'Tipo di corsa', scheda: 'Scheda cardio', fatto: 'Fatto', lavoro: 'Lavoro', recupero: 'Recupero', rip: 'Ripetizioni', resistenza: 'Resistenza', intensita: 'Intensità', cadenza: 'Cadenza', dislivello: 'Dislivello in m',
  te: 'Training Effect', prest: 'Rispetto al solito', dopo: 'Energia dopo, da 1 a 5', testo: 'Altro' };
const vistaA = { tipo: '', quanti: 20 };

const conPesi = t => t === 'Palestra pesi';
const conCorsa = t => t === 'Cardio' || /^Corsa/.test(t);
const ordineAll = (a, b) => confronta(b.data, a.data) || confronta(b.creato, a.creato);
const secondi = a => a.extra.sec || Math.round((a.ore || 0) * 3600);

function carico(x) {
  if (x.elastico) return 'elastico ' + x.elastico.toLowerCase();
  if (x.peso > 0) return num(x.peso) + ' kg';
  if (x.peso < 0) return num(-x.peso) + ' kg di aiuto';
  return '';
}
const quanto = x => x.fatto ? x.fatto + (x.tempo ? ' s' : '') : x.serie && x.rip ? `${x.serie}×${x.rip}${x.tempo ? ' s' : ''}` : '';
const riassunto = x => [quanto(x), carico(x)].filter(Boolean).join(' · ');
function passo(a) {
  if (!a.km || !(a.tipo !== 'Cardio' || a.macchina === 'Tapis roulant')) return '';
  return minSec(secondi(a) / a.km) + ' /km';
}

function cartaAllenamento(a) {
  const e = a.esercizi;
  const info = [a.ore ? durata(a.ore) : '', a.macchina, a.km ? num(a.km) + ' km' : '', passo(a), a.extra.fcMedia ? 'FC ' + a.extra.fcMedia : '', a.rpe ? 'Fatica ' + a.rpe + '/10' : ''].filter(Boolean);
  return `<li><button type="button" class="carta sessione" data-apri="${esc(a.id)}"><span class="tenue">${giornoLungo(a.data)}</span><strong>${esc(a.split || a.tipo)}</strong>
    <span class="info">${info.map(x => `<span>${esc(x)}</span>`).join('')}</span>
    ${e.length ? `<span class="righe">${e.slice(0, 4).map(x => `<span><span>${esc(x.nome)}</span><span>${esc(riassunto(x))}</span></span>`).join('')}${e.length > 4 ? `<span class="tenue">e altri ${e.length - 4}</span>` : ''}</span>` : a.nota ? `<span class="nota">${esc(a.nota)}</span>` : ''}</button></li>`;
}
const periodo = (titolo, l) => `<div class="carta"><p class="tenue">${titolo}</p><p class="cifra">${l.length}</p><p>${durata(l.reduce((s, a) => s + (a.ore || 0), 0))} in tutto</p></div>`;

function vistaAllenamenti() {
  const tutti = lista('allenamenti').sort(ordineAll), g = oggi();
  const tipi = [...new Set(tutti.map(a => a.tipo))].sort(confronta);
  if (!tipi.includes(vistaA.tipo)) vistaA.tipo = '';
  const scelti = tutti.filter(a => !vistaA.tipo || a.tipo === vistaA.tipo), mostra = scelti.slice(0, vistaA.quanti);
  const mesi = [...new Set(mostra.map(a => a.data.slice(0, 7)))];
  return `${testata('Allenamenti', '', 'Nuovo allenamento')}
    <div class="due">${periodo('Questa settimana', tutti.filter(a => a.data >= lunedi(g) && a.data <= g))}${periodo('Ultimi 30 giorni', tutti.filter(a => a.data > piuGiorni(g, -30) && a.data <= g))}</div>
    ${tipi.length > 1 ? `<div class="filtri"><select data-tipo aria-label="Tipo di allenamento"><option value="">Tutti i tipi</option>${opzioni(tipi, vistaA.tipo)}</select></div>` : ''}
    ${mesi.map(m => `<section class="gruppo"><h2>${mese(m + '-01')}</h2><ul class="griglia">${mostra.filter(a => a.data.slice(0, 7) === m).map(cartaAllenamento).join('')}</ul></section>`).join('') || vuoto('Ancora nessun allenamento.')}
    ${scelti.length > mostra.length ? '<button type="button" class="largo" data-altri>Mostra altri</button>' : ''}`;
}

/* ultima volta che è stato fatto un esercizio, prima di quello che si sta scrivendo */
function ultimaVolta(nome, fino, escludi) {
  const n = semplice(nome.trim());
  if (!n) return null;
  for (const a of lista('allenamenti').filter(a => a.id !== escludi && a.data <= fino).sort(ordineAll)) {
    const x = a.esercizi.find(x => semplice(x.nome) === n);
    if (x) return { data: a.data, x };
  }
  return null;
}

function rigaEsercizio(x) {
  const aiuto = x.elastico ? 'elastico' : x.peso < 0 ? 'macchina' : '';
  const v = (k, etichetta, val, tipo = 'numeric') => `<label class="campo"><span>${etichetta}</span><input data-k="${k}" inputmode="${tipo}" value="${scriviNumero(val)}"></label>`;
  return `<div class="esercizio" data-orig="${esc(JSON.stringify(x))}">
    <div class="nome"><label class="campo"><span>Esercizio</span><input data-k="nome" list="nomi-esercizi" maxlength="80" value="${esc(x.nome || '')}"></label>
      <button type="button" class="tondo" data-togli aria-label="Togli esercizio">${ic('cestino')}</button></div>
    <p class="ultima tenue" data-ultima></p>
    <div class="quattro">${v('serie', 'Serie', x.serie)}${v('rip', x.tempo ? 'Secondi' : 'Ripet.', x.rip)}${v('peso', aiuto === 'macchina' ? 'Aiuto kg' : 'Kg', x.peso ? Math.abs(x.peso) : '', 'decimal')}${v('pausa', 'Pausa s', x.pausa ? Math.round(x.pausa * 60) : '')}</div>
    <details${x.fatto || x.nota || aiuto ? ' open' : ''}><summary>Altri dettagli</summary>
      <div class="coppia"><label class="campo"><span>Aiuto</span><select data-k="aiuto">${opzioni([['', 'Nessuno'], ['macchina', 'Macchina assistita'], ['elastico', 'Elastico']], aiuto)}</select></label>
      <label class="campo" data-solo-elastico${aiuto === 'elastico' ? '' : ' hidden'}><span>Elastico</span><select data-k="elastico">${opzioni(ELASTICI, x.elastico || 'Medio')}</select></label></div>
      <label class="campo"><span>Serie reali, se diverse</span><input data-k="fatto" maxlength="60" placeholder="Es. 4x8 + 1x7" value="${esc(x.fatto || '')}"></label>
      <label class="campo"><span>Nota</span><input data-k="nota" maxlength="300" value="${esc(x.nota || '')}"></label>
      <label class="interruttore"><input type="checkbox" data-k="tempo"${x.tempo ? ' checked' : ''}><span>Si misura in secondi</span></label></details></div>`;
}
/* legge una riga del modulo; tiene i campi che il modulo non mostra */
function leggiEsercizio(r) {
  const v = k => $(`[data-k="${k}"]`, r).value.trim();
  const nome = v('nome').replace(/\s+/g, ' ');
  if (!nome) return v('serie') || v('rip') || v('peso') ? { errore: "Scrivi il nome dell'esercizio.", campo: $('[data-k="nome"]', r) } : null;
  const x = { ...JSON.parse(r.dataset.orig), nome };
  for (const k of ['serie', 'rip']) {
    const n = leggiNumero(v(k));
    if (n === null || n <= 0) return { errore: `${nome}: scrivi serie e ${$('[data-k="tempo"]', r).checked ? 'secondi' : 'ripetizioni'}.`, campo: $(`[data-k="${k}"]`, r) };
    x[k] = Math.round(n);
  }
  const peso = v('peso') ? leggiNumero(v('peso')) : 0, pausa = v('pausa') ? leggiNumero(v('pausa')) : 0;
  if (peso === null || pausa === null) return { errore: `${nome}: controlla peso e pausa.`, campo: $('[data-k="peso"]', r) };
  const aiuto = v('aiuto');
  x.peso = aiuto === 'elastico' ? 0 : aiuto === 'macchina' ? -Math.abs(peso) : Math.abs(peso);
  const metti = (k, val) => { if (val) x[k] = val; else delete x[k]; };
  metti('elastico', aiuto === 'elastico' && v('elastico'));
  metti('pausa', pausa > 0 && tondo(pausa / 60, 4));
  metti('fatto', v('fatto'));
  metti('nota', v('nota'));
  metti('tempo', $('[data-k="tempo"]', r).checked);
  const u = ultimaVolta(nome, '9999', null);
  metti('muscolo', MUSCOLO[nome] || (u && u.x.muscolo) || x.muscolo);
  return x;
}

function moduloAllenamento(id) {
  const ultimo = lista('allenamenti').sort(ordineAll);
  const a = id ? leggi('allenamenti', id) : { data: oggi(), tipo: ultimo[0] ? ultimo[0].tipo : TIPI_SPORT[0], ore: null, split: '', macchina: '', km: null, rpe: null, esercizi: [], nota: '', extra: {} };
  if (!a) return;
  if (!id) {   // propone la scheda che non fai da più tempo
    const fatti = SPLIT.slice(0, 3).map(s => [s, (ultimo.find(x => x.split === s) || { data: '' }).data]).sort((x, y) => confronta(x[1], y[1]));
    a.split = fatti[0][0];
  }
  const tipi = [...new Set([...TIPI_SPORT, ...ultimo.map(x => x.tipo), a.tipo].filter(Boolean))];
  const splits = [...new Set([...SPLIT, a.split].filter(Boolean))], macchine = [...new Set([...MACCHINE, a.macchina].filter(Boolean))];
  const nomi = [...new Set([...ultimo.flatMap(x => x.esercizi.map(e => e.nome)), ...Object.keys(MUSCOLO)])].filter(Boolean).sort(confronta);
  const sec = id ? secondi(a) : 0;
  const x = (k, etichetta, tipo = 'numeric') => `<label class="campo"><span>${etichetta}</span><input name="${k}" inputmode="${tipo}" value="${scriviNumero(a.extra[k])}"></label>`;
  const altri = Object.entries(ALTRI_DATI).filter(([k]) => ['string', 'number'].includes(typeof a.extra[k]));
  apriModulo({
    titolo: id ? 'Allenamento' : 'Nuovo allenamento',
    corpo: `<div class="coppia">${campo('Tipo', `<select name="tipo">${opzioni(tipi, a.tipo)}</select>`)}${campo('Data', `<input type="date" name="data" value="${esc(a.data)}">`)}</div>
      <div data-solo="pesi">${campo('Scheda', `<select name="split">${opzioni(splits, a.split)}</select>`)}</div>
      <div data-solo="corsa" class="coppia"><span data-solo-macchina>${campo('Macchina', `<select name="macchina"><option value="">Nessuna</option>${opzioni(macchine, a.macchina)}</select>`)}</span>${campo('Distanza in km', `<input name="km" inputmode="decimal" value="${scriviNumero(a.km)}">`)}</div>
      <div class="coppia">${campo('Durata, minuti', `<input name="minuti" inputmode="numeric" value="${sec ? Math.floor(sec / 60) : ''}">`)}<span data-solo="corsa">${campo('Secondi', `<input name="secondi" inputmode="numeric" value="${sec % 60 || ''}">`)}</span></div>
      <div data-solo="pesi"><h3>Esercizi</h3><button type="button" class="largo" data-ripeti hidden></button><div data-esercizi>${a.esercizi.map(rigaEsercizio).join('')}</div>
        <button type="button" class="largo" data-aggiungi>${ic('piu')}Aggiungi esercizio</button><datalist id="nomi-esercizi">${nomi.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
      <fieldset><legend>Fatica, da 1 a 10</legend>${scelte('rpe', Array.from({ length: 10 }, (_, i) => [String(i + 1), String(i + 1)]), a.rpe ? String(a.rpe) : '', 'numeri')}</fieldset>
      ${campo('Nota', `<textarea name="nota" rows="3" maxlength="5000">${esc(a.nota)}</textarea>`)}
      <details${['fcMedia', 'fcMax', 'kcal'].some(k => a.extra[k]) ? ' open' : ''}><summary>Dati dell'orologio</summary><div class="tre">${x('fcMedia', 'FC media')}${x('fcMax', 'FC massima')}${x('kcal', 'Calorie')}</div></details>${altri.length ? `<details><summary>Altri dati</summary><dl>${altri.map(([k, n]) => `<div><dt>${n}</dt><dd>${esc(typeof a.extra[k] === 'number' ? num(a.extra[k]) : a.extra[k])}</dd></div>`).join('')}</dl></details>` : ''}`,
    elimina: id && (() => eliminaVoce('allenamenti', id, 'Allenamento eliminato')),
    pronto(f) {
      const box = $('[data-esercizi]', f);
      const suggerisci = r => {
        const u = ultimaVolta($('[data-k="nome"]', r).value, f.data.value || oggi(), id);
        $('[data-ultima]', r).textContent = u ? `Ultima volta, ${giornoBreve(u.data)}: ${riassunto(u.x)}` : '';
      };
      const precedente = () => lista('allenamenti').filter(y => y.id !== id && y.split === f.split.value && y.esercizi.length).sort(ordineAll)[0];
      const aggiorna = () => {
        const t = f.tipo.value, b = $('[data-ripeti]', f), p = precedente();
        f.querySelectorAll('[data-solo="pesi"]').forEach(e => { e.hidden = !conPesi(t); });
        f.querySelectorAll('[data-solo="corsa"]').forEach(e => { e.hidden = !conCorsa(t); });
        $('[data-solo-macchina]', f).hidden = t !== 'Cardio';
        b.hidden = !p || box.children.length > 0;
        if (p) b.textContent = `Parti dagli esercizi del ${giornoBreve(p.data)}`;
        [...box.children].forEach(suggerisci);
      };
      f.addEventListener('change', e => {
        const r = e.target.closest('.esercizio'), k = e.target.dataset.k;
        if (r && k === 'nome') {
          suggerisci(r);
          const c = $('[data-k="tempo"]', r);
          if (A_TEMPO.includes(e.target.value) && !c.checked) { c.checked = true; $('[data-k="rip"]', r).previousElementSibling.textContent = 'Secondi'; }
        }
        if (r && k === 'tempo') $('[data-k="rip"]', r).previousElementSibling.textContent = e.target.checked ? 'Secondi' : 'Ripet.';
        if (r && k === 'aiuto') { $('[data-solo-elastico]', r).hidden = e.target.value !== 'elastico'; $('[data-k="peso"]', r).previousElementSibling.textContent = e.target.value === 'macchina' ? 'Aiuto kg' : 'Kg'; }
        if (['tipo', 'split', 'data'].includes(e.target.name)) aggiorna();
      });
      f.addEventListener('click', e => {
        if (e.target.closest('[data-aggiungi]')) { box.insertAdjacentHTML('beforeend', rigaEsercizio({})); $('[data-k="nome"]', box.lastElementChild).focus(); aggiorna(); f.segnaToccato(); }
        const t = e.target.closest('[data-togli]');
        if (t) { t.closest('.esercizio').remove(); aggiorna(); f.segnaToccato(); }
        if (e.target.closest('[data-ripeti]')) {
          // copia esercizi, serie e pesi dell'ultima volta; non le note e le serie reali, che valgono per quel giorno
          box.innerHTML = precedente().esercizi.map(({ nota, fatto, ...y }) => rigaEsercizio(y)).join('');
          aggiorna(); f.segnaToccato();
        }
      });
      aggiorna();
    },
    async salva(f) {
      const ora = id ? leggi('allenamenti', id) || a : { ...a, id: nuovoId() };
      const t = f.tipo.value, corsa = conCorsa(t);
      if (!f.data.value) return erroreModulo(f, 'Scegli la data.', f.data);
      const min = f.minuti.value.trim() ? leggiNumero(f.minuti.value) : 0, s = corsa && f.secondi.value.trim() ? leggiNumero(f.secondi.value) : 0;
      if (min === null || s === null || min < 0 || s < 0 || min * 60 + s <= 0) return erroreModulo(f, 'Scrivi la durata in minuti.', f.minuti);
      const km = corsa && f.km.value.trim() ? leggiNumero(f.km.value) : null;
      if (corsa && f.km.value.trim() && !(km > 0)) return erroreModulo(f, 'Controlla la distanza.', f.km);
      const tot = Math.round(min * 60 + s), extra = { ...ora.extra };
      const nuovo = { ...ora, tipo: t, data: f.data.value, ore: tondo(tot / 3600, 4), rpe: f.rpe.value ? +f.rpe.value : null, nota: f.nota.value.trim(), extra };
      if (corsa) { nuovo.km = km; nuovo.macchina = t === 'Cardio' ? f.macchina.value : ''; extra.sec = tot; } else delete extra.sec;
      for (const k of ['fcMedia', 'fcMax', 'kcal']) {
        const n = f[k].value.trim() ? leggiNumero(f[k].value) : null;
        if (f[k].value.trim() && !(n > 0)) return erroreModulo(f, "Controlla i dati dell'orologio.", f[k]);
        if (n) extra[k] = Math.round(n); else delete extra[k];
      }
      if (conPesi(t)) {
        const es = [];
        for (const r of f.querySelectorAll('.esercizio')) {
          const y = leggiEsercizio(r);
          if (y && y.errore) return erroreModulo(f, y.errore, y.campo);
          if (y) es.push(y);
        }
        nuovo.esercizi = es;
        nuovo.split = f.split.value;
        const m = [...new Set([...(extra.muscoli || []), ...es.map(y => y.muscolo).filter(Boolean)])];
        if (m.length) extra.muscoli = m;
      } else if (!id) nuovo.split = '';
      if (!await prova(() => salva('allenamenti', nuovo))) return false;
      messaggio(id ? 'Allenamento salvato' : 'Allenamento aggiunto');
      return true;
    }
  });
}

const eventiAllenamenti = {
  click(e) {
    const x = e.target.closest('[data-apri]');
    if (x) return moduloAllenamento(x.dataset.apri);
    if (e.target.closest('[data-altri]')) { vistaA.quanti += 30; return disegna(); }
    if (e.target.closest('[data-nuovo]')) moduloAllenamento(null);
  },
  change(e) { if (e.target.matches('[data-tipo]')) { vistaA.tipo = e.target.value; vistaA.quanti = 20; disegna(); } }
};
