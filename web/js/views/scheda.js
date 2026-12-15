// Scheda di un adempimento per un anno: #/adempimento/<codice>/<anno>
// Righe: i clienti per cui l'adempimento è rilevante in quell'anno (+ quelli
// che hanno già dati in quell'anno anche se nel frattempo è stato tolto).
// Colonne: codice e denominazione del cliente + colonne configurate in colonne_scheda.

import { supabase } from '../supabase.js';
import { caricaProfili, caricaTutte, eliminaAnnualita, nomeUtente } from '../dati.js';
import { creaGriglia } from '../griglia.js';
import { colonnaGriglia, campoModulo, leggiCampo, uguali } from '../colonne.js';
import { esc, formatDataOra, notifica, errore, vai } from '../utils.js';

const COLONNE_CLIENTE = (anno) => [
  { id: 'codice', titolo: 'Codice cliente', fissa: true },
  {
    id: 'denominazione', titolo: 'Denominazione', fissa: true,
    html: (r) => `${esc(r.denominazione)}${r.rilevante ? '' : ` <span class="etichetta-tenue" title="Ha dati in questo anno ma l'adempimento non è spuntato in Anagrafica clienti per il ${anno}">non rilevante nel ${anno}</span>`}`,
  },
];

export async function renderScheda(vista, { percorso }) {
  const [, codice, annoRichiesto] = percorso;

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

  const [resAnni, resColonne, profili] = await Promise.all([
    supabase.from('annualita').select('id, anno').eq('adempimento_id', adempimento.id).order('anno'),
    supabase.from('colonne_scheda')
      .select('chiave, titolo, tipo, opzioni')
      .eq('adempimento_id', adempimento.id)
      .eq('attiva', true)
      .order('ordine')
      .order('id'),
    caricaProfili(),
  ]);
  if (errore(resAnni.error ?? resColonne.error, 'Caricamento scheda')) return;

  const anni = resAnni.data;
  const definizioni = resColonne.data;
  // Anno richiesto nell'indirizzo, altrimenti il più recente
  const annualita = anni.find((a) => String(a.anno) === annoRichiesto) ?? anni.at(-1) ?? null;

  vista.innerHTML = `
    <header class="intestazione-pagina">
      <h2>${esc(adempimento.nome)}</h2>
    </header>
    <nav class="linguette" aria-label="Anno">
      ${anni.map((a) => `<a href="#/adempimento/${esc(adempimento.codice)}/${a.anno}" class="${a.id === annualita?.id ? 'attiva' : ''}">${a.anno}</a>`).join('')}
      <button type="button" class="link" id="nuovo-anno">+ Anno</button>
      ${annualita ? `<button type="button" class="link pericolo" id="elimina-anno" title="Elimina l'anno ${annualita.anno} di ${esc(adempimento.nome)} con i suoi dati">Elimina ${annualita.anno}</button>` : ''}
    </nav>
    <div id="griglia"></div>

    <dialog id="dlg">
      <form id="f-riga" class="modulo">
        <h3 id="dlg-titolo"></h3>
        <div id="dlg-campi" class="campi-scheda"></div>
        <p class="nota" id="dlg-info"></p>
        <div class="azioni">
          <span class="spazio"></span>
          <button type="button" class="secondario" id="annulla">Annulla</button>
          <button type="submit">Salva</button>
        </div>
      </form>
    </dialog>`;

  vista.querySelector('#nuovo-anno').addEventListener('click', async () => {
    const proposto = anni.length ? anni.at(-1).anno + 1 : new Date().getFullYear();
    const risposta = prompt(`Nuova annualità per ${adempimento.nome}:`, String(proposto));
    if (risposta === null) return;
    const anno = Number(risposta.trim());
    if (!Number.isInteger(anno) || anno < 2000 || anno > 2100) {
      notifica('Anno non valido.', 'errore');
      return;
    }
    const { error: err } = await supabase.from('annualita').insert({ adempimento_id: adempimento.id, anno });
    if (err) {
      if (err.code === '23505') notifica(`L'annualità ${anno} esiste già.`, 'errore');
      else errore(err, 'Creazione annualità');
      return;
    }
    notifica(`Annualità ${anno} creata.`);
    location.hash = `#/adempimento/${adempimento.codice}/${anno}`;
  });

  vista.querySelector('#elimina-anno')?.addEventListener('click', async () => {
    if (await eliminaAnnualita([annualita.id], annualita.anno, `${adempimento.nome} ${annualita.anno}`)) {
      vai(`#/adempimento/${adempimento.codice}`);
    }
  });

  if (!annualita) {
    vista.querySelector('#griglia').innerHTML = '<p class="vuoto">Nessuna annualità: aggiungine una con "+ Anno".</p>';
    return;
  }
  vista.querySelector('#griglia').innerHTML = '<p class="vuoto">Caricamento…</p>';

  const [resRil, resRighe, resClienti] = await Promise.all([
    caricaTutte(() => supabase.from('clienti_annualita')
      .select('cliente_id')
      .eq('annualita_id', annualita.id)
      .eq('rilevante', true)
      .order('id')),
    caricaTutte(() => supabase.from('righe_scheda')
      .select('id, cliente_id, dati, modificato_il, modificato_da')
      .eq('annualita_id', annualita.id)
      .order('id')),
    caricaTutte(() => supabase.from('clienti')
      .select('id, codice, denominazione, attivo')
      .order('id')),
  ]);
  if (errore(resRil.error ?? resRighe.error ?? resClienti.error, 'Caricamento scheda')) return;

  const rilevanti = new Set(resRil.data.map((r) => r.cliente_id));
  const righeSalvate = new Map(resRighe.data.map((r) => [r.cliente_id, r]));

  const righe = resClienti.data
    .filter((c) => rilevanti.has(c.id) || righeSalvate.has(c.id))
    .map((c) => {
      const salvata = righeSalvate.get(c.id);
      return {
        ...c,
        rilevante: rilevanti.has(c.id),
        dati: salvata?.dati ?? {},
        modificato_il: salvata?.modificato_il ?? null,
        modificato_da: salvata?.modificato_da ?? null,
      };
    });

  const griglia = creaGriglia(vista.querySelector('#griglia'), {
    // Filtri e ordinamento condivisi fra gli anni della stessa scheda
    id: `scheda_${adempimento.codice}`,
    ordinamentoIniziale: { col: 'codice', dir: 'asc' },
    testoVuoto: `Nessun cliente ha ${adempimento.nome} rilevante nel ${annualita.anno}: si spunta in Anagrafica clienti, anno ${annualita.anno}.`,
    classeRiga: (r) => [r.attivo ? '' : 'disattivo', r.rilevante ? '' : 'non-rilevante'].join(' '),
    colonne: [...COLONNE_CLIENTE(annualita.anno), ...definizioni.map((d) => colonnaGriglia(d, profili))],
    onClickRiga: (r) => apriDialog(r),
  });
  griglia.aggiorna(righe);

  // ---------- Modifica di una riga ----------
  const dlg = vista.querySelector('#dlg');
  const form = vista.querySelector('#f-riga');
  let inModifica = null;

  function apriDialog(r) {
    inModifica = r;
    vista.querySelector('#dlg-titolo').textContent = `${adempimento.nome} ${annualita.anno} · ${r.codice} – ${r.denominazione}`;
    vista.querySelector('#dlg-campi').innerHTML = definizioni.length
      ? definizioni.map((d) => campoModulo(d, r.dati[d.chiave], profili)).join('')
      : `<p class="tenue">${esc(adempimento.nome)} non ha ancora colonne da compilare.</p>`;
    vista.querySelector('#dlg-info').textContent = r.modificato_il
      ? `Ultima modifica di ${nomeUtente(profili, r.modificato_da) || '—'} il ${formatDataOra(r.modificato_il)}`
      : '';
    form.querySelector('button[type=submit]').hidden = definizioni.length === 0;
    dlg.showModal();
    form.querySelector('[data-chiave]')?.focus();
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    // Invio solo le colonne cambiate: le altre restano come sono nel database
    const cambi = {};
    for (const d of definizioni) {
      const el = form.querySelector(`[data-chiave="${CSS.escape(d.chiave)}"]`);
      const nuovo = leggiCampo(d, el);
      if (!uguali(d, inModifica.dati[d.chiave], nuovo)) cambi[d.chiave] = nuovo;
    }
    if (Object.keys(cambi).length === 0) {
      dlg.close();
      return;
    }

    const { data, error: err } = await supabase.rpc('aggiorna_riga_scheda', {
      p_annualita_id: annualita.id,
      p_cliente_id: inModifica.id,
      p_dati: cambi,
    });
    if (errore(err, 'Salvataggio')) return;

    Object.assign(inModifica, {
      dati: data.dati,
      modificato_il: data.modificato_il,
      modificato_da: data.modificato_da,
    });
    dlg.close();
    notifica('Riga aggiornata.');
    griglia.aggiorna(righe);
  });

  vista.querySelector('#annulla').addEventListener('click', () => dlg.close());
}
