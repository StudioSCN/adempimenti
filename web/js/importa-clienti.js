// Importazione dell'anagrafica clienti da file Excel (.xlsx/.xls) o CSV.
// Colonne lette: Codice cliente, Denominazione, Gruppo di riferimento,
// Tipologia, Cliente attivo. La rilevanza degli adempimenti si spunta poi a mano.
// I clienti già presenti (stesso codice) si possono aggiornare o lasciare com'erano.

import { supabase } from './supabase.js';
import { TIPOLOGIE } from './costanti.js';
import { esc, notifica, errore } from './utils.js';

// Libreria per leggere i file Excel: caricata solo quando serve
const URL_XLSX = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
let xlsx = null;
async function libreria() {
  xlsx ??= await import(URL_XLSX);
  return xlsx;
}

const INTESTAZIONI = ['Codice cliente', 'Denominazione', 'Gruppo di riferimento', 'Tipologia', 'Cliente attivo'];
const BLOCCO = 500; // righe per singola richiesta

/** "Società di Persone" -> "societadipersone" */
const normalizza = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

// Nomi di colonna accettati (normalizzati)
const SINONIMI = {
  codice: ['codicecliente', 'codice', 'codcliente', 'cod'],
  denominazione: ['denominazione', 'ragionesociale', 'nominativo', 'cliente'],
  gruppo: ['gruppodiriferimento', 'gruppo', 'gruppodiappartenenza'],
  tipologia: ['tipologia', 'tipo', 'tipologiacliente'],
  attivo: ['clienteattivo', 'attivo'],
};

// Valori accettati per la tipologia: etichetta, chiave e qualche sigla
const VALORI_TIPOLOGIA = new Map();
for (const [chiave, etichetta] of Object.entries(TIPOLOGIE)) {
  VALORI_TIPOLOGIA.set(normalizza(etichetta), chiave);
  VALORI_TIPOLOGIA.set(normalizza(chiave), chiave);
}
for (const [sigla, chiave] of Object.entries({
  pf: 'persona_fisica', di: 'ditta_individuale', lp: 'libero_professionista',
  sp: 'societa_di_persone', sdp: 'societa_di_persone', sc: 'societa_di_capitali', sdc: 'societa_di_capitali',
})) VALORI_TIPOLOGIA.set(sigla, chiave);

const SI = new Set(['si', 's', 'x', '1', 'true', 'vero', 'yes', 'y']);
const NO = new Set(['no', 'n', '0', 'false', 'falso']);

/** Legge le righe del primo foglio e le trasforma in clienti, con gli errori per riga. */
export function analizza(righeFoglio, esistenti) {
  const indiceIntestazione = righeFoglio.findIndex((r) => r.some((c) => String(c).trim() !== ''));
  if (indiceIntestazione < 0) return { erroreGenerale: 'Il file è vuoto.' };

  const intestazione = righeFoglio[indiceIntestazione].map(normalizza);
  const colonna = {};
  for (const [campo, nomi] of Object.entries(SINONIMI)) {
    const i = intestazione.findIndex((h) => nomi.includes(h));
    if (i >= 0) colonna[campo] = i;
  }
  const mancanti = ['codice', 'denominazione', 'tipologia'].filter((c) => colonna[c] === undefined);
  if (mancanti.length) {
    const nomi = { codice: 'Codice cliente', denominazione: 'Denominazione', tipologia: 'Tipologia' };
    return { erroreGenerale: `Nella prima riga mancano le colonne: ${mancanti.map((c) => nomi[c]).join(', ')}.` };
  }

  const perCodice = new Map(esistenti.map((c) => [c.codice, c]));
  const visti = new Set();
  const nuovi = [];
  const modificati = [];
  let invariati = 0;
  const errori = [];

  righeFoglio.slice(indiceIntestazione + 1).forEach((r, i) => {
    const numero = indiceIntestazione + i + 2; // numero di riga come in Excel
    const cella = (campo) => (colonna[campo] === undefined ? '' : String(r[colonna[campo]] ?? '').trim());
    if (Object.keys(colonna).every((campo) => cella(campo) === '')) return; // riga vuota

    const problemi = [];
    const codice = cella('codice');
    const denominazione = cella('denominazione');
    if (!codice) problemi.push('codice mancante');
    if (!denominazione) problemi.push('denominazione mancante');

    const tipologia = VALORI_TIPOLOGIA.get(normalizza(cella('tipologia')));
    if (!tipologia) problemi.push(cella('tipologia') ? `tipologia "${cella('tipologia')}" non riconosciuta` : 'tipologia mancante');

    let attivo = true;
    const testoAttivo = normalizza(cella('attivo'));
    if (NO.has(testoAttivo)) attivo = false;
    else if (testoAttivo && !SI.has(testoAttivo)) problemi.push(`"Cliente attivo" non valido: "${cella('attivo')}" (usa Sì/No)`);

    if (codice && visti.has(codice)) problemi.push(`codice ${codice} ripetuto nel file`);
    if (codice) visti.add(codice);

    if (problemi.length) {
      errori.push({ numero, codice, testo: problemi.join('; ') });
      return;
    }

    const cliente = { codice, denominazione, gruppo: cella('gruppo') || null, tipologia, attivo };
    const esistente = perCodice.get(codice);
    if (!esistente) nuovi.push(cliente);
    else if (['denominazione', 'gruppo', 'tipologia', 'attivo'].some((k) => (esistente[k] ?? null) !== cliente[k])) {
      modificati.push(cliente);
    } else invariati += 1;
  });

  return { nuovi, modificati, invariati, errori };
}

/**
 * Apre la finestra di importazione.
 * @param vista     contenitore della pagina (vi si aggiunge la finestra)
 * @param esistenti clienti già presenti (per riconoscere i codici)
 * @param onFine    chiamata dopo un'importazione riuscita
 */
export function apriImportazione(vista, esistenti, onFine) {
  let dlg = vista.querySelector('#dlg-importa');
  if (!dlg) {
    vista.insertAdjacentHTML('beforeend', `
      <dialog id="dlg-importa" class="largo">
        <form class="modulo" method="dialog">
          <h3>Importa clienti</h3>
          <p class="nota">File Excel (.xlsx, .xls) o CSV. Nella prima riga i titoli delle colonne:
            <strong>${INTESTAZIONI.map(esc).join(', ')}</strong>.
            Le colonne degli adempimenti non si importano: si spuntano poi in anagrafica.<br>
            Tipologia: ${Object.values(TIPOLOGIE).map(esc).join(', ')}.
            Cliente attivo: Sì/No (se vuoto: Sì).
            <button type="button" class="link" id="imp-modello">Scarica il modello</button></p>
          <input type="file" id="imp-file" accept=".xlsx,.xls,.csv">
          <div id="imp-esito"></div>
          <label class="check" id="imp-aggiorna-riga" hidden>
            <input type="checkbox" id="imp-aggiorna" checked> Aggiorna i clienti già presenti (stesso codice)
          </label>
          <div class="azioni">
            <span class="spazio"></span>
            <button type="submit" class="secondario">Chiudi</button>
            <button type="button" id="imp-conferma" hidden>Importa</button>
          </div>
        </form>
      </dialog>`);
    dlg = vista.querySelector('#dlg-importa');
  }

  const file = dlg.querySelector('#imp-file');
  const esito = dlg.querySelector('#imp-esito');
  const conferma = dlg.querySelector('#imp-conferma');
  const rigaAggiorna = dlg.querySelector('#imp-aggiorna-riga');
  const aggiorna = dlg.querySelector('#imp-aggiorna');
  let analisi = null;

  const daImportare = () => (analisi ? analisi.nuovi.length + (aggiorna.checked ? analisi.modificati.length : 0) : 0);
  const aggiornaPulsante = () => {
    const n = daImportare();
    conferma.hidden = n === 0;
    conferma.textContent = `Importa ${n} ${n === 1 ? 'cliente' : 'clienti'}`;
  };

  file.value = '';
  esito.innerHTML = '';
  conferma.hidden = true;
  rigaAggiorna.hidden = true;

  dlg.querySelector('#imp-modello').onclick = async () => {
    const X = await libreria();
    const foglio = X.utils.aoa_to_sheet([INTESTAZIONI, ['001', 'Rossi Mario', 'Rossi', 'Persona fisica', 'Sì']]);
    foglio['!cols'] = [{ wch: 14 }, { wch: 40 }, { wch: 22 }, { wch: 22 }, { wch: 14 }];
    const cartella = X.utils.book_new();
    X.utils.book_append_sheet(cartella, foglio, 'Clienti');
    X.writeFile(cartella, 'modello_clienti.xlsx');
  };

  file.onchange = async () => {
    analisi = null;
    conferma.hidden = true;
    rigaAggiorna.hidden = true;
    if (!file.files[0]) return;
    esito.innerHTML = '<p class="tenue">Lettura del file…</p>';
    try {
      const X = await libreria();
      const cartella = X.read(await file.files[0].arrayBuffer(), { cellDates: true });
      const foglio = cartella.Sheets[cartella.SheetNames[0]];
      // raw: false -> il testo come appare in Excel (es. codici "001" restano tali)
      const righe = X.utils.sheet_to_json(foglio, { header: 1, raw: false, defval: '' });
      const a = analizza(righe, esistenti);
      if (a.erroreGenerale) {
        esito.innerHTML = `<p class="messaggio errore">${esc(a.erroreGenerale)}</p>`;
        return;
      }
      analisi = a;
      esito.innerHTML = `
        <ul class="riepilogo">
          <li><strong>${a.nuovi.length}</strong> clienti nuovi</li>
          <li><strong>${a.modificati.length}</strong> già presenti con dati diversi</li>
          <li><strong>${a.invariati}</strong> già presenti e invariati (ignorati)</li>
          <li class="${a.errori.length ? 'testo-errore' : ''}"><strong>${a.errori.length}</strong> righe con errori (verranno saltate)</li>
        </ul>
        ${a.errori.length ? `<div class="elenco-errori">${a.errori.slice(0, 100).map((e) => `<div>Riga ${e.numero}${e.codice ? ` (${esc(e.codice)})` : ''}: ${esc(e.testo)}</div>`).join('')}
          ${a.errori.length > 100 ? `<div>… e altre ${a.errori.length - 100}</div>` : ''}</div>` : ''}`;
      rigaAggiorna.hidden = a.modificati.length === 0;
      aggiornaPulsante();
    } catch (err) {
      console.error(err);
      esito.innerHTML = `<p class="messaggio errore">Impossibile leggere il file: ${esc(err.message)}</p>`;
    }
  };

  aggiorna.onchange = aggiornaPulsante;

  conferma.onclick = async () => {
    if (!analisi) return;
    conferma.disabled = true;
    try {
      const { nuovi, modificati } = analisi;
      for (let i = 0; i < nuovi.length; i += BLOCCO) {
        const { error } = await supabase.from('clienti').insert(nuovi.slice(i, i + BLOCCO));
        if (errore(error, 'Importazione clienti nuovi')) return;
      }
      if (aggiorna.checked) {
        for (let i = 0; i < modificati.length; i += BLOCCO) {
          const { error } = await supabase.from('clienti').upsert(modificati.slice(i, i + BLOCCO), { onConflict: 'codice' });
          if (errore(error, 'Aggiornamento clienti')) return;
        }
      }
      const aggiornati = aggiorna.checked ? modificati.length : 0;
      notifica(`Importazione completata: ${nuovi.length} nuovi, ${aggiornati} aggiornati.`);
      dlg.close();
      onFine();
    } finally {
      conferma.disabled = false;
    }
  };

  dlg.showModal();
}
