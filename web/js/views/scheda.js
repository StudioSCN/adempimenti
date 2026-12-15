// Scheda di un adempimento: elenco dei clienti per cui è rilevante.
// Le colonne specifiche di ogni adempimento verranno aggiunte qui.

import { supabase } from '../supabase.js';
import { caricaTutte } from '../dati.js';
import { creaGriglia } from '../griglia.js';
import { TIPOLOGIE, OPZIONI_TIPOLOGIA } from '../costanti.js';
import { esc, errore } from '../utils.js';

// Colonne dell'anagrafica cliente mostrate in ogni scheda
const COLONNE_CLIENTE = [
  { id: 'codice', titolo: 'Codice cliente' },
  { id: 'denominazione', titolo: 'Denominazione' },
  { id: 'gruppo', titolo: 'Gruppo di riferimento' },
  { id: 'tipologia', titolo: 'Tipologia', tipo: 'scelta', opzioni: OPZIONI_TIPOLOGIA, testo: (r) => TIPOLOGIE[r.tipologia] },
  { id: 'attivo', titolo: 'Cliente attivo', tipo: 'booleano', classe: 'centro' },
];

// Colonne specifiche per adempimento (chiave = codice adempimento). Da costruire.
const COLONNE_SPECIFICHE = {
  imu: [],
};

export async function renderScheda(vista, { percorso }) {
  const codice = percorso[1];

  const { data: adempimento, error } = await supabase
    .from('adempimenti')
    .select('id, codice, nome')
    .eq('codice', codice ?? '')
    .maybeSingle();
  if (errore(error, 'Caricamento adempimento')) return;
  if (!adempimento) {
    vista.innerHTML = '<p class="vuoto">Adempimento non trovato.</p>';
    return;
  }

  vista.innerHTML = `
    <header class="intestazione-pagina">
      <h2>${esc(adempimento.nome)}</h2>
    </header>
    <p class="nota">Clienti per cui ${esc(adempimento.nome)} è rilevante (si imposta in Anagrafica clienti).</p>
    <div id="griglia"><p class="vuoto">Caricamento…</p></div>`;

  const { data, error: err } = await caricaTutte(() => supabase
    .from('clienti_adempimenti')
    .select('id, cliente:clienti (id, codice, denominazione, gruppo, tipologia, attivo)')
    .eq('adempimento_id', adempimento.id)
    .eq('rilevante', true)
    .order('id'));
  if (errore(err, 'Caricamento scheda')) return;

  // Una riga per cliente: dati anagrafici + (in futuro) dati della scheda
  const righe = data.map((r) => ({ ...r.cliente, cliente_id: r.cliente.id, id_scheda: r.id }));

  const griglia = creaGriglia(vista.querySelector('#griglia'), {
    id: `scheda_${adempimento.codice}`,
    chiaveRiga: (r) => r.id_scheda,
    ordinamentoIniziale: { col: 'codice', dir: 'asc' },
    testoVuoto: `Nessun cliente ha ${adempimento.nome} come adempimento rilevante.`,
    classeRiga: (r) => (r.attivo ? '' : 'disattivo'),
    colonne: [...COLONNE_CLIENTE, ...(COLONNE_SPECIFICHE[adempimento.codice] ?? [])],
  });
  griglia.aggiorna(righe);
}
