// Anagrafica clienti: #/clienti/<anno>
// Dati anagrafici + una colonna per ogni adempimento con la rilevanza
// nell'anno selezionato (la rilevanza può cambiare di anno in anno).

import { supabase } from '../supabase.js';
import { caricaAdempimenti, caricaAnnualita, caricaProfili, caricaTutte, eliminaAnnualita, impostaRilevanza, nomeUtente } from '../dati.js';
import { apriImportazione } from '../importa-clienti.js';
import { creaGriglia } from '../griglia.js';
import { TIPOLOGIE, OPZIONI_TIPOLOGIA } from '../costanti.js';
import { esc, formatDataOra, notifica, errore, vai } from '../utils.js';

export async function renderClienti(vista, { percorso }) {
  const [adempimenti, annualita] = await Promise.all([caricaAdempimenti(), caricaAnnualita()]);

  // Anni disponibili: quelli aperti in almeno un adempimento
  const anni = [...new Set(annualita.map((a) => a.anno))].sort((a, b) => a - b);
  const annoCorrente = new Date().getFullYear();
  const anno = anni.find((a) => String(a) === percorso[1])
    ?? (anni.includes(annoCorrente) ? annoCorrente : anni.at(-1) ?? null);

  // adempimento_id -> id dell'annualità dell'anno scelto (se aperta)
  const annualitaDi = new Map(annualita.filter((a) => a.anno === anno).map((a) => [a.adempimento_id, a.id]));

  vista.innerHTML = `
    <header class="intestazione-pagina">
      <h2>Anagrafica clienti</h2>
      <div class="pulsanti">
        <button type="button" class="secondario" id="importa">Importa da Excel</button>
        <button type="button" id="nuovo">+ Nuovo cliente</button>
      </div>
    </header>
    <nav class="linguette" aria-label="Anno">
      ${anni.map((a) => `<a href="#/clienti/${a}" class="${a === anno ? 'attiva' : ''}">${a}</a>`).join('')}
      <button type="button" class="link" id="nuovo-anno" title="Apre l'anno per tutti gli adempimenti">+ Anno</button>
      ${anno ? `<button type="button" class="link pericolo" id="elimina-anno" title="Elimina l'anno ${anno} di tutti gli adempimenti, con i loro dati">Elimina ${anno}</button>` : ''}
    </nav>
    <p class="nota">${anno
      ? `Le spunte degli adempimenti valgono per il <strong>${anno}</strong>. Quando si apre un anno nuovo vengono copiate dall'anno precedente.`
      : 'Nessun anno aperto: aggiungine uno con "+ Anno".'}</p>
    <div id="griglia"><p class="vuoto">Caricamento…</p></div>

    <dialog id="dlg">
      <form id="f-cliente" class="modulo">
        <h3 id="dlg-titolo"></h3>
        <div class="riga">
          <label>Codice cliente
            <input name="codice" required maxlength="50">
          </label>
          <label>Tipologia
            <select name="tipologia" required>
              <option value="" disabled>Scegli…</option>
              ${OPZIONI_TIPOLOGIA.map((o) => `<option value="${o.valore}">${esc(o.etichetta)}</option>`).join('')}
            </select>
          </label>
        </div>
        <label>Denominazione
          <input name="denominazione" required maxlength="200" placeholder="Ragione sociale oppure cognome e nome">
        </label>
        <div class="riga">
          <label>Gruppo di riferimento
            <input name="gruppo" list="gruppi" maxlength="100">
            <datalist id="gruppi"></datalist>
          </label>
          <label class="check allineato">
            <input type="checkbox" name="attivo"> Cliente attivo
          </label>
        </div>
        <fieldset>
          <legend>Adempimenti rilevanti${anno ? ` nel ${anno}` : ''}</legend>
          <div id="dlg-adempimenti" class="elenco-check"></div>
        </fieldset>
        <p class="nota" id="dlg-info"></p>
        <div class="azioni">
          <button type="button" class="pericolo" id="elimina" hidden>Elimina cliente</button>
          <span class="spazio"></span>
          <button type="button" class="secondario" id="annulla">Annulla</button>
          <button type="submit">Salva</button>
        </div>
      </form>
    </dialog>`;

  const dlg = vista.querySelector('#dlg');
  const form = vista.querySelector('#f-cliente');

  let profili = new Map();
  let clienti = [];
  let rilevanti = new Map(); // annualita_id -> Set(cliente_id)
  let inModifica = null;

  const eRilevante = (clienteId, adempimentoId) =>
    rilevanti.get(annualitaDi.get(adempimentoId))?.has(clienteId) ?? false;

  function segnaRilevanza(annualitaId, clienteId, valore) {
    if (!rilevanti.has(annualitaId)) rilevanti.set(annualitaId, new Set());
    if (valore) rilevanti.get(annualitaId).add(clienteId);
    else rilevanti.get(annualitaId).delete(clienteId);
  }

  async function carica() {
    const idAnnualita = [...annualitaDi.values()];
    const [prof, resClienti, resRil] = await Promise.all([
      caricaProfili(),
      caricaTutte(() => supabase.from('clienti').select('*').order('id')),
      idAnnualita.length
        ? caricaTutte(() => supabase.from('clienti_annualita')
          .select('annualita_id, cliente_id')
          .in('annualita_id', idAnnualita)
          .eq('rilevante', true)
          .order('id'))
        : { data: [], error: null },
    ]);
    if (errore(resClienti.error, 'Caricamento clienti') || errore(resRil.error, 'Caricamento rilevanza')) return false;
    profili = prof;
    clienti = resClienti.data;
    rilevanti = new Map();
    resRil.data.forEach((r) => segnaRilevanza(r.annualita_id, r.cliente_id, true));
    return true;
  }

  // ---------- Nuovo anno: si apre per tutti gli adempimenti ----------
  vista.querySelector('#nuovo-anno').addEventListener('click', async () => {
    if (!adempimenti.length) {
      notifica('Non ci sono adempimenti.', 'errore');
      return;
    }
    const proposto = anni.length ? anni.at(-1) + 1 : annoCorrente;
    const risposta = prompt('Anno da aprire per tutti gli adempimenti:', String(proposto));
    if (risposta === null) return;
    const nuovo = Number(risposta.trim());
    if (!Number.isInteger(nuovo) || nuovo < 2000 || nuovo > 2100) {
      notifica('Anno non valido.', 'errore');
      return;
    }
    const giaAperti = new Set(annualita.filter((a) => a.anno === nuovo).map((a) => a.adempimento_id));
    const daAprire = adempimenti.filter((a) => !giaAperti.has(a.id)).map((a) => ({ adempimento_id: a.id, anno: nuovo }));
    if (daAprire.length) {
      const { error } = await supabase.from('annualita').insert(daAprire);
      if (errore(error, 'Apertura anno')) return;
      notifica(`Anno ${nuovo} aperto.`);
    } else {
      notifica(`L'anno ${nuovo} è già aperto per tutti gli adempimenti.`);
    }
    vai(`#/clienti/${nuovo}`);
  });

  vista.querySelector('#elimina-anno')?.addEventListener('click', async () => {
    const ids = [...annualitaDi.values()];
    const nomi = adempimenti.filter((a) => annualitaDi.has(a.id)).map((a) => a.nome).join(', ');
    if (await eliminaAnnualita(ids, anno, `l'anno ${anno} (${nomi})`)) vai('#/clienti');
  });

  if (!(await carica())) return;

  // Una colonna fissa per ogni dato anagrafico + una colonna per ogni adempimento
  const griglia = creaGriglia(vista.querySelector('#griglia'), {
    id: 'clienti',
    ordinamentoIniziale: { col: 'codice', dir: 'asc' },
    testoVuoto: 'Nessun cliente: aggiungine uno con "+ Nuovo cliente".',
    classeRiga: (r) => (r.attivo ? '' : 'disattivo'),
    colonne: [
      { id: 'codice', titolo: 'Codice cliente', fissa: true },
      { id: 'denominazione', titolo: 'Denominazione', fissa: true },
      { id: 'gruppo', titolo: 'Gruppo di riferimento' },
      { id: 'tipologia', titolo: 'Tipologia', tipo: 'scelta', opzioni: OPZIONI_TIPOLOGIA, testo: (r) => TIPOLOGIE[r.tipologia] },
      { id: 'attivo', titolo: 'Cliente attivo', tipo: 'booleano', classe: 'centro' },
      ...adempimenti.map((a) => ({
        id: `adempimento_${a.id}`,
        titolo: a.nome,
        tipo: 'booleano',
        classe: 'centro colonna-adempimento',
        valore: (r) => eRilevante(r.id, a.id),
        html: (r) => (annualitaDi.has(a.id)
          ? `<label class="cella-check" title="${esc(a.nome)} ${anno} rilevante per questo cliente">
              <input type="checkbox" data-adempimento="${a.id}" ${eRilevante(r.id, a.id) ? 'checked' : ''}>
            </label>`
          : `<span class="tenue" title="Anno ${anno ?? ''} non aperto per ${esc(a.nome)}">—</span>`),
      })),
    ],
    onClickRiga: (r) => apriDialog(r),
  });
  griglia.aggiorna(clienti);

  // Spunta "rilevante" direttamente nella griglia
  vista.querySelector('#griglia').addEventListener('change', async (e) => {
    const cb = e.target.closest('input[data-adempimento]');
    if (!cb) return;
    const clienteId = Number(cb.closest('tr').dataset.chiave);
    const annualitaId = annualitaDi.get(Number(cb.dataset.adempimento));
    cb.disabled = true;
    if (await impostaRilevanza(annualitaId, clienteId, cb.checked)) {
      segnaRilevanza(annualitaId, clienteId, cb.checked);
    } else {
      cb.checked = !cb.checked; // ripristino
    }
    cb.disabled = false;
  });

  function apriDialog(c = null) {
    inModifica = c;
    form.reset();
    vista.querySelector('#dlg-titolo').textContent = c ? 'Modifica cliente' : 'Nuovo cliente';

    form.codice.value = c?.codice ?? '';
    form.denominazione.value = c?.denominazione ?? '';
    form.gruppo.value = c?.gruppo ?? '';
    form.tipologia.value = c?.tipologia ?? '';
    form.attivo.checked = c?.attivo ?? true;

    const gruppi = [...new Set(clienti.map((x) => x.gruppo).filter(Boolean))].sort();
    vista.querySelector('#gruppi').innerHTML = gruppi.map((g) => `<option value="${esc(g)}">`).join('');

    vista.querySelector('#dlg-adempimenti').innerHTML = adempimenti.length
      ? adempimenti.map((a) => (annualitaDi.has(a.id)
        ? `<label class="check">
             <input type="checkbox" data-adempimento="${a.id}" ${c && eRilevante(c.id, a.id) ? 'checked' : ''}> ${esc(a.nome)}
           </label>`
        : `<label class="check tenue" title="Anno non aperto per questo adempimento">
             <input type="checkbox" disabled> ${esc(a.nome)}
           </label>`)).join('')
      : '<span class="tenue">Nessun adempimento definito.</span>';

    vista.querySelector('#dlg-info').textContent = c
      ? `Creato da ${nomeUtente(profili, c.creato_da) || '—'} il ${formatDataOra(c.creato_il)} · ` +
        `ultima modifica di ${nomeUtente(profili, c.modificato_da) || '—'} il ${formatDataOra(c.modificato_il)}`
      : '';
    vista.querySelector('#elimina').hidden = !c;

    dlg.showModal();
    form.codice.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const valori = {
      codice: form.codice.value.trim(),
      denominazione: form.denominazione.value.trim(),
      gruppo: form.gruppo.value.trim() || null,
      tipologia: form.tipologia.value,
      attivo: form.attivo.checked,
    };

    let clienteId = inModifica?.id;
    const { data, error } = inModifica
      ? await supabase.from('clienti').update(valori).eq('id', clienteId).select('id').single()
      : await supabase.from('clienti').insert(valori).select('id').single();
    if (error) {
      if (error.code === '23505') notifica('Esiste già un cliente con questo codice.', 'errore');
      else errore(error, 'Salvataggio cliente');
      return;
    }
    clienteId = data.id;

    // Salvo solo le rilevanze cambiate (per l'anno selezionato)
    for (const cb of vista.querySelectorAll('#dlg-adempimenti input[data-adempimento]')) {
      const adempimentoId = Number(cb.dataset.adempimento);
      if (cb.checked !== eRilevante(clienteId, adempimentoId)) {
        await impostaRilevanza(annualitaDi.get(adempimentoId), clienteId, cb.checked);
      }
    }

    dlg.close();
    notifica(inModifica ? 'Cliente aggiornato.' : 'Cliente creato.');
    if (await carica()) griglia.aggiorna(clienti);
  });

  // Eliminazione: si deve digitare il codice; a cascata spariscono rilevanza e dati delle schede
  vista.querySelector('#elimina').addEventListener('click', async () => {
    const c = inModifica;
    if (!c) return;
    const { count, error } = await supabase
      .from('righe_scheda')
      .select('id', { count: 'exact', head: true })
      .eq('cliente_id', c.id);
    if (errore(error, 'Controllo dati')) return;

    const avviso = count
      ? `ATTENZIONE: verranno eliminati anche i suoi dati in ${count} ${count === 1 ? 'scheda' : 'schede'} adempimento (tutti gli anni).`
      : 'Il cliente non ha dati nelle schede adempimento.';
    const risposta = prompt(
      `Eliminare il cliente ${c.codice} – ${c.denominazione}?\n${avviso}\n` +
      'Verrà eliminata anche la rilevanza degli adempimenti in tutti gli anni. L\'operazione non si può annullare.\n' +
      '(Se il cliente è solo cessato, è meglio togliere la spunta "Cliente attivo".)\n\n' +
      `Per confermare scrivi il codice cliente (${c.codice}):`,
    );
    if (risposta === null) return;
    if (risposta.trim() !== c.codice) {
      notifica('Codice non corrispondente: il cliente non è stato eliminato.', 'errore');
      return;
    }

    const { data, error: err } = await supabase.from('clienti').delete().eq('id', c.id).select('id');
    if (errore(err, 'Eliminazione cliente')) return;
    if (!data.length) {
      notifica('Il cliente non è stato eliminato (permesso mancante?).', 'errore');
      return;
    }
    dlg.close();
    notifica(`Cliente ${c.codice} eliminato.`);
    if (await carica()) griglia.aggiorna(clienti);
  });

  vista.querySelector('#annulla').addEventListener('click', () => dlg.close());
  vista.querySelector('#nuovo').addEventListener('click', () => apriDialog());
  vista.querySelector('#importa').addEventListener('click', () => apriImportazione(vista, clienti, async () => {
    if (await carica()) griglia.aggiorna(clienti);
  }));
}
