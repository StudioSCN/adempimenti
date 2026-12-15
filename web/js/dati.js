import { supabase } from './supabase.js';
import { errore } from './utils.js';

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

/** Segna se un adempimento è rilevante per un cliente. Restituisce true se riuscito. */
export async function impostaRilevanza(clienteId, adempimentoId, rilevante) {
  const { error } = await supabase
    .from('clienti_adempimenti')
    .upsert(
      { cliente_id: clienteId, adempimento_id: adempimentoId, rilevante },
      { onConflict: 'cliente_id,adempimento_id' },
    );
  return !errore(error, 'Salvataggio rilevanza');
}
