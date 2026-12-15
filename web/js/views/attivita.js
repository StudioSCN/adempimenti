import { supabase } from '../supabase.js';
import { caricaProfili, caricaTutte, nomeUtente } from '../dati.js';
import { creaGriglia } from '../griglia.js';
import { TIPOLOGIE, colore } from '../costanti.js';
import { testoAnno, testoValore } from '../colonne.js';
import { esc, formatDataOra, pallino, errore } from '../utils.js';

const LIMITE = 1000;

const AZIONI = { INSERT: 'Creazione', UPDATE: 'Modifica', DELETE: 'Eliminazione' };
const TIPI = {
  clienti: 'Cliente',
  clienti_annualita: 'Rilevanza adempimento',
  clienti_adempimenti: 'Rilevanza (tutti gli anni, non più usata)',
  righe_scheda: 'Scheda adempimento',
  annualita: 'Annualità',
  adempimenti: 'Adempimento',
  colonne_scheda: 'Colonna scheda',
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
  anno: 'Anno',
  titolo: 'Titolo',
  tipo: 'Tipo',
  attiva: 'Attiva',
};

export async function renderAttivita(vista) {
  vista.innerHTML = `
    <header class="intestazione-pagina">
      <h2>Registro attività</h2>
    </header>
    <p class="nota">Ultime ${LIMITE} operazioni. Il registro è scritto dal database e non è modificabile.</p>
    <div id="griglia"><p class="vuoto">Caricamento…</p></div>`;

  const [profili, resClienti, resAdp, resAnni, resColonne, resReg] = await Promise.all([
    caricaProfili(),
    caricaTutte(() => supabase.from('clienti').select('id, codice, denominazione').order('id')),
    supabase.from('adempimenti').select('id, nome'),
    supabase.from('annualita').select('id, adempimento_id, anno'),
    supabase.from('colonne_scheda').select('adempimento_id, chiave, titolo, tipo, gruppo'),
    supabase.from('registro_attivita').select('*').order('eseguito_il', { ascending: false }).limit(LIMITE),
  ]);
  const err = resClienti.error ?? resAdp.error ?? resAnni.error ?? resColonne.error ?? resReg.error;
  if (errore(err, 'Caricamento registro')) return;

  const clienti = new Map(resClienti.data.map((c) => [c.id, c]));
  // Clienti eliminati: il nome si recupera dalla loro riga di eliminazione nel registro
  for (const r of resReg.data) {
    if (r.tabella === 'clienti' && r.dati_prima && !clienti.has(r.dati_prima.id)) clienti.set(r.dati_prima.id, r.dati_prima);
  }
  const adempimenti = new Map(resAdp.data.map((a) => [a.id, a]));
  const annualita = new Map(resAnni.data.map((a) => [a.id, a]));
  for (const r of resReg.data) {
    if (r.tabella === 'annualita' && r.dati_prima && !annualita.has(r.dati_prima.id)) annualita.set(r.dati_prima.id, r.dati_prima);
  }
  const colonne = new Map(resColonne.data.map((c) => [`${c.adempimento_id}.${c.chiave}`, c]));

  const nomeCliente = (id) => {
    const c = clienti.get(id);
    return c ? `${c.codice} – ${c.denominazione}` : `cliente #${id}`;
  };
  const nomeAnnualita = (id) => {
    const a = annualita.get(id);
    return a ? `${adempimenti.get(a.adempimento_id)?.nome ?? 'adempimento'} ${a.anno}` : `annualità #${id}`;
  };

  /** [etichetta, prima, dopo] per una colonna della scheda (chiave dentro "dati"). */
  function cambioDati(r, chiave) {
    const ann = annualita.get((r.dati_dopo ?? r.dati_prima).annualita_id);
    const adempimentoId = ann?.adempimento_id;
    const def = colonne.get(`${adempimentoId}.${chiave}`) ?? { chiave, titolo: chiave, tipo: 'testo' };
    const val = (d) => testoValore(def, d?.dati?.[chiave], profili) || '—';
    const titolo = testoAnno(def.titolo, ann?.anno);
    const etichetta = def.gruppo ? `${testoAnno(def.gruppo, ann?.anno)} · ${titolo}` : titolo;
    return [etichetta, r.dati_prima ? val(r.dati_prima) : null, val(r.dati_dopo)];
  }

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
      case 'clienti_annualita': return `${nomeAnnualita(d.annualita_id)} · ${nomeCliente(d.cliente_id)}`;
      case 'clienti_adempimenti': return `${adempimenti.get(d.adempimento_id)?.nome ?? 'adempimento'} · ${nomeCliente(d.cliente_id)}`;
      case 'profili': return d.nome || d.email;
      case 'righe_scheda': return `${nomeAnnualita(d.annualita_id)} · ${nomeCliente(d.cliente_id)}`;
      case 'annualita': return `${adempimenti.get(d.adempimento_id)?.nome ?? 'adempimento'} ${d.anno}`;
      case 'colonne_scheda': return `${adempimenti.get(d.adempimento_id)?.nome ?? 'adempimento'} · ${d.titolo}`;
      default: return `#${r.record_id}`;
    }
  }

  /** Elenco di [etichetta, prima, dopo] per la colonna Dettaglio. */
  function modifiche(r) {
    if (r.azione === 'UPDATE') {
      return (r.campi_modificati ?? [])
        .filter((c) => ETICHETTE[c] || c.startsWith('dati.'))
        .map((c) => (c.startsWith('dati.')
          ? cambioDati(r, c.slice(5))
          : [ETICHETTE[c], formatta(c, r.dati_prima[c]), formatta(c, r.dati_dopo[c])]));
    }
    const d = r.dati_dopo ?? r.dati_prima ?? {};
    if (r.tabella === 'righe_scheda') {
      return Object.keys(d.dati ?? {}).map((k) => {
        const [etichetta, , dopo] = cambioDati({ ...r, dati_prima: null, dati_dopo: d }, k);
        return [etichetta, null, dopo];
      });
    }
    if (r.tabella === 'clienti') return [['Tipologia', null, formatta('tipologia', d.tipologia)], ['Attivo', null, formatta('attivo', d.attivo)]];
    if (r.tabella === 'clienti_adempimenti' || r.tabella === 'clienti_annualita') return [['Rilevante', null, formatta('rilevante', d.rilevante)]];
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
