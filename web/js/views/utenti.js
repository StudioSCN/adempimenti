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
    <p class="nota">Gli utenti si creano da Supabase. Clic su una riga per assegnare il colore.</p>
    <div id="griglia"></div>

    <dialog id="dlg">
      <form method="dialog" class="modulo">
        <h3>Colore di <span id="dlg-nome"></span></h3>
        <div class="tavolozza" id="tavolozza">
          ${PALETTE.map((p) => `
            <button type="button" class="campione" data-colore="${p.valore}" title="${esc(p.etichetta)}"
                    style="background:${p.hex}" aria-label="${esc(p.etichetta)}"></button>`).join('')}
          <button type="button" class="campione nessuno" data-colore="" title="Nessun colore" aria-label="Nessun colore"></button>
        </div>
        <div class="azioni"><span class="spazio"></span><button type="submit" class="secondario">Chiudi</button></div>
      </form>
    </dialog>`;

  const dlg = vista.querySelector('#dlg');
  let selezionato = null;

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
      vista.querySelector('#dlg-nome').textContent = r.nome || r.email;
      vista.querySelectorAll('.campione').forEach((b) => b.classList.toggle('scelto', b.dataset.colore === (r.colore ?? '')));
      dlg.showModal();
    },
  });

  async function carica() {
    const profili = await caricaProfili();
    griglia.aggiorna([...profili.values()]);
  }

  vista.querySelector('#tavolozza').addEventListener('click', async (e) => {
    const b = e.target.closest('.campione');
    if (!b || !selezionato) return;
    const { error } = await supabase.rpc('imposta_colore_utente', {
      p_utente: selezionato.id,
      p_colore: b.dataset.colore || null,
    });
    if (errore(error, 'Salvataggio colore')) return;
    dlg.close();
    notifica('Colore aggiornato.');
    if (selezionato.id === utente.id) window.dispatchEvent(new Event('aggiorna-menu'));
    carica();
  });

  await carica();
}
