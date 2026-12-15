import { supabase } from '../supabase.js';
import { caricaProfili, caricaTutte, nomeUtente } from '../dati.js';
import { creaGriglia } from '../griglia.js';
import { TIPOLOGIE, colore } from '../costanti.js';
import { esc, formatDataOra, pallino, errore } from '../utils.js';

const LIMITE = 1000;

const AZIONI = { INSERT: 'Creazione', UPDATE: 'Modifica', DELETE: 'Eliminazione' };
const TIPI = {
  clienti: 'Cliente',
  clienti_adempimenti: 'Rilevanza adempimento',
  adempimenti: 'Adempimento',
  profili: 'Utente',
};

// Campi mostrati nel dettaglio (gli altri sono tecnici o derivati)
const ETICHETTE = {
  codice: 'Codice',
  denominazione: 'Denominazione',
  gruppo: 'Gruppo',
  tipologia: 'Tipologia',
  attivo: 'Attivo',
  rilevante: 'Rilevante',
  nome: 'Nome',
  colore: 'Colore',
  ricevi_promemoria: 'Riceve promemoria',
  ordine: 'Ordine',
};

export async function renderAttivita(vista) {
  vista.innerHTML = `
    <header class="intestazione-pagina">
      <h2>Registro attività</h2>
    </header>
    <p class="nota">Ultime ${LIMITE} operazioni. Il registro è scritto dal database e non è modificabile.</p>
    <div id="griglia"><p class="vuoto">Caricamento…</p></div>`;

  const [profili, resClienti, resAdp, resReg] = await Promise.all([
    caricaProfili(),
    caricaTutte(() => supabase.from('clienti').select('id, codice, denominazione').order('id')),
    supabase.from('adempimenti').select('id, nome'),
    supabase.from('registro_attivita').select('*').order('eseguito_il', { ascending: false }).limit(LIMITE),
  ]);
  if (errore(resClienti.error ?? resAdp.error ?? resReg.error, 'Caricamento registro')) return;

  const clienti = new Map(resClienti.data.map((c) => [c.id, c]));
  const adempimenti = new Map(resAdp.data.map((a) => [a.id, a]));
  const nomeCliente = (id) => {
    const c = clienti.get(id);
    return c ? `${c.codice} – ${c.denominazione}` : `cliente #${id}`;
  };

  const formatta = (campo, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'Sì' : 'No';
    if (campo === 'tipologia') return TIPOLOGIE[v] ?? v;
    if (campo === 'colore') return colore(v)?.etichetta ?? v;
    return String(v);
  };

  function nomeElemento(r) {
    const d = r.dati_dopo ?? r.dati_prima ?? {};
    switch (r.tabella) {
      case 'clienti': return `${d.codice} – ${d.denominazione}`;
      case 'adempimenti': return d.nome;
      case 'clienti_adempimenti': return `${adempimenti.get(d.adempimento_id)?.nome ?? 'adempimento'} · ${nomeCliente(d.cliente_id)}`;
      case 'profili': return d.nome || d.email;
      default: return `#${r.record_id}`;
    }
  }

  /** Elenco di [etichetta, prima, dopo] per la colonna Dettaglio. */
  function modifiche(r) {
    if (r.azione === 'UPDATE') {
      return (r.campi_modificati ?? [])
        .filter((c) => ETICHETTE[c])
        .map((c) => [ETICHETTE[c], formatta(c, r.dati_prima[c]), formatta(c, r.dati_dopo[c])]);
    }
    const d = r.dati_dopo ?? r.dati_prima ?? {};
    if (r.tabella === 'clienti') return [['Tipologia', null, formatta('tipologia', d.tipologia)], ['Attivo', null, formatta('attivo', d.attivo)]];
    if (r.tabella === 'clienti_adempimenti') return [['Rilevante', null, formatta('rilevante', d.rilevante)]];
    return [];
  }

  const righe = resReg.data.map((r) => {
    const dettaglio = modifiche(r);
    const profilo = profili.get(r.utente_id);
    return {
      id: r.id,
      quando: r.eseguito_il,
      utente: nomeUtente(profili, r.utente_id) || r.utente_email || 'Sistema',
      coloreUtente: profilo?.colore,
      azione: r.azione,
      tipo: r.tabella,
      elemento: nomeElemento(r),
      dettaglioTesto: dettaglio.map(([e, p, d]) => (p === null ? `${e}: ${d}` : `${e}: ${p} → ${d}`)).join('; '),
      dettaglioHtml: dettaglio.map(([e, p, d]) => (p === null
        ? `<div>${esc(e)}: ${esc(d)}</div>`
        : `<div>${esc(e)}: <del>${esc(p)}</del> → <ins>${esc(d)}</ins></div>`)).join(''),
    };
  });

  const griglia = creaGriglia(vista.querySelector('#griglia'), {
    id: 'attivita',
    ordinamentoIniziale: { col: 'quando', dir: 'desc' },
    testoVuoto: 'Nessuna attività registrata.',
    colonne: [
      { id: 'quando', titolo: 'Data e ora', classe: 'nowrap', testo: (r) => formatDataOra(r.quando) },
      { id: 'utente', titolo: 'Utente', html: (r) => `${pallino(r.coloreUtente)} ${esc(r.utente)}` },
      {
        id: 'azione', titolo: 'Azione', tipo: 'scelta',
        opzioni: Object.entries(AZIONI).map(([valore, etichetta]) => ({ valore, etichetta })),
        testo: (r) => AZIONI[r.azione],
        html: (r) => `<span class="azione azione-${r.azione.toLowerCase()}">${AZIONI[r.azione]}</span>`,
      },
      {
        id: 'tipo', titolo: 'Tipo', tipo: 'scelta',
        opzioni: Object.entries(TIPI).map(([valore, etichetta]) => ({ valore, etichetta })),
        testo: (r) => TIPI[r.tipo] ?? r.tipo,
      },
      { id: 'elemento', titolo: 'Elemento' },
      { id: 'dettaglio', titolo: 'Dettaglio', ordinabile: false, testo: (r) => r.dettaglioTesto, html: (r) => r.dettaglioHtml, classe: 'dettaglio' },
    ],
  });
  griglia.aggiorna(righe);
}
