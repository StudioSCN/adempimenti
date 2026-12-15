// Colonne configurabili delle schede adempimento (tabella colonne_scheda).
// Per ogni tipo: come si mostra nella griglia, come si modifica nel dialog,
// come si legge dal dialog e come si scrive nel registro attività.
//
// Una definizione: { chiave, titolo, tipo, opzioni }
// I valori stanno in riga.dati[chiave].

import { nomeUtente } from './dati.js';
import { esc, formatData, formatNumero, formatImporto, badgeUtente } from './utils.js';

const vuoto = (v) => v === null || v === undefined || v === '';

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

/** Colonna per creaGriglia (griglia.js). */
export function colonnaGriglia(def, profili) {
  const v = (r) => r.dati?.[def.chiave];
  const base = {
    id: `dati_${def.chiave}`,
    titolo: def.titolo,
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
      return { ...base, tipo: 'booleano', classe: 'centro', valore: (r) => v(r) === true };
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

/** HTML del campo nel dialog di modifica. */
export function campoModulo(def, valore, profili) {
  const attr = `data-chiave="${esc(def.chiave)}"`;
  const etichetta = esc(def.titolo);

  switch (def.tipo) {
    case 'numero':
      return `<label>${etichetta}<input type="number" step="any" ${attr} value="${esc(valore ?? '')}"></label>`;
    case 'importo':
      return `<label>${etichetta} (€)<input type="number" step="0.01" ${attr} value="${esc(valore ?? '')}"></label>`;
    case 'data':
      return `<label>${etichetta}<input type="date" ${attr} value="${esc(valore ?? '')}"></label>`;
    case 'si_no':
      return `<label class="check"><input type="checkbox" ${attr} ${valore === true ? 'checked' : ''}> ${etichetta}</label>`;
    case 'scelta':
      return `<label>${etichetta}<select ${attr}>
        <option value="">—</option>
        ${(def.opzioni ?? []).map((o) => `<option value="${esc(o)}" ${o === valore ? 'selected' : ''}>${esc(o)}</option>`).join('')}
      </select></label>`;
    case 'incaricato': {
      // Utenti attivi, più l'incaricato attuale anche se nel frattempo disattivato
      const utenti = [...profili.values()].filter((p) => p.attivo || p.id === valore);
      return `<label>${etichetta}<select ${attr}>
        <option value="">— Nessuno —</option>
        ${utenti.map((p) => `<option value="${p.id}" ${p.id === valore ? 'selected' : ''}>${esc(p.nome || p.email)}</option>`).join('')}
      </select></label>`;
    }
    default:
      return `<label>${etichetta}<input type="text" ${attr} value="${esc(valore ?? '')}"></label>`;
  }
}

/** Legge il valore dal campo del dialog (null = vuoto). */
export function leggiCampo(def, el) {
  if (def.tipo === 'si_no') return el.checked;
  const v = el.value.trim();
  if (v === '') return null;
  if (def.tipo === 'numero' || def.tipo === 'importo') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return v;
}

/** Confronto tra valore salvato e valore del dialog. */
export function uguali(def, prima, dopo) {
  if (def.tipo === 'si_no') return (prima === true) === (dopo === true);
  return (vuoto(prima) ? null : prima) === (vuoto(dopo) ? null : dopo);
}
