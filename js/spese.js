'use strict';
/* Schermata Spese */
const CATEGORIE = ['Spesa alimentare', 'Cibo fuori e uscite', 'Trasporti', 'Viaggi', 'Salute e medicine', 'Sport e integratori', 'Abbigliamento e accessori', 'Cura personale',
  'Amazon e shopping online', 'Casa e bollette', 'Telefono, tech e abbonamenti', 'Studio e libri', 'Regali e altro'];
const vistaS = { mese: oggi().slice(0, 7), cat: '' };
const somma = l => tondo(l.reduce((a, s) => a + (s.importo || 0), 0));

/* le categorie più usate negli ultimi 90 giorni vengono prima */
function categorie() {
  const da = piuGiorni(oggi(), -90), usi = {};
  const tutte = lista('spese');
  tutte.forEach(s => { if (s.data >= da) usi[s.categoria] = (usi[s.categoria] || 0) + 1; });
  return [...new Set(CATEGORIE.concat(tutte.map(s => s.categoria).filter(Boolean)))].sort((a, b) => (usi[b] || 0) - (usi[a] || 0));
}
const spostaMese = (m, n) => { const d = daIso(m + '-15'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };

function vistaSpese() {
  const del = lista('spese').filter(s => s.data.slice(0, 7) === vistaS.mese);
  const totale = somma(del), attuale = vistaS.mese === oggi().slice(0, 7);
  const perCat = {};
  del.forEach(s => { (perCat[s.categoria || 'Senza categoria'] ||= []).push(s); });
  const righe = Object.entries(perCat).map(([c, l]) => [c, somma(l)]).sort((a, b) => b[1] - a[1]);
  if (vistaS.cat && !perCat[vistaS.cat]) vistaS.cat = '';
  const massimo = Math.max(1, ...righe.map(r => r[1]));
  const mostra = del.filter(s => !vistaS.cat || (s.categoria || 'Senza categoria') === vistaS.cat).sort((a, b) => confronta(b.data, a.data) || confronta(b.creato, a.creato));
  const giorni = [...new Set(mostra.map(s => s.data))];
  return `${testata('Spese', '', 'Nuova spesa')}
    <div class="mese"><button type="button" class="tondo" data-mese="-1" aria-label="Mese precedente">${ic('prima')}</button><h2 aria-live="polite">${mese(vistaS.mese + '-01')}</h2>
      <button type="button" class="tondo" data-mese="1" aria-label="Mese successivo"${attuale ? ' disabled' : ''}>${ic('dopo')}</button></div>
    <div class="colonne"><section class="carta riassunto" aria-label="Riassunto del mese"><p class="tenue">Totale del mese</p><p class="cifra">${euro(totale)}</p>
      ${righe.length ? `<ul class="barre">${righe.map(([c, n]) => `<li><button type="button" data-cat="${esc(c)}" aria-pressed="${vistaS.cat === c}"><span>${esc(c)}</span><span>${euro(n)}</span><i><b style="width:${Math.max(1, n / massimo * 100)}%"></b></i></button></li>`).join('')}</ul>
      ${vistaS.cat ? '<button type="button" class="largo" data-cat="">Mostra tutte le categorie</button>' : ''}` : ''}</section>
    <div>${giorni.map(g => { const l = mostra.filter(s => s.data === g); return `<section class="gruppo"><h2>${giornoLungo(g)} <b>${euro(somma(l))}</b></h2><ul class="elenco">${l.map(s =>
      `<li class="voce"><button type="button" class="apri tra" data-apri="${esc(s.id)}"><span><strong>${esc(s.nota || s.categoria)}</strong>${s.nota ? `<span class="info"><span>${esc(s.categoria)}</span></span>` : ''}</span><span class="importo">${euro(s.importo)}</span></button></li>`).join('')}</ul></section>`; }).join('') ||
      vuoto('Nessuna spesa in questo mese.')}</div></div>`;
}

function moduloSpesa(id) {
  const s = id ? leggi('spese', id) : { data: oggi(), importo: null, categoria: '', nota: '', extra: {} };
  if (!s) return;
  const cat = categorie();
  if (s.categoria && !cat.includes(s.categoria)) cat.unshift(s.categoria);
  apriModulo({
    titolo: id ? 'Spesa' : 'Nuova spesa',
    corpo: `<label class="campo grande"><span>Importo in euro</span><input name="importo" inputmode="decimal" placeholder="0,00" value="${scriviNumero(s.importo)}"></label>
      <fieldset><legend>Categoria</legend>${scelte('categoria', cat.map(c => [c, c]), s.categoria)}</fieldset>
      ${campo('Nota', `<input name="nota" maxlength="300" placeholder="Facoltativa" enterkeyhint="done" value="${esc(s.nota)}">`)}
      ${campo('Data', `<input type="date" name="data" value="${esc(s.data)}">`)}`,
    elimina: id && (() => eliminaVoce('spese', id, 'Spesa eliminata')),
    pronto(f) { if (!id) f.importo.focus(); },
    async salva(f) {
      const importo = leggiNumero(f.importo.value);
      if (importo === null || importo <= 0) return erroreModulo(f, 'Scrivi un importo valido, per esempio 12,50.', f.importo);
      if (!f.categoria.value) return erroreModulo(f, 'Scegli una categoria.');
      if (!f.data.value) return erroreModulo(f, 'Scegli la data.', f.data);
      const ora = id ? leggi('spese', id) || s : { ...s, id: nuovoId() };
      const nuova = { ...ora, importo: tondo(importo), categoria: f.categoria.value, nota: f.nota.value.trim(), data: f.data.value };
      if (!await prova(() => salva('spese', nuova))) return false;
      vistaS.mese = nuova.data.slice(0, 7);
      vistaS.cat = '';
      disegna();
      messaggio(`${id ? 'Spesa salvata' : 'Spesa aggiunta'}: ${euro(nuova.importo)}`);
      return true;
    }
  });
}

const eventiSpese = {
  click(e) {
    let x;
    if ((x = e.target.closest('[data-mese]'))) { vistaS.mese = spostaMese(vistaS.mese, +x.dataset.mese); vistaS.cat = ''; return disegna(); }
    if ((x = e.target.closest('[data-cat]'))) { vistaS.cat = vistaS.cat === x.dataset.cat ? '' : x.dataset.cat; return disegna(); }
    if ((x = e.target.closest('[data-apri]'))) return moduloSpesa(x.dataset.apri);
    if (e.target.closest('[data-nuovo]')) moduloSpesa(null);
  }
};
