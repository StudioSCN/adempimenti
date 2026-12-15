import { supabase } from '../supabase.js';
import { caricaAdempimenti, caricaProfili, caricaTutte, impostaRilevanza, nomeUtente } from '../dati.js';
import { creaGriglia } from '../griglia.js';
import { TIPOLOGIE, OPZIONI_TIPOLOGIA } from '../costanti.js';
import { esc, formatDataOra, notifica, errore } from '../utils.js';

export async function renderClienti(vista) {
  vista.innerHTML = `
    <header class="intestazione-pagina">
      <h2>Anagrafica clienti</h2>
      <button type="button" id="nuovo">+ Nuovo cliente</button>
    </header>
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
          <legend>Adempimenti rilevanti</legend>
          <div id="dlg-adempimenti" class="elenco-check"></div>
        </fieldset>
        <p class="nota" id="dlg-info"></p>
        <div class="azioni">
          <span class="spazio"></span>
          <button type="button" class="secondario" id="annulla">Annulla</button>
          <button type="submit">Salva</button>
        </div>
      </form>
    </dialog>`;

  const dlg = vista.querySelector('#dlg');
  const form = vista.querySelector('#f-cliente');

  let adempimenti = [];
  let profili = new Map();
  let clienti = [];
  let rilevanti = new Map(); // cliente_id -> Set(adempimento_id)
  let inModifica = null;

  const eRilevante = (clienteId, adempimentoId) => rilevanti.get(clienteId)?.has(adempimentoId) ?? false;

  function segnaRilevanza(clienteId, adempimentoId, valore) {
    if (!rilevanti.has(clienteId)) rilevanti.set(clienteId, new Set());
    if (valore) rilevanti.get(clienteId).add(adempimentoId);
    else rilevanti.get(clienteId).delete(adempimentoId);
  }

  async function carica() {
    const [adp, prof, resClienti, resRil] = await Promise.all([
      caricaAdempimenti(),
      caricaProfili(),
      caricaTutte(() => supabase.from('clienti').select('*').order('id')),
      caricaTutte(() => supabase.from('clienti_adempimenti')
        .select('cliente_id, adempimento_id')
        .eq('rilevante', true)
        .order('id')),
    ]);
    if (errore(resClienti.error, 'Caricamento clienti') || errore(resRil.error, 'Caricamento rilevanza')) return false;
    adempimenti = adp;
    profili = prof;
    clienti = resClienti.data;
    rilevanti = new Map();
    resRil.data.forEach((r) => segnaRilevanza(r.cliente_id, r.adempimento_id, true));
    return true;
  }

  if (!(await carica())) return;

  // Una colonna fissa per ogni dato anagrafico + una colonna per ogni adempimento
  const griglia = creaGriglia(vista.querySelector('#griglia'), {
    id: 'clienti',
    ordinamentoIniziale: { col: 'codice', dir: 'asc' },
    testoVuoto: 'Nessun cliente: aggiungine uno con "+ Nuovo cliente".',
    classeRiga: (r) => (r.attivo ? '' : 'disattivo'),
    colonne: [
      { id: 'codice', titolo: 'Codice cliente' },
      { id: 'denominazione', titolo: 'Denominazione' },
      { id: 'gruppo', titolo: 'Gruppo di riferimento' },
      { id: 'tipologia', titolo: 'Tipologia', tipo: 'scelta', opzioni: OPZIONI_TIPOLOGIA, testo: (r) => TIPOLOGIE[r.tipologia] },
      { id: 'attivo', titolo: 'Cliente attivo', tipo: 'booleano', classe: 'centro' },
      ...adempimenti.map((a) => ({
        id: `adempimento_${a.id}`,
        titolo: a.nome,
        tipo: 'booleano',
        classe: 'centro colonna-adempimento',
        valore: (r) => eRilevante(r.id, a.id),
        html: (r) => `<label class="cella-check" title="${esc(a.nome)} rilevante per questo cliente">
          <input type="checkbox" data-adempimento="${a.id}" ${eRilevante(r.id, a.id) ? 'checked' : ''}>
        </label>`,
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
    const adempimentoId = Number(cb.dataset.adempimento);
    cb.disabled = true;
    if (await impostaRilevanza(clienteId, adempimentoId, cb.checked)) {
      segnaRilevanza(clienteId, adempimentoId, cb.checked);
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
      ? adempimenti.map((a) => `
          <label class="check">
            <input type="checkbox" data-adempimento="${a.id}" ${c && eRilevante(c.id, a.id) ? 'checked' : ''}> ${esc(a.nome)}
          </label>`).join('')
      : '<span class="tenue">Nessun adempimento definito.</span>';

    vista.querySelector('#dlg-info').textContent = c
      ? `Creato da ${nomeUtente(profili, c.creato_da) || '—'} il ${formatDataOra(c.creato_il)} · ` +
        `ultima modifica di ${nomeUtente(profili, c.modificato_da) || '—'} il ${formatDataOra(c.modificato_il)}`
      : '';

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

    // Salvo solo le rilevanze cambiate
    for (const cb of vista.querySelectorAll('#dlg-adempimenti input[data-adempimento]')) {
      const adempimentoId = Number(cb.dataset.adempimento);
      if (cb.checked !== eRilevante(clienteId, adempimentoId)) {
        await impostaRilevanza(clienteId, adempimentoId, cb.checked);
      }
    }

    dlg.close();
    notifica(inModifica ? 'Cliente aggiornato.' : 'Cliente creato.');
    if (await carica()) griglia.aggiorna(clienti);
  });

  vista.querySelector('#annulla').addEventListener('click', () => dlg.close());
  vista.querySelector('#nuovo').addEventListener('click', () => apriDialog());
}
