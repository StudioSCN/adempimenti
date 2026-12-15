import { supabase } from './supabase.js';
import { errore, notifica } from './utils.js';

const PASSO = 1000; // righe massime restituite da Supabase per singola richiesta

/**
 * Carica tutte le righe di una query, a blocchi di 1000.
 * `costruisci` deve restituire ogni volta una query NUOVA con un ordinamento stabile.
 */
export async function caricaTutte(costruisci) {
  const tutte = [];
  for (let da = 0; ; da += PASSO) {
    const { data, error } = await costruisci().range(da, da + PASSO - 1);
    if (error) return { data: null, error };
    tutte.push(...data);
    if (data.length < PASSO) return { data: tutte, error: null };
  }
}

/** Tutti i profili (anche disattivati, per i nomi nello storico). Map id -> profilo */
export async function caricaProfili() {
  const { data, error } = await supabase
    .from('profili')
    .select('id, email, nome, colore, attivo, creato_il')
    .order('nome');
  if (errore(error, 'Caricamento utenti')) return new Map();
  return new Map(data.map((p) => [p.id, p]));
}

export function nomeUtente(profili, id) {
  if (!id) return '';
  const p = profili.get(id);
  return p ? (p.nome || p.email) : 'utente rimosso';
}

/** Adempimenti attivi, nell'ordine del menu. */
export async function caricaAdempimenti() {
  const { data, error } = await supabase
    .from('adempimenti')
    .select('id, codice, nome, ordine')
    .eq('attivo', true)
    .order('ordine')
    .order('nome');
  if (errore(error, 'Caricamento adempimenti')) return [];
  return data;
}

/** Tutte le annualità di tutti gli adempimenti, ordinate per anno. */
export async function caricaAnnualita() {
  const { data, error } = await supabase
    .from('annualita')
    .select('id, adempimento_id, anno')
    .order('anno');
  if (errore(error, 'Caricamento annualità')) return [];
  return data;
}

/** Segna se un adempimento è rilevante per un cliente in un'annualità. Restituisce true se riuscito. */
export async function impostaRilevanza(annualitaId, clienteId, rilevante) {
  const { error } = await supabase
    .from('clienti_annualita')
    .upsert(
      { annualita_id: annualitaId, cliente_id: clienteId, rilevante },
      { onConflict: 'annualita_id,cliente_id' },
    );
  return !errore(error, 'Salvataggio rilevanza');
}

/**
 * Elimina una o più annualità dello stesso anno, dopo conferma (si deve digitare l'anno).
 * A cascata si eliminano anche rilevanza e dati delle schede di quell'anno.
 * Restituisce true se eliminate.
 */
export async function eliminaAnnualita(idAnnualita, anno, descrizione) {
  const { count, error } = await supabase
    .from('righe_scheda')
    .select('id', { count: 'exact', head: true })
    .in('annualita_id', idAnnualita);
  if (errore(error, 'Controllo dati')) return false;

  const avviso = count
    ? `ATTENZIONE: verranno eliminati anche i dati inseriti per ${count} ${count === 1 ? 'cliente' : 'clienti'}.`
    : 'Non ci sono dati inseriti in questo anno.';
  const risposta = prompt(`Eliminare ${descrizione}?\n${avviso}\nVerrà eliminata anche la rilevanza dei clienti per quell'anno.\n\nPer confermare scrivi l'anno (${anno}):`);
  if (risposta === null) return false;
  if (risposta.trim() !== String(anno)) {
    notifica('Anno non corrispondente: nulla è stato eliminato.', 'errore');
    return false;
  }

  const { error: err } = await supabase.from('annualita').delete().in('id', idAnnualita);
  if (errore(err, 'Eliminazione anno')) return false;
  notifica(`${descrizione} eliminato.`);
  return true;
}
