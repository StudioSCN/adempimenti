import { supabase } from './supabase.js';
import { errore } from './utils.js';

/** Tutti i profili (anche disattivati, per mostrare i nomi nello storico). Map id -> profilo */
export async function caricaProfili() {
  const { data, error } = await supabase
    .from('profili')
    .select('id, email, nome, attivo')
    .order('nome');
  if (errore(error, 'Caricamento utenti')) return new Map();
  return new Map(data.map((p) => [p.id, p]));
}

export function nomeUtente(profili, id) {
  if (!id) return '';
  const p = profili.get(id);
  return p ? (p.nome || p.email) : 'utente rimosso';
}
