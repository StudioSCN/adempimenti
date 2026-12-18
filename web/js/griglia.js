// Griglia riutilizzabile: ogni colonna è ordinabile (clic sull'intestazione)
// e filtrabile (riga di filtri sotto le intestazioni).
//
// Definizione di una colonna:
//   id          identificativo univoco (anche chiave del filtro salvato)
//   titolo      testo dell'intestazione
//   tipo        'testo' (default) | 'scelta' | 'booleano'
//   valore      r => valore grezzo           (default: r[id])
//   testo       r => testo da mostrare/filtrare (default: valore come stringa)
//   html        r => HTML della cella        (default: testo con escape)
//   ordina      r => chiave di ordinamento   (default: testo per 'scelta', altrimenti valore)
//   opzioni     [{ valore, etichetta }]      per il filtro delle colonne 'scelta'
//   classe      classe CSS di intestazione e celle
//   classeCella r => classi CSS aggiuntive della singola cella
//   fissa       true: resta a sinistra nello scorrimento orizzontale (sempre per prima)
//   gruppo      nome del blocco: colonne consecutive con lo stesso gruppo hanno
//               un'intestazione comune e sono separate dalle altre
//               (il blocco si comprime/espande dal pulsante nella sua intestazione)
//   idGruppo    chiave stabile del blocco per ricordare se è compresso (default: gruppo)
//   sempreVisibile  true: la colonna resta visibile anche col blocco compresso
//   modifica    modifica direttamente nella cella:
//                 { editor: r => HTML di un input/select, leggi: el => valore,
//                   salva: async (r, valore) => true se riuscito }
//               oppure, per le caselle sempre visibili nella cella (html con
//               <input type="checkbox" data-casella>):
//                 { casella: true, salva: async (r, spuntata) => true se riuscito }
//   filtrabile / ordinabile   false per disattivare
//
// Opzioni della griglia: id, colonne, chiaveRiga, onClickRiga, classeRiga,
//   testoVuoto, ordinamentoIniziale, azioniGruppo (nomeGruppo => HTML extra
//   nell'intestazione del blocco).
//
// Filtri e ordinamento restano memorizzati (per id griglia) finché la pagina è aperta.
// L'ordine delle colonne si cambia trascinando le intestazioni (drag&drop), la
// larghezza trascinando il bordo destro (doppio clic: adatta al contenuto). Sono
// preferenze personali: restano salvate nel browser, per utente e per id griglia.

import { esc } from './utils.js';

const statiSalvati = new Map();
const collator = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
const VUOTO = '__vuoto__';

const vuoto = (v) => v === null || v === undefined || v === '';

let utenteCorrente = 'anonimo';
/** Da chiamare dopo il login: le preferenze delle colonne sono salvate per utente. */
export function impostaUtenteGriglia(id) { utenteCorrente = id ?? 'anonimo'; }

// Preferenze personali della griglia nel browser: 'colonne' (ordine) e 'larghezze'
const chiavePreferenza = (id, tipo) => `griglia:${utenteCorrente}:${id}:${tipo}`;
function leggiPreferenza(id, tipo) {
  try { return JSON.parse(localStorage.getItem(chiavePreferenza(id, tipo))) ?? null; } catch { return null; }
}
function salvaPreferenza(id, tipo, valore) {
  try {
    if (valore) localStorage.setItem(chiavePreferenza(id, tipo), JSON.stringify(valore));
    else localStorage.removeItem(chiavePreferenza(id, tipo));
  } catch { /* archivio del browser non disponibile: vale finché la pagina è aperta */ }
}
const leggiOrdineColonne = (id) => leggiPreferenza(id, 'colonne');
const salvaOrdineColonne = (id, ordine) => salvaPreferenza(id, 'colonne', ordine);

const LARGHEZZA_MINIMA = 40; // px

/** Applica un ordine salvato (elenco di id); le colonne non presenti restano in fondo.
 *  Le colonne "fisse" restano sempre per prime. */
function ordinaColonne(colonne, ordine) {
  const fissePrima = (elenco) => [...elenco.filter((c) => c.fissa), ...elenco.filter((c) => !c.fissa)];
  if (!Array.isArray(ordine)) return fissePrima(colonne);
  const pos = new Map(ordine.map((id, i) => [id, i]));
  return fissePrima(colonne
    .map((c, i) => ({ c, chiave: pos.get(c.id) ?? ordine.length + i }))
    .sort((a, b) => a.chiave - b.chiave)
    .map((x) => x.c));
}

export function creaGriglia(contenitore, opzioni) {
  const {
    id,
    colonne: colonneDefinite,
    chiaveRiga = (r) => r.id,
    onClickRiga = null,
    classeRiga = null,
    testoVuoto = 'Nessun elemento.',
    ordinamentoIniziale = null, // { col, dir: 'asc' | 'desc' }
    azioniGruppo = null,
  } = opzioni;

  if (!statiSalvati.has(id)) statiSalvati.set(id, { ordina: ordinamentoIniziale, filtri: {} });
  const stato = statiSalvati.get(id);

  // tutte: tutte le colonne nell'ordine scelto; colonne: quelle mostrate (i blocchi
  // compressi sono sostituiti da una sola colonna segnaposto)
  let tutte = ordinaColonne(colonneDefinite, leggiOrdineColonne(id));
  const chiaveBlocco = (c) => c.idGruppo ?? c.gruppo;
  let chiusi = new Set(leggiPreferenza(id, 'blocchi') ?? []);
  const segnaposto = (c) => ({
    id: `__blocco__${chiaveBlocco(c)}`,
    titolo: '',
    gruppo: c.gruppo,
    idGruppo: chiaveBlocco(c),
    segnaposto: true,
    ordinabile: false,
    filtrabile: false,
    testo: () => '',
    html: () => '',
    classe: 'segnaposto',
    classeCella: c.classeCella,
  });
  function calcolaVisibili() {
    const risultato = [];
    const fatti = new Set();
    for (const c of tutte) {
      const k = c.gruppo ? chiaveBlocco(c) : null;
      if (!k || !chiusi.has(k) || c.sempreVisibile) risultato.push(c);
      else if (!fatti.has(k) && !tutte.some((x) => x.sempreVisibile && chiaveBlocco(x) === k)) {
        // blocco compresso senza colonne sempre visibili: una colonna segnaposto
        fatti.add(k);
        risultato.push(segnaposto(c));
      }
    }
    return risultato;
  }
  let colonne = calcolaVisibili();
  // Larghezze impostate a mano (px); le colonne senza larghezza si adattano al contenuto
  let larghezze = leggiPreferenza(id, 'larghezze') ?? {};
  const stileLarghezza = (c) => (larghezze[c.id]
    ? `width:${larghezze[c.id]}px;min-width:${larghezze[c.id]}px;max-width:${larghezze[c.id]}px;` : '');
  let righe = [];
  let visibili = [];
  let perChiave = new Map();
  let sinistre = []; // posizione "left" delle colonne fisse (px)
  let inizioGruppo = new Set(); // id delle colonne che aprono un blocco

  const valore = (c, r) => (c.valore ? c.valore(r) : r[c.id]);
  const testo = (c, r) => {
    if (c.testo) return c.testo(r) ?? '';
    const v = valore(c, r);
    if (c.tipo === 'booleano') return v ? 'Sì' : 'No';
    return vuoto(v) ? '' : String(v);
  };
  const cella = (c, r) => (c.html ? c.html(r) : esc(testo(c, r)));
  const chiaveOrdine = (c, r) => {
    if (c.ordina) return c.ordina(r);
    return c.tipo === 'scelta' ? testo(c, r) : valore(c, r);
  };
  const classi = (c) => [
    c.classe ?? '',
    c.fissa ? 'fissa' : '',
    inizioGruppo.has(c.id) ? 'inizio-gruppo' : '',
  ].join(' ');
  const stileFissa = (i) => (colonne[i].fissa && sinistre[i] !== undefined ? `left:${sinistre[i]}px;` : '');

  /** Classi, suggerimento e contenuto di una cella del corpo. */
  function datiCella(col, r) {
    const modificabile = col.modifica && !col.modifica.casella;
    return {
      classe: [
        classi(col),
        larghezze[col.id] ? 'tagliata' : '',
        modificabile ? 'modificabile' : '',
        col.classeCella ? col.classeCella(r) : '',
      ].join(' '),
      title: larghezze[col.id] ? testo(col, r) : (modificabile ? 'Clic per modificare' : ''),
      html: cella(col, r),
    };
  }

  const htmlCella = (col, r, i) => {
    const d = datiCella(col, r);
    const stile = stileLarghezza(col) + stileFissa(i);
    return `<td class="${d.classe}"${stile ? ` style="${stile}"` : ''}${d.title ? ` title="${esc(d.title)}"` : ''}>${d.html}</td>`;
  };

  const classiRiga = (r) => `${onClickRiga ? 'cliccabile' : ''} ${classeRiga ? classeRiga(r) : ''}`;

  function controlloFiltro(c) {
    if (c.filtrabile === false) return '';
    const f = stato.filtri[c.id] ?? '';
    const sel = (v) => (f === v ? ' selected' : '');
    if (c.tipo === 'booleano') {
      return `<select data-filtro="${esc(c.id)}" aria-label="Filtra ${esc(c.titolo)}">
        <option value="">Tutti</option>
        <option value="si"${sel('si')}>Sì</option>
        <option value="no"${sel('no')}>No</option>
      </select>`;
    }
    if (c.tipo === 'scelta') {
      return `<select data-filtro="${esc(c.id)}" aria-label="Filtra ${esc(c.titolo)}">
        <option value="">Tutti</option>
        ${(c.opzioni ?? []).map((o) => `<option value="${esc(o.valore)}"${sel(String(o.valore))}>${esc(o.etichetta)}</option>`).join('')}
        <option value="${VUOTO}"${sel(VUOTO)}>(vuoto)</option>
      </select>`;
    }
    return `<input type="search" data-filtro="${esc(c.id)}" value="${esc(f)}" placeholder="Filtra…" aria-label="Filtra ${esc(c.titolo)}">`;
  }

  contenitore.innerHTML = `
    <div class="griglia-info">
      <span class="conteggio"></span>
      <button type="button" class="link azzera" hidden>Azzera filtri</button>
      <button type="button" class="link ripristina-colonne" hidden title="Ordine e larghezza originali">Ripristina colonne</button>
    </div>
    <div class="griglia-scroll">
      <table class="griglia">
        <thead></thead>
        <tbody></tbody>
      </table>
    </div>`;

  const thead = contenitore.querySelector('thead');
  const tbody = contenitore.querySelector('tbody');
  const conteggio = contenitore.querySelector('.conteggio');
  const azzera = contenitore.querySelector('.azzera');
  const ripristina = contenitore.querySelector('.ripristina-colonne');

  /** Riga dei blocchi: una cella per colonna fissa, poi una per ogni sequenza di colonne con lo stesso gruppo. */
  function rigaGruppi() {
    if (!colonne.some((c) => c.gruppo)) return '';
    const celle = [];
    let i = 0;
    while (i < colonne.length) {
      const c = colonne[i];
      if (c.fissa) {
        celle.push(`<th class="fissa" data-fissa-indice="${i}"></th>`);
        i += 1;
        continue;
      }
      let j = i;
      while (j + 1 < colonne.length && !colonne[j + 1].fissa && (colonne[j + 1].gruppo ?? null) === (c.gruppo ?? null)) j += 1;
      const chiuso = c.gruppo && chiusi.has(chiaveBlocco(c));
      const azioni = c.gruppo && azioniGruppo && !chiuso ? azioniGruppo(c.gruppo) : '';
      const interruttore = c.gruppo
        ? `<button type="button" class="interruttore-blocco" data-blocco="${esc(chiaveBlocco(c))}" title="${chiuso ? 'Espandi' : 'Comprimi'} il blocco">${chiuso ? '▸' : '▾'}</button>`
        : '';
      celle.push(`<th colspan="${j - i + 1}" class="${c.gruppo ? 'blocco' : ''} ${inizioGruppo.has(c.id) ? 'inizio-gruppo' : ''}">
        ${c.gruppo ? `${interruttore}<span class="nome-blocco">${esc(c.gruppo)}</span>${azioni}` : ''}</th>`);
      i = j + 1;
    }
    return `<tr class="riga-gruppi">${celle.join('')}</tr>`;
  }

  function disegnaIntestazioni() {
    inizioGruppo = new Set(colonne
      .filter((c, i) => i > 0 && !c.fissa && (c.gruppo || colonne[i - 1].gruppo) && c.gruppo !== colonne[i - 1].gruppo)
      .map((c) => c.id));
    const stile = (c) => (stileLarghezza(c) ? ` style="${stileLarghezza(c)}"` : '');
    thead.innerHTML = `
      ${rigaGruppi()}
      <tr class="intestazioni">
        ${colonne.map((c) => `<th data-col="${esc(c.id)}" draggable="${c.fissa || c.segnaposto ? 'false' : 'true'}"${stile(c)}
             class="${c.ordinabile === false ? '' : 'ordinabile'} ${classi(c)}"
             title="${c.segnaposto ? 'Blocco compresso' : `${c.ordinabile === false ? '' : 'Clic per ordinare'}${c.fissa ? '' : ' · Trascina per spostare la colonna'}`}">${esc(c.titolo)}<span class="freccia"></span><span class="maniglia" title="Trascina per cambiare la larghezza · doppio clic per adattarla al contenuto"></span></th>`).join('')}
      </tr>
      <tr class="riga-filtri">
        ${colonne.map((c) => `<th data-col="${esc(c.id)}" class="${classi(c)}"${stile(c)}>${controlloFiltro(c)}</th>`).join('')}
      </tr>`;
    ripristina.hidden = !leggiOrdineColonne(id) && !Object.keys(larghezze).length;
  }

  function passa(r) {
    for (const c of tutte) { // anche le colonne dei blocchi compressi
      const f = stato.filtri[c.id];
      if (!f) continue;
      if (c.tipo === 'booleano') {
        if ((f === 'si') !== Boolean(valore(c, r))) return false;
      } else if (c.tipo === 'scelta') {
        const v = valore(c, r);
        if (f === VUOTO ? !vuoto(v) : String(v) !== f) return false;
      } else if (!testo(c, r).toLowerCase().includes(f.toLowerCase())) {
        return false;
      }
    }
    return true;
  }

  function confronta(a, b, c, dir) {
    const va = chiaveOrdine(c, a);
    const vb = chiaveOrdine(c, b);
    // I valori vuoti vanno sempre in fondo
    if (vuoto(va) && vuoto(vb)) return 0;
    if (vuoto(va)) return 1;
    if (vuoto(vb)) return -1;
    let r;
    if (typeof va === 'number' && typeof vb === 'number') r = va - vb;
    else if (typeof va === 'boolean' || typeof vb === 'boolean') r = Number(Boolean(vb)) - Number(Boolean(va)); // Sì prima di No
    else r = collator.compare(String(va), String(vb));
    return r * dir;
  }

  /** Colonne fisse: ognuna resta incollata a sinistra, subito dopo le precedenti. */
  function posizionaFisse() {
    const intestazioni = [...thead.querySelectorAll('.intestazioni th')];
    sinistre = [];
    let sinistra = 0;
    colonne.forEach((c, i) => {
      if (!c.fissa) return;
      sinistre[i] = sinistra;
      const ultima = !colonne[i + 1]?.fissa;
      const celle = [
        ...[...thead.querySelectorAll('tr:not(.riga-gruppi)'), ...tbody.rows]
          .map((tr) => (tr.cells.length === colonne.length ? tr.cells[i] : null)),
        thead.querySelector(`.riga-gruppi [data-fissa-indice="${i}"]`),
      ].filter(Boolean);
      for (const cel of celle) {
        cel.style.left = `${sinistra}px`;
        cel.classList.toggle('ultima-fissa', ultima);
      }
      sinistra += intestazioni[i].getBoundingClientRect().width;
    });
  }

  function disegnaCorpo() {
    chiudiEditorSenzaSalvare();
    visibili = righe.filter(passa);
    const c = stato.ordina && tutte.find((x) => x.id === stato.ordina.col);
    if (c) {
      const dir = stato.ordina.dir === 'desc' ? -1 : 1;
      visibili = [...visibili].sort((a, b) => confronta(a, b, c, dir));
    }

    tbody.innerHTML = visibili.length
      ? visibili.map((r) => `
          <tr data-chiave="${esc(chiaveRiga(r))}" class="${classiRiga(r)}">
            ${colonne.map((col, i) => htmlCella(col, r, i)).join('')}
          </tr>`).join('')
      : `<tr><td colspan="${colonne.length}" class="vuoto">${righe.length ? 'Nessun risultato con i filtri impostati.' : esc(testoVuoto)}</td></tr>`;

    conteggio.textContent = visibili.length === righe.length
      ? `${righe.length} ${righe.length === 1 ? 'riga' : 'righe'}`
      : `${visibili.length} di ${righe.length} righe`;
    azzera.hidden = !Object.values(stato.filtri).some(Boolean);
    posizionaFisse();

    thead.querySelectorAll('.intestazioni th[data-col]').forEach((th) => {
      const attiva = stato.ordina?.col === th.dataset.col;
      th.classList.toggle('ordinata', attiva);
      th.querySelector('.freccia').textContent = attiva ? (stato.ordina.dir === 'desc' ? ' ▼' : ' ▲') : '';
    });
  }

  const trDi = (r) => tbody.querySelector(`tr[data-chiave="${CSS.escape(String(chiaveRiga(r)))}"]`);

  /** Aggiorna le celle di una riga dopo una modifica (senza riordinare né rifiltrare);
   *  la cella eventualmente in modifica non viene toccata. */
  function aggiornaRiga(r) {
    const tr = trDi(r);
    if (!tr) return;
    tr.className = classiRiga(r);
    colonne.forEach((col, i) => {
      const td = tr.cells[i];
      if (!td || td === editor?.td) return;
      const d = datiCella(col, r);
      td.className = d.classe;
      if (d.title) td.title = d.title; else td.removeAttribute('title');
      td.innerHTML = d.html;
    });
  }

  disegnaIntestazioni();

  // Ordinamento: clic ciclico crescente -> decrescente -> nessuno
  thead.addEventListener('click', (e) => {
    const interruttore = e.target.closest('[data-blocco]');
    if (interruttore) {
      const k = interruttore.dataset.blocco;
      if (chiusi.has(k)) chiusi.delete(k); else chiusi.add(k);
      salvaPreferenza(id, 'blocchi', chiusi.size ? [...chiusi] : null);
      colonne = calcolaVisibili();
      disegnaIntestazioni();
      disegnaCorpo();
      return;
    }
    const th = e.target.closest('.intestazioni th.ordinabile');
    if (!th || e.target.closest('.maniglia')) return;
    const col = th.dataset.col;
    if (stato.ordina?.col !== col) stato.ordina = { col, dir: 'asc' };
    else if (stato.ordina.dir === 'asc') stato.ordina = { col, dir: 'desc' };
    else stato.ordina = null;
    disegnaCorpo();
  });

  thead.addEventListener('input', (e) => {
    const campo = e.target.closest('[data-filtro]');
    if (!campo) return;
    stato.filtri[campo.dataset.filtro] = campo.value;
    disegnaCorpo();
  });

  azzera.addEventListener('click', () => {
    stato.filtri = {};
    thead.querySelectorAll('[data-filtro]').forEach((el) => { el.value = ''; });
    disegnaCorpo();
  });

  // ---------- Modifica nella cella ----------
  let editor = null; // { td, r, col, el }

  function chiudiEditorSenzaSalvare() {
    editor = null;
  }

  function apriEditor(td) {
    const tr = td.parentElement;
    const r = perChiave.get(tr.dataset.chiave);
    const col = colonne[td.cellIndex];
    if (!r || !col?.modifica || col.modifica.casella) return;
    td.classList.add('in-modifica');
    td.removeAttribute('title');
    td.innerHTML = col.modifica.editor(r);
    const el = td.querySelector('input, select, textarea');
    if (!el) return;
    editor = { td, r, col, el };
    el.focus();
    if (el.select && el.type !== 'date') el.select();
    if (el.tagName === 'SELECT') {
      try { el.showPicker?.(); } catch { /* il browser non lo consente: si apre con un clic */ }
    }
  }

  /** Chiude l'editor; con salva=true registra il valore. spostamento: +1/-1 = apre la cella modificabile successiva/precedente. */
  async function chiudiEditor(salva, spostamento = 0) {
    if (!editor) return;
    const { td, r, col, el } = editor;
    editor = null;
    td.classList.remove('in-modifica');
    let prossima = null;
    if (spostamento) {
      const celle = [...td.parentElement.cells].filter((c) => c.classList.contains('modificabile'));
      prossima = celle[celle.indexOf(td) + spostamento] ?? null;
    }
    if (salva) {
      const nuovo = col.modifica.leggi(el);
      td.classList.add('in-salvataggio');
      td.innerHTML = cella(col, r);
      if (prossima) apriEditor(prossima);
      await col.modifica.salva(r, nuovo);
      td.classList.remove('in-salvataggio');
    } else if (prossima) apriEditor(prossima);
    aggiornaRiga(r);
    const d = datiCella(col, r);
    td.className = d.classe;
    if (d.title) td.title = d.title;
    td.innerHTML = d.html;
  }

  tbody.addEventListener('keydown', (e) => {
    if (!editor || !editor.td.contains(e.target)) return;
    if (e.key === 'Enter') { e.preventDefault(); chiudiEditor(true); }
    else if (e.key === 'Escape') { e.preventDefault(); chiudiEditor(false); }
    else if (e.key === 'Tab') { e.preventDefault(); chiudiEditor(true, e.shiftKey ? -1 : 1); }
  });

  // Uscendo dal campo (clic altrove) il valore si salva
  tbody.addEventListener('focusout', (e) => {
    if (editor && e.target === editor.el) chiudiEditor(true);
  });

  // I menu a tendina si salvano appena si sceglie
  tbody.addEventListener('change', async (e) => {
    if (editor && e.target === editor.el && editor.el.tagName === 'SELECT') {
      chiudiEditor(true);
      return;
    }
    // Caselle sempre visibili nella cella
    const casella = e.target.closest('input[data-casella]');
    if (!casella) return;
    const td = casella.closest('td');
    const r = perChiave.get(td.parentElement.dataset.chiave);
    const col = colonne[td.cellIndex];
    if (!r || !col?.modifica?.salva) return;
    casella.disabled = true;
    const ok = await col.modifica.salva(r, casella.checked);
    if (!ok) casella.checked = !casella.checked;
    casella.disabled = false;
    aggiornaRiga(r);
  });

  // ---------- Spostamento colonne: drag&drop sulle intestazioni ----------
  let trascinata = null;
  const pulisciSegni = () => thead.querySelectorAll('.cade-prima, .cade-dopo')
    .forEach((th) => th.classList.remove('cade-prima', 'cade-dopo'));
  const oltreMeta = (th, e) => {
    const r = th.getBoundingClientRect();
    return e.clientX > r.left + r.width / 2;
  };

  thead.addEventListener('dragstart', (e) => {
    const th = e.target.closest?.('.intestazioni th[data-col]');
    if (ridimensiona) { e.preventDefault(); return; } // si sta cambiando la larghezza
    if (!th) return;
    trascinata = th.dataset.col;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', trascinata);
    th.classList.add('trascinata');
  });

  thead.addEventListener('dragover', (e) => {
    const th = e.target.closest('.intestazioni th[data-col]:not(.fissa):not(.segnaposto)');
    if (!trascinata || !th) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    pulisciSegni();
    if (th.dataset.col !== trascinata) th.classList.add(oltreMeta(th, e) ? 'cade-dopo' : 'cade-prima');
  });

  thead.addEventListener('dragleave', (e) => {
    if (!thead.contains(e.relatedTarget)) pulisciSegni();
  });

  thead.addEventListener('drop', (e) => {
    const th = e.target.closest('.intestazioni th[data-col]:not(.fissa):not(.segnaposto)');
    if (!trascinata || !th) return;
    e.preventDefault();
    const bersaglio = th.dataset.col;
    if (bersaglio === trascinata) return;
    const mossa = tutte.find((c) => c.id === trascinata);
    const resto = tutte.filter((c) => c.id !== trascinata);
    resto.splice(resto.findIndex((c) => c.id === bersaglio) + (oltreMeta(th, e) ? 1 : 0), 0, mossa);
    tutte = resto;
    colonne = calcolaVisibili();
    salvaOrdineColonne(id, tutte.map((c) => c.id));
    disegnaIntestazioni();
    disegnaCorpo();
  });

  thead.addEventListener('dragend', () => {
    trascinata = null;
    pulisciSegni();
    thead.querySelectorAll('.trascinata').forEach((th) => th.classList.remove('trascinata'));
  });

  // ---------- Larghezza colonne: maniglia sul bordo destro dell'intestazione ----------
  let ridimensiona = null; // { col, indice, x0, w0 }

  function applicaLarghezza(indice, px) {
    const stile = (el) => {
      el.style.width = `${px}px`;
      el.style.minWidth = `${px}px`;
      el.style.maxWidth = `${px}px`;
    };
    thead.querySelectorAll('tr:not(.riga-gruppi)').forEach((tr) => tr.cells[indice] && stile(tr.cells[indice]));
    for (const tr of tbody.rows) {
      if (tr.cells.length !== colonne.length) continue; // riga "nessun risultato"
      stile(tr.cells[indice]);
      tr.cells[indice].classList.add('tagliata');
    }
  }

  thead.addEventListener('pointerdown', (e) => {
    const maniglia = e.target.closest('.maniglia');
    if (!maniglia || e.button !== 0) return;
    e.preventDefault();
    const th = maniglia.closest('th');
    ridimensiona = {
      col: th.dataset.col,
      indice: colonne.findIndex((c) => c.id === th.dataset.col),
      x0: e.clientX,
      w0: th.getBoundingClientRect().width,
    };
    maniglia.setPointerCapture(e.pointerId);
    thead.classList.add('ridimensiona');
  });

  thead.addEventListener('pointermove', (e) => {
    if (!ridimensiona) return;
    const px = Math.max(LARGHEZZA_MINIMA, Math.round(ridimensiona.w0 + e.clientX - ridimensiona.x0));
    larghezze[ridimensiona.col] = px;
    applicaLarghezza(ridimensiona.indice, px);
    posizionaFisse();
  });

  const fineRidimensiona = () => {
    if (!ridimensiona) return;
    ridimensiona = null;
    thead.classList.remove('ridimensiona');
    salvaPreferenza(id, 'larghezze', Object.keys(larghezze).length ? larghezze : null);
    ripristina.hidden = false;
    disegnaCorpo(); // aggiorna i suggerimenti col testo completo delle celle tagliate
  };
  thead.addEventListener('pointerup', fineRidimensiona);
  thead.addEventListener('pointercancel', fineRidimensiona);

  // Doppio clic sulla maniglia: la colonna torna ad adattarsi al contenuto
  thead.addEventListener('dblclick', (e) => {
    const maniglia = e.target.closest('.maniglia');
    if (!maniglia) return;
    delete larghezze[maniglia.closest('th').dataset.col];
    salvaPreferenza(id, 'larghezze', Object.keys(larghezze).length ? larghezze : null);
    disegnaIntestazioni();
    disegnaCorpo();
  });

  ripristina.addEventListener('click', () => {
    salvaOrdineColonne(id, null);
    salvaPreferenza(id, 'larghezze', null);
    larghezze = {};
    tutte = ordinaColonne(colonneDefinite, null);
    colonne = calcolaVisibili();
    disegnaIntestazioni();
    disegnaCorpo();
  });

  tbody.addEventListener('click', (e) => {
    // I controlli dentro le celle (caselle, link, pulsanti, editor) gestiscono da soli il clic
    if (e.target.closest('input, select, textarea, button, a, label')) return;
    const td = e.target.closest('td.modificabile');
    if (td && !td.classList.contains('in-modifica')) {
      apriEditor(td);
      return;
    }
    if (!onClickRiga) return;
    const tr = e.target.closest('tr[data-chiave]');
    if (tr) onClickRiga(perChiave.get(tr.dataset.chiave));
  });

  return {
    /** Sostituisce i dati e ridisegna mantenendo filtri e ordinamento. */
    aggiorna(nuoveRighe) {
      righe = nuoveRighe;
      perChiave = new Map(righe.map((r) => [String(chiaveRiga(r)), r]));
      disegnaCorpo();
    },
    /** Ridisegna una sola riga dopo una modifica dei suoi dati. */
    aggiornaRiga,
    /** Le righe che passano i filtri, nell'ordine mostrato. */
    visibili: () => [...visibili],
  };
}
