import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// Letto PRIMA che il client consumi i token nell'URL: dice se l'utente
// arriva da un link di invito o di recupero password (deve impostare la password).
export const tipoLinkIniziale = new URLSearchParams(location.hash.slice(1)).get('type');

export const configurato = !SUPABASE_URL.includes('IL-TUO-PROGETTO') && !SUPABASE_KEY.includes('LA-TUA-CHIAVE');

export const supabase = configurato ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
