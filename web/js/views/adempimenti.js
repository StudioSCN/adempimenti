import { supabase } from '../supabase.js';
import { caricaProfili, nomeUtente } from '../dati.js';
import { esc, formatData, dataISO, STATI, notifica, errore } from '../utils.js';

const CATEGORIE = ['Fiscale', 'Previdenziale', 'Societario', 'Lavoro', 'Altro'];
const GIORNI_IMMINENTE = 7;

// Filtri a livello di modulo: restano impostati cambiando pagina
const filtri = { stato: 'aperti', assegnati: 'tutti', testo: '' };

export async function renderAdempimenti(main, { utente }) {
  main.innerHTML = `
    <section class="barra">
      <h2>Adempimenti</h2>
      <div class="filtri">
        <select id="f-stato" aria-label="Stato">
          <option value="aperti">Da completare</option>
          <option value="da_fare">Da fare</option>
          <option value="in_corso">In corso</option>
          <option value="completato">Completati</option>
          <option value="tutti">Tutti</option>
        </select>
        <select id="f-assegnati" aria-label="Assegnazione">
          <option value="tutti">Tutti gli utenti</option>
          <option value="miei">Assegnati a me</option>
        </select>
        <input type="search" id="f-testo" placeholder="Cerca…" aria-label="Cerca">
        <button type="button" id="nuovo">+ Nuovo adempimento</button>
      </div>
    </section>
    <div id="elenco"><p class="vuoto">Caricamento…</p></div>

    <dialog id="dlg">
      <form id="f-adempimento" class="modulo">
        <h3 id="dlg-titolo"></h3>
        <label>Titolo
          <input name="titolo" required maxlength="200">
        </label>
        <div class="riga">
          <label>Scadenza
            <input type="date" name="scadenza" required>
          </label>
          <label>Categoria
            <input name="categoria" list="categorie" required>
            <datalist id="categorie">${CATEGORIE.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
          </label>
        </div>
        <div class="riga">
          <label>Stato
            <select name="stato">
              ${Object.entries(STATI).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}
            </select>
          </label>
          <label>Assegnato a
            <select name="assegnato_a"></select>
          </label>
        </div>
        <label>Note
          <textarea name="descrizione" rows="3"></textarea>
        </label>
        <p class="nota" id="dlg-info"></p>
        <div class="azioni">
          <button type="button" class="pericolo" id="elimina">Elimina</button>
          <span class="spazio"></span>
          <button type="button" class="secondario" id="annulla">Annulla</button>
          <button type="submit">Salva</button>
        </div>
      </form>
    </dialog>`;

  const $ = (sel) => main.querySelector(sel);
  const dlg = $('#dlg');
  const form = $('#f-adempimento');
  let profili = new Map();
  let righe = [];
  let inModifica = null; // adempimento aperto nel dialog (null = nuovo)

  $('#f-stato').value = filtri.stato;
  $('#f-assegnati').value = filtri.assegnati;
  $('#f-testo').value = filtri.testo;

  async function carica() {
    let q = supabase.from('adempimenti').select('*').limit(1000);
    if (filtri.stato === 'aperti') q = q.neq('stato', 'completato');
    else if (filtri.stato !== 'tutti') q = q.eq('stato', filtri.stato);
    if (filtri.assegnati === 'miei') q = q.eq('assegnato_a', utente.id);
    // I completati si guardano soprattutto dai più recenti
    q = filtri.stato === 'completato' ? q.order('scadenza', { ascending: false }) : q.order('scadenza');

    const { data, error } = await q.order('id');
    if (errore(error, 'Caricamento adempimenti')) return;
    righe = data;
    disegna();
  }

  function disegna() {
    const oggi = dataISO(0);
    const imminente = dataISO(GIORNI_IMMINENTE);
    const testo = filtri.testo.toLowerCase();
    const visibili = testo
      ? righe.filter((a) => `${a.titolo} ${a.descrizione ?? ''} ${a.categoria}`.toLowerCase().includes(testo))
      : righe;

    if (visibili.length === 0) {
      $('#elenco').innerHTML = '<p class="vuoto">Nessun adempimento.</p>';
      return;
    }

    $('#elenco').innerHTML = `
      <table class="tabella">
        <thead><tr>
          <th>Scadenza</th><th>Adempimento</th><th>Categoria</th><th>Assegnato a</th><th>Stato</th><th></th>
        </tr></thead>
        <tbody>
          ${visibili.map((a) => {
            const aperto = a.stato !== 'completato';
            const classe = !aperto ? 'completato' : a.scadenza < oggi ? 'scaduto' : a.scadenza <= imminente ? 'imminente' : '';
            return `<tr class="${classe}" data-id="${a.id}">
              <td class="data">${formatData(a.scadenza)}</td>
              <td><strong>${esc(a.titolo)}</strong>${a.descrizione ? `<div class="sotto">${esc(a.descrizione)}</div>` : ''}</td>
              <td>${esc(a.categoria)}</td>
              <td>${esc(nomeUtente(profili, a.assegnato_a)) || '<span class="sotto">—</span>'}</td>
              <td><span class="stato stato-${a.stato}">${STATI[a.stato]}</span></td>
              <td class="azioni-riga">
                ${aperto ? '<button type="button" class="piccolo" data-azione="completa" title="Segna come completato">✓ Completa</button>' : ''}
                <a class="piccolo" href="#/attivita?adempimento=${a.id}" title="Chi ha fatto cosa">Storico</a>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  }

  function apriDialog(a = null) {
    inModifica = a;
    form.reset();
    $('#dlg-titolo').textContent = a ? 'Modifica adempimento' : 'Nuovo adempimento';
    $('#elimina').hidden = !a;

    // Nel menu solo utenti attivi, più l'eventuale assegnatario attuale anche se disattivato
    const opzioni = [...profili.values()].filter((p) => p.attivo || p.id === a?.assegnato_a);
    form.assegnato_a.innerHTML = '<option value="">— Nessuno —</option>' +
      opzioni.map((p) => `<option value="${p.id}">${esc(p.nome || p.email)}</option>`).join('');

    form.titolo.value = a?.titolo ?? '';
    form.scadenza.value = a?.scadenza ?? '';
    form.categoria.value = a?.categoria ?? 'Fiscale';
    form.stato.value = a?.stato ?? 'da_fare';
    form.assegnato_a.value = a?.assegnato_a ?? '';
    form.descrizione.value = a?.descrizione ?? '';

    $('#dlg-info').textContent = a
      ? `Creato da ${nomeUtente(profili, a.creato_da) || '—'} · ultima modifica di ${nomeUtente(profili, a.modificato_da) || '—'}` +
        (a.completato_da ? ` · completato da ${nomeUtente(profili, a.completato_da)}` : '')
      : '';

    dlg.showModal();
    form.titolo.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const valori = {
      titolo: form.titolo.value.trim(),
      scadenza: form.scadenza.value,
      categoria: form.categoria.value.trim() || 'Fiscale',
      stato: form.stato.value,
      assegnato_a: form.assegnato_a.value || null,
      descrizione: form.descrizione.value.trim() || null,
    };
    const { error } = inModifica
      ? await supabase.from('adempimenti').update(valori).eq('id', inModifica.id)
      : await supabase.from('adempimenti').insert(valori);
    if (errore(error, 'Salvataggio')) return;
    dlg.close();
    notifica(inModifica ? 'Adempimento aggiornato.' : 'Adempimento creato.');
    carica();
  });

  $('#elimina').addEventListener('click', async () => {
    if (!inModifica || !confirm(`Eliminare "${inModifica.titolo}"?\nL'operazione resta comunque nel registro attività.`)) return;
    const { error } = await supabase.from('adempimenti').delete().eq('id', inModifica.id);
    if (errore(error, 'Eliminazione')) return;
    dlg.close();
    notifica('Adempimento eliminato.');
    carica();
  });

  $('#annulla').addEventListener('click', () => dlg.close());
  $('#nuovo').addEventListener('click', () => apriDialog());

  $('#f-stato').addEventListener('change', (e) => { filtri.stato = e.target.value; carica(); });
  $('#f-assegnati').addEventListener('change', (e) => { filtri.assegnati = e.target.value; carica(); });
  $('#f-testo').addEventListener('input', (e) => { filtri.testo = e.target.value; disegna(); });

  $('#elenco').addEventListener('click', async (e) => {
    if (e.target.closest('a')) return; // link "Storico"
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const a = righe.find((r) => r.id === Number(tr.dataset.id));

    if (e.target.closest('[data-azione="completa"]')) {
      const { error } = await supabase.from('adempimenti').update({ stato: 'completato' }).eq('id', a.id);
      if (errore(error, 'Aggiornamento')) return;
      notifica(`"${a.titolo}" completato.`);
      carica();
      return;
    }
    apriDialog(a);
  });

  profili = await caricaProfili();
  await carica();
}
