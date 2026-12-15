import { supabase } from '../supabase.js';
import { caricaProfili } from '../dati.js';
import { creaGriglia } from '../griglia.js';
import { PALETTE, colore } from '../costanti.js';
import { esc, formatDataOra, pallino, notifica, errore } from '../utils.js';

export async function renderUtenti(vista, { utente }) {
  vista.innerHTML = `
    <header class="intestazione-pagina">
      <h2>Anagrafica utenti</h2>
    </header>
    <p class="nota">Gli utenti si creano da Supabase. Clic su una riga per modificare nome e colore.</p>
    <div id="griglia"></div>

    <dialog id="dlg">
      <form id="f-utente" class="modulo">
        <h3>Modifica utente</h3>
        <p class="tenue" id="dlg-email"></p>
        <label>Nome
          <input name="nome" maxlength="100" placeholder="Nome e cognome">
        </label>
        <fieldset>
          <legend>Colore</legend>
          <div class="tavolozza" id="tavolozza">
            ${PALETTE.map((p) => `
              <button type="button" class="campione" data-colore="${p.valore}" title="${esc(p.etichetta)}"
                      style="background:${p.hex}" aria-label="${esc(p.etichetta)}"></button>`).join('')}
            <button type="button" class="campione nessuno" data-colore="" title="Nessun colore" aria-label="Nessun colore"></button>
          </div>
        </fieldset>
        <div class="azioni">
          <span class="spazio"></span>
          <button type="button" class="secondario" id="annulla">Annulla</button>
          <button type="submit">Salva</button>
        </div>
      </form>
    </dialog>`;

  const dlg = vista.querySelector('#dlg');
  const form = vista.querySelector('#f-utente');
  let selezionato = null;
  let coloreScelto = '';

  const evidenziaColore = () => vista.querySelectorAll('.campione')
    .forEach((b) => b.classList.toggle('scelto', b.dataset.colore === coloreScelto));

  const griglia = creaGriglia(vista.querySelector('#griglia'), {
    id: 'utenti',
    ordinamentoIniziale: { col: 'nome', dir: 'asc' },
    testoVuoto: 'Nessun utente.',
    colonne: [
      {
        id: 'colore', titolo: 'Colore', tipo: 'scelta', classe: 'stretta',
        opzioni: PALETTE.map((p) => ({ valore: p.valore, etichetta: p.etichetta })),
        testo: (r) => colore(r.colore)?.etichetta ?? '',
        html: (r) => `${pallino(r.colore)} ${esc(colore(r.colore)?.etichetta ?? '')}`,
      },
      { id: 'nome', titolo: 'Nome', testo: (r) => r.nome || '' },
      { id: 'email', titolo: 'Email' },
      { id: 'attivo', titolo: 'Attivo', tipo: 'booleano', classe: 'centro' },
      { id: 'creato_il', titolo: 'Registrato il', testo: (r) => formatDataOra(r.creato_il) },
    ],
    onClickRiga: (r) => {
      selezionato = r;
      vista.querySelector('#dlg-email').textContent = r.email;
      form.nome.value = r.nome ?? '';
      coloreScelto = r.colore ?? '';
      evidenziaColore();
      dlg.showModal();
      form.nome.focus();
    },
  });

  async function carica() {
    const profili = await caricaProfili();
    griglia.aggiorna([...profili.values()]);
  }

  vista.querySelector('#tavolozza').addEventListener('click', (e) => {
    const b = e.target.closest('.campione');
    if (!b) return;
    coloreScelto = b.dataset.colore;
    evidenziaColore();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = form.nome.value.trim();
    const nomeCambiato = nome !== (selezionato.nome ?? '');
    const coloreCambiato = coloreScelto !== (selezionato.colore ?? '');

    if (nomeCambiato) {
      const { error } = await supabase.rpc('imposta_nome_utente', { p_utente: selezionato.id, p_nome: nome });
      if (errore(error, 'Salvataggio nome')) return;
    }
    if (coloreCambiato) {
      const { error } = await supabase.rpc('imposta_colore_utente', { p_utente: selezionato.id, p_colore: coloreScelto || null });
      if (errore(error, 'Salvataggio colore')) return;
    }

    dlg.close();
    if (!nomeCambiato && !coloreCambiato) return;
    notifica('Utente aggiornato.');
    if (selezionato.id === utente.id) window.dispatchEvent(new Event('aggiorna-menu'));
    carica();
  });

  vista.querySelector('#annulla').addEventListener('click', () => dlg.close());

  await carica();
}
