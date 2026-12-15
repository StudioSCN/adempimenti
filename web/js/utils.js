import { colore } from './costanti.js';

/** Escape per inserire testo dentro innerHTML. Usarlo per OGNI dato dal database. */
export function esc(valore) {
  return String(valore ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/** 'YYYY-MM-DD' -> 'GG/MM/AAAA' */
export function formatData(iso) {
  if (!iso) return '';
  const [a, m, g] = iso.slice(0, 10).split('-');
  return `${g}/${m}/${a}`;
}

/** Timestamp -> 'GG/MM/AA, HH:MM' (ora locale) */
export function formatDataOra(ts) {
  if (!ts) return '';
  return new Date(ts).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
}

/** Pallino colorato per un colore della tavolozza (chiave, es. 'blu'). */
export function pallino(chiaveColore, titolo = '') {
  const c = colore(chiaveColore);
  return c
    ? `<span class="pallino" style="background:${c.hex}" title="${esc(titolo || c.etichetta)}"></span>`
    : '<span class="pallino nessuno" title="Nessun colore"></span>';
}

/** Messaggio temporaneo in basso a destra. tipo: 'ok' | 'errore' */
export function notifica(testo, tipo = 'ok') {
  const box = document.getElementById('notifiche');
  const el = document.createElement('div');
  el.className = `notifica ${tipo}`;
  el.textContent = testo;
  box.append(el);
  setTimeout(() => el.remove(), tipo === 'errore' ? 8000 : 3500);
}

/** Mostra l'errore Supabase (se c'è) e restituisce true. */
export function errore(err, contesto = 'Operazione non riuscita') {
  if (!err) return false;
  console.error(contesto, err);
  notifica(`${contesto}: ${err.message}`, 'errore');
  return true;
}
