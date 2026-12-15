// Griglia riutilizzabile: ogni colonna è ordinabile (clic sull'intestazione)
// e filtrabile (riga di filtri sotto le intestazioni).
//
// Definizione di una colonna:
//   id        identificativo univoco (anche chiave del filtro salvato)
//   titolo    testo dell'intestazione
//   tipo      'testo' (default) | 'scelta' | 'booleano'
//   valore    r => valore grezzo           (default: r[id])
//   testo     r => testo da mostrare/filtrare (default: valore come stringa)
//   html      r => HTML della cella        (default: testo con escape)
//   ordina    r => chiave di ordinamento   (default: testo per 'scelta', altrimenti valore)
//   opzioni   [{ valore, etichetta }]      per il filtro delle colonne 'scelta'
//   classe    classe CSS di intestazione e celle
//   filtrabile / ordinabile   false per disattivare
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
/** Da chiamare dopo il login: l'ordine delle colonne è salvato per utente. */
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
  } = opzioni;

  if (!statiSalvati.has(id)) statiSalvati.set(id, { ordina: ordinamentoIniziale, filtri: {} });
  const stato = statiSalvati.get(id);

  let colonne = ordinaColonne(colonneDefinite, leggiOrdineColonne(id));
  // Larghezze impostate a mano (px); le colonne senza larghezza si adattano al contenuto
  let larghezze = leggiPreferenza(id, 'larghezze') ?? {};
  const stileLarghezza = (c) => (larghezze[c.id]
    ? ` style="width:${larghezze[c.id]}px;min-width:${larghezze[c.id]}px;max-width:${larghezze[c.id]}px"` : '');
  let righe = [];
  let perChiave = new Map();

  const valore = (c, r) => (c.valore ? c.valore(r) : r[c.id]);
  const testo = (c, r) => {
    if (c.testo) return c.testo(r) ?? '';
    const v = valore(c, r);
    if (c.tipo === 'booleano') return v ? 'Sì' : 'No';
    return vuoto(v) ? '' : String(v);
  };
  const classi = (c) => `${c.classe ?? ''} ${c.fissa ? 'fissa' : ''}`;
  const cella = (c, r) => (c.html ? c.html(r) : esc(testo(c, r)));
  const chiaveOrdine = (c, r) => {
    if (c.ordina) return c.ordina(r);
    return c.tipo === 'scelta' ? testo(c, r) : valore(c, r);
  };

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

  function disegnaIntestazioni() {
    thead.innerHTML = `
      <tr class="intestazioni">
        ${colonne.map((c) => `<th data-col="${esc(c.id)}" draggable="${c.fissa ? 'false' : 'true'}"${stileLarghezza(c)}
             class="${c.ordinabile === false ? '' : 'ordinabile'} ${classi(c)}"
             title="${c.ordinabile === false ? '' : 'Clic per ordinare'}${c.fissa ? '' : ' · Trascina per spostare la colonna'}">${esc(c.titolo)}<span class="freccia"></span><span class="maniglia" title="Trascina per cambiare la larghezza · doppio clic per adattarla al contenuto"></span></th>`).join('')}
      </tr>
      <tr class="riga-filtri">
        ${colonne.map((c) => `<th data-col="${esc(c.id)}" class="${classi(c)}"${stileLarghezza(c)}>${controlloFiltro(c)}</th>`).join('')}
      </tr>`;
    ripristina.hidden = !leggiOrdineColonne(id) && !Object.keys(larghezze).length;
  }

  function passa(r) {
    for (const c of colonne) {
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
    let sinistra = 0;
    colonne.forEach((c, i) => {
      if (!c.fissa) return;
      const ultima = !colonne[i + 1]?.fissa;
      const celle = [...thead.querySelectorAll('tr'), ...tbody.rows]
        .map((tr) => (tr.cells.length === colonne.length ? tr.cells[i] : null)).filter(Boolean);
      for (const cel of celle) {
        cel.style.left = `${sinistra}px`;
        cel.classList.toggle('ultima-fissa', ultima);
      }
      sinistra += intestazioni[i].getBoundingClientRect().width;
    });
  }

  function disegnaCorpo() {
    let visibili = righe.filter(passa);
    const c = stato.ordina && colonne.find((x) => x.id === stato.ordina.col);
    if (c) {
      const dir = stato.ordina.dir === 'desc' ? -1 : 1;
      visibili = [...visibili].sort((a, b) => confronta(a, b, c, dir));
    }

    tbody.innerHTML = visibili.length
      ? visibili.map((r) => `
          <tr data-chiave="${esc(chiaveRiga(r))}" class="${onClickRiga ? 'cliccabile' : ''} ${classeRiga ? classeRiga(r) : ''}">
            ${colonne.map((col) => (larghezze[col.id]
              ? `<td class="tagliata ${classi(col)}"${stileLarghezza(col)} title="${esc(testo(col, r))}">${cella(col, r)}</td>`
              : `<td class="${classi(col)}">${cella(col, r)}</td>`)).join('')}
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

  disegnaIntestazioni();

  // Ordinamento: clic ciclico crescente -> decrescente -> nessuno
  thead.addEventListener('click', (e) => {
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
    const th = e.target.closest('.intestazioni th[data-col]:not(.fissa)');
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
    const th = e.target.closest('.intestazioni th[data-col]:not(.fissa)');
    if (!trascinata || !th) return;
    e.preventDefault();
    const bersaglio = th.dataset.col;
    if (bersaglio === trascinata) return;
    const mossa = colonne.find((c) => c.id === trascinata);
    const resto = colonne.filter((c) => c.id !== trascinata);
    resto.splice(resto.findIndex((c) => c.id === bersaglio) + (oltreMeta(th, e) ? 1 : 0), 0, mossa);
    colonne = resto;
    salvaOrdineColonne(id, colonne.map((c) => c.id));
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
    thead.querySelectorAll('tr').forEach((tr) => tr.cells[indice] && stile(tr.cells[indice]));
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
    colonne = ordinaColonne(colonneDefinite, null);
    disegnaIntestazioni();
    disegnaCorpo();
  });

  tbody.addEventListener('click', (e) => {
    if (!onClickRiga) return;
    // I controlli dentro le celle (checkbox, link, pulsanti) gestiscono da soli il clic
    if (e.target.closest('input, select, button, a, label')) return;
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
  };
}
