// Scheda di un adempimento per un anno: #/adempimento/<codice>/<anno>
// Righe: i clienti per cui l'adempimento è rilevante in quell'anno (+ quelli
// che hanno già dati in quell'anno anche se nel frattempo è stato tolto).
// Colonne: codice e denominazione del cliente + colonne configurate in colonne_scheda,
// tutte modificabili direttamente nella cella (le caselle con un clic).
//
// Significati speciali delle colonne (colonne_scheda.ruolo):
//   no_adempimento -> riga grigia;  fatto / controllato -> blocco verde chiaro / scuro.
// colonne_scheda.copia_da -> pulsante "Copia da …" (per riga e per tutte le righe visibili).

import { supabase } from '../supabase.js';
import { caricaProfili, caricaTutte, eliminaAnnualita, nomeUtente } from '../dati.js';
import { creaGriglia } from '../griglia.js';
import { colonnaGriglia, editorCella, leggiCampo, testoAnno, uguali } from '../colonne.js';
import { esc, formatDataOra, notifica, errore, vai } from '../utils.js';

const vuoto = (v) => v === null || v === undefined || v === '';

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
      .select('chiave, titolo, tipo, opzioni, gruppo, ruolo, copia_da')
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
    <div id="griglia"></div>`;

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
  const anno = annualita.anno;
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
  const perId = new Map(righe.map((r) => [String(r.id), r]));

  // ---------- Salvataggio: si inviano solo le colonne cambiate ----------
  async function salva(r, cambi) {
    const { data, error: err } = await supabase.rpc('aggiorna_riga_scheda', {
      p_annualita_id: annualita.id,
      p_cliente_id: r.id,
      p_dati: cambi,
    });
    if (errore(err, 'Salvataggio')) return false;
    Object.assign(r, { dati: data.dati, modificato_il: data.modificato_il, modificato_da: data.modificato_da });
    return true;
  }

  // ---------- Significati speciali delle colonne ----------
  const defDi = new Map(definizioni.map((d) => [d.chiave, d]));
  const chiaveNoAdempimento = definizioni.find((d) => d.ruolo === 'no_adempimento')?.chiave;

  // gruppo -> { fatto: chiave, controllato: chiave }
  const statoBlocchi = new Map();
  for (const d of definizioni) {
    if (!d.gruppo || (d.ruolo !== 'fatto' && d.ruolo !== 'controllato')) continue;
    if (!statoBlocchi.has(d.gruppo)) statoBlocchi.set(d.gruppo, {});
    statoBlocchi.get(d.gruppo)[d.ruolo] = d.chiave;
  }
  const classeBlocco = (gruppo, r) => {
    const b = statoBlocchi.get(gruppo);
    if (!b) return '';
    if (b.controllato && r.dati[b.controllato] === true) return 'blocco-controllato';
    if (b.fatto && r.dati[b.fatto] === true) return 'blocco-fatto';
    return '';
  };

  // Copie: gruppo di destinazione -> { etichetta, coppie: [{ chiave, da }] }
  const copie = new Map();
  for (const d of definizioni) {
    if (!d.copia_da || !defDi.has(d.copia_da)) continue;
    if (!copie.has(d.gruppo)) {
      // "Acconto {anno}" -> "Copia da acconto"
      const origine = (defDi.get(d.copia_da).gruppo ?? defDi.get(d.copia_da).titolo).replace(/\s*\{anno[^}]*\}/g, '').trim();
      copie.set(d.gruppo, { etichetta: `Copia da ${origine.toLowerCase()}`, coppie: [] });
    }
    copie.get(d.gruppo).coppie.push({ chiave: d.chiave, da: d.copia_da });
  }
  const gruppoDaEtichetta = new Map(definizioni.filter((d) => d.gruppo).map((d) => [testoAnno(d.gruppo, anno), d.gruppo]));

  /** Valori da copiare in una riga (soloVuoti: non sovrascrive quelli già compilati). */
  function cambiCopia(gruppo, r, soloVuoti) {
    const cambi = {};
    for (const { chiave, da } of copie.get(gruppo).coppie) {
      const sorgente = r.dati[da];
      const attuale = r.dati[chiave];
      if (vuoto(sorgente) || uguali(defDi.get(chiave), attuale, sorgente)) continue;
      if (soloVuoti && !vuoto(attuale)) continue;
      cambi[chiave] = sorgente;
    }
    return cambi;
  }

  // ---------- Colonne ----------
  const colonneCliente = [
    {
      id: 'codice', titolo: 'Codice cliente', fissa: true,
      html: (r) => `<span title="${esc(r.modificato_il
        ? `Ultima modifica di ${nomeUtente(profili, r.modificato_da) || '—'} il ${formatDataOra(r.modificato_il)}`
        : 'Nessun dato inserito')}">${esc(r.codice)}</span>`,
    },
    {
      id: 'denominazione', titolo: 'Denominazione', fissa: true,
      html: (r) => `${esc(r.denominazione)}${r.rilevante ? '' : ` <span class="etichetta-tenue" title="Ha dati in questo anno ma l'adempimento non è spuntato in Anagrafica clienti per il ${anno}">non rilevante nel ${anno}</span>`}`,
    },
  ];

  const colonneScheda = definizioni.map((d) => {
    const col = colonnaGriglia(d, profili, anno);
    if (d.gruppo && statoBlocchi.has(d.gruppo)) col.classeCella = (r) => classeBlocco(d.gruppo, r);
    // Fatto e Controllato restano visibili anche con il blocco compresso
    if (d.ruolo === 'fatto' || d.ruolo === 'controllato') col.sempreVisibile = true;

    if (d.tipo === 'si_no') {
      col.modifica = { casella: true, salva: (r, spuntata) => salva(r, { [d.chiave]: spuntata ? true : null }) };
    } else {
      col.modifica = {
        editor: (r) => editorCella(d, r.dati[d.chiave], profili),
        leggi: (el) => leggiCampo(d, el),
        salva: (r, valore) => (uguali(d, r.dati[d.chiave], valore) ? true : salva(r, { [d.chiave]: valore })),
      };
    }

    // Pulsante "Copia da …" della riga, nella prima colonna del blocco che riceve la copia
    const copia = d.copia_da && copie.get(d.gruppo);
    if (copia && copia.coppie[0].chiave === d.chiave) {
      const base = col.html ?? ((r) => esc(col.testo(r)));
      col.html = (r) => `${base(r)}${Object.keys(cambiCopia(d.gruppo, r, false)).length
        ? ` <button type="button" class="mini" data-copia-riga="${esc(d.gruppo)}" title="${esc(copia.etichetta)} per questo cliente">⇐ ${esc(copia.etichetta.toLowerCase())}</button>`
        : ''}`;
    }
    return col;
  });

  const griglia = creaGriglia(vista.querySelector('#griglia'), {
    // Filtri e ordinamento condivisi fra gli anni della stessa scheda
    id: `scheda_${adempimento.codice}`,
    ordinamentoIniziale: { col: 'codice', dir: 'asc' },
    testoVuoto: `Nessun cliente ha ${adempimento.nome} rilevante nel ${anno}: si spunta in Anagrafica clienti, anno ${anno}.`,
    classeRiga: (r) => [
      r.attivo ? '' : 'disattivo',
      r.rilevante ? '' : 'non-rilevante',
      chiaveNoAdempimento && r.dati[chiaveNoAdempimento] === true ? 'no-adempimento' : '',
    ].join(' '),
    colonne: [...colonneCliente, ...colonneScheda],
    azioniGruppo: (etichetta) => {
      const gruppo = gruppoDaEtichetta.get(etichetta);
      const copia = copie.get(gruppo);
      return copia
        ? ` <button type="button" class="mini" data-copia-tutti="${esc(gruppo)}" title="Per tutti i clienti mostrati (con i filtri attuali), solo dove il dato è ancora vuoto">${esc(copia.etichetta)}</button>`
        : '';
    },
  });
  griglia.aggiorna(righe);

  // ---------- Copia da … ----------
  vista.querySelector('#griglia').addEventListener('click', async (e) => {
    const perRiga = e.target.closest('[data-copia-riga]');
    if (perRiga) {
      const r = perId.get(perRiga.closest('tr').dataset.chiave);
      const cambi = cambiCopia(perRiga.dataset.copiaRiga, r, false);
      perRiga.disabled = true;
      if (Object.keys(cambi).length && await salva(r, cambi)) notifica('Dati copiati.');
      griglia.aggiornaRiga(r);
      return;
    }

    const perTutti = e.target.closest('[data-copia-tutti]');
    if (!perTutti) return;
    const gruppo = perTutti.dataset.copiaTutti;
    const daAggiornare = griglia.visibili()
      .map((r) => ({ r, cambi: cambiCopia(gruppo, r, true) }))
      .filter((x) => Object.keys(x.cambi).length);
    const copia = copie.get(gruppo);
    if (!daAggiornare.length) {
      notifica('Nessun dato da copiare: i campi sono già compilati oppure manca il dato di partenza.');
      return;
    }
    const campi = copia.coppie.map((c) => testoAnno(defDi.get(c.chiave).titolo, anno)).join(', ');
    if (!confirm(`${copia.etichetta}: ${campi}.\nVerranno compilati solo i campi ancora vuoti, per ${daAggiornare.length} ${daAggiornare.length === 1 ? 'cliente' : 'clienti'} (tra quelli mostrati con i filtri attuali).\n\nProcedere?`)) return;

    perTutti.disabled = true;
    let riusciti = 0;
    for (const { r, cambi } of daAggiornare) {
      if (await salva(r, cambi)) riusciti += 1;
      else break; // l'errore è già stato mostrato
    }
    perTutti.disabled = false;
    notifica(`Dati copiati per ${riusciti} ${riusciti === 1 ? 'cliente' : 'clienti'}.`);
    griglia.aggiorna(righe);
  });
}
