import { supabase } from '../supabase.js';
import { caricaProfili, nomeUtente } from '../dati.js';
import { esc, formatData, formatDataOra, STATI, errore } from '../utils.js';

const LIMITE = 300;

const AZIONI = { INSERT: 'ha creato', UPDATE: 'ha modificato', DELETE: 'ha eliminato' };
const OGGETTI = { adempimenti: "l'adempimento", profili: 'il profilo' };

// Campi mostrati nel dettaglio delle modifiche (gli altri sono tecnici o derivati)
const ETICHETTE = {
  titolo: 'Titolo',
  descrizione: 'Note',
  categoria: 'Categoria',
  scadenza: 'Scadenza',
  stato: 'Stato',
  assegnato_a: 'Assegnato a',
  nome: 'Nome',
  attivo: 'Attivo',
  ricevi_promemoria: 'Riceve promemoria',
};

export async function renderAttivita(main, { params }) {
  const idAdempimento = params.get('adempimento');

  main.innerHTML = `
    <section class="barra">
      <h2>Registro attività</h2>
      ${idAdempimento ? '<a href="#/attivita" class="piccolo">Mostra tutto il registro</a>' : ''}
    </section>
    <div id="registro"><p class="vuoto">Caricamento…</p></div>`;

  let q = supabase
    .from('registro_attivita')
    .select('*')
    .order('eseguito_il', { ascending: false })
    .limit(LIMITE);
  if (idAdempimento) q = q.eq('tabella', 'adempimenti').eq('record_id', idAdempimento);

  const [profili, { data, error }] = await Promise.all([caricaProfili(), q]);
  if (errore(error, 'Caricamento registro')) return;

  const box = main.querySelector('#registro');
  if (data.length === 0) {
    box.innerHTML = '<p class="vuoto">Nessuna attività registrata.</p>';
    return;
  }

  const valore = (campo, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (campo === 'scadenza') return formatData(v);
    if (campo === 'stato') return STATI[v] ?? v;
    if (campo === 'assegnato_a') return nomeUtente(profili, v);
    if (typeof v === 'boolean') return v ? 'Sì' : 'No';
    return String(v);
  };

  box.innerHTML = `
    ${idAdempimento ? '' : `<p class="nota">Ultime ${LIMITE} operazioni.</p>`}
    <ol class="registro">
      ${data.map((r) => {
        const dati = r.dati_dopo ?? r.dati_prima ?? {};
        const chi = nomeUtente(profili, r.utente_id) || r.utente_email || 'Sistema';
        const nomeOggetto = dati.titolo ?? dati.nome ?? dati.email ?? `#${r.record_id}`;

        let dettaglio = '';
        if (r.azione === 'UPDATE') {
          const campi = (r.campi_modificati ?? []).filter((c) => ETICHETTE[c]);
          dettaglio = campi.map((c) => `<li>${ETICHETTE[c]}: <del>${esc(valore(c, r.dati_prima[c]))}</del> → <ins>${esc(valore(c, r.dati_dopo[c]))}</ins></li>`).join('');
        } else if (r.tabella === 'adempimenti') {
          dettaglio = `<li>Scadenza ${esc(valore('scadenza', dati.scadenza))} · ${esc(dati.categoria)} · ${esc(valore('stato', dati.stato))}</li>`;
        }

        return `<li class="azione-${r.azione.toLowerCase()}">
          <time datetime="${esc(r.eseguito_il)}">${formatDataOra(r.eseguito_il)}</time>
          <div>
            <strong>${esc(chi)}</strong> ${AZIONI[r.azione]} ${OGGETTI[r.tabella] ?? esc(r.tabella)}
            «${esc(nomeOggetto)}»
            ${dettaglio ? `<ul class="diff">${dettaglio}</ul>` : ''}
          </div>
        </li>`;
      }).join('')}
    </ol>`;
}
