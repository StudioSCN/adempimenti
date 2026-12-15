// Colonne configurabili delle schede adempimento (tabella colonne_scheda).
// Per ogni tipo: come si mostra nella griglia, come si modifica nella cella,
// come si legge il valore modificato e come si scrive nel registro attività.
//
// Una definizione: { chiave, titolo, tipo, opzioni, gruppo, ruolo, riporta_da, copia_da }
// I valori stanno in riga.dati[chiave]. Nei titoli e nei gruppi {anno}, {anno-1},
// {anno+1} diventano l'anno della scheda.

import { nomeUtente } from './dati.js';
import { esc, formatData, formatNumero, formatImporto, badgeUtente } from './utils.js';

const vuoto = (v) => v === null || v === undefined || v === '';

/** "Dich. IMU {anno-1}" con anno 2026 -> "Dich. IMU 2025" */
export function testoAnno(testo, anno) {
  if (!testo || !anno) return testo ?? '';
  return testo.replace(/\{anno([+-]\d+)?\}/g, (_, delta) => String(anno + Number(delta ?? 0)));
}

/** Valore leggibile (per registro attività e filtri di testo). */
export function testoValore(def, v, profili) {
  if (def.tipo === 'si_no') return v === true ? 'Sì' : 'No';
  if (vuoto(v)) return '';
  switch (def.tipo) {
    case 'numero': return formatNumero(v);
    case 'importo': return formatImporto(v);
    case 'data': return formatData(v);
    case 'incaricato': return nomeUtente(profili, v);
    default: return String(v);
  }
}

/** Colonna per creaGriglia (griglia.js), senza la parte di modifica. */
export function colonnaGriglia(def, profili, anno) {
  const v = (r) => r.dati?.[def.chiave];
  const base = {
    id: `dati_${def.chiave}`,
    titolo: testoAnno(def.titolo, anno),
    gruppo: def.gruppo ? testoAnno(def.gruppo, anno) : null,
    idGruppo: def.gruppo ?? null, // uguale in tutti gli anni
    valore: v,
    testo: (r) => testoValore(def, v(r), profili),
  };

  switch (def.tipo) {
    case 'numero':
    case 'importo':
      return { ...base, classe: 'destra nowrap' };
    case 'data':
      return { ...base, classe: 'nowrap' };
    case 'si_no':
      return {
        ...base,
        tipo: 'booleano',
        classe: 'centro',
        valore: (r) => v(r) === true,
        html: (r) => `<label class="cella-check"><input type="checkbox" data-casella ${v(r) === true ? 'checked' : ''}
          aria-label="${esc(base.titolo)}"></label>`,
      };
    case 'scelta':
      return { ...base, tipo: 'scelta', opzioni: (def.opzioni ?? []).map((o) => ({ valore: o, etichetta: o })) };
    case 'incaricato':
      return {
        ...base,
        tipo: 'scelta',
        opzioni: [...profili.values()]
          .filter((p) => p.attivo)
          .map((p) => ({ valore: p.id, etichetta: p.nome || p.email })),
        html: (r) => badgeUtente(profili.get(v(r))),
      };
    default:
      return base;
  }
}

/** HTML del campo che si apre nella cella per modificarla. */
export function editorCella(def, valore, profili) {
  const attr = 'class="editor-cella"';
  switch (def.tipo) {
    case 'numero':
      return `<input type="number" step="any" ${attr} value="${esc(valore ?? '')}">`;
    case 'importo':
      return `<input type="number" step="0.01" ${attr} value="${esc(valore ?? '')}" placeholder="€">`;
    case 'data':
      return `<input type="date" ${attr} value="${esc(valore ?? '')}">`;
    case 'scelta':
      return `<select ${attr}>
        <option value="">—</option>
        ${(def.opzioni ?? []).map((o) => `<option value="${esc(o)}" ${o === valore ? 'selected' : ''}>${esc(o)}</option>`).join('')}
      </select>`;
    case 'incaricato': {
      // Utenti attivi, più l'incaricato attuale anche se nel frattempo disattivato
      const utenti = [...profili.values()].filter((p) => p.attivo || p.id === valore);
      return `<select ${attr}>
        <option value="">— Nessuno —</option>
        ${utenti.map((p) => `<option value="${p.id}" ${p.id === valore ? 'selected' : ''}>${esc(p.nome || p.email)}</option>`).join('')}
      </select>`;
    }
    default:
      return `<input type="text" ${attr} value="${esc(valore ?? '')}">`;
  }
}

/** Legge il valore dal campo (null = vuoto). */
export function leggiCampo(def, el) {
  if (def.tipo === 'si_no') return el.checked ? true : null;
  const v = el.value.trim();
  if (v === '') return null;
  if (def.tipo === 'numero' || def.tipo === 'importo') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return v;
}

/** Confronto tra due valori di una colonna. */
export function uguali(def, prima, dopo) {
  if (def.tipo === 'si_no') return (prima === true) === (dopo === true);
  return (vuoto(prima) ? null : prima) === (vuoto(dopo) ? null : dopo);
}
