-- =====================================================================
-- Adempimenti SC&N — 0004: permessi espliciti sulle tabelle
-- Eseguire nel SQL Editor di Supabase DOPO la 0003.
--
-- I progetti Supabase recenti non concedono più in automatico i permessi
-- sulle nuove tabelle ai ruoli "anon" e "authenticated": senza GRANT gli
-- utenti loggati ricevono "permission denied" su tutte le tabelle.
-- Qui si concedono SOLO i permessi necessari all'app; chi vede quali righe
-- resta deciso dalle policy RLS. Lo script si può rieseguire senza danni.
-- =====================================================================

grant usage on schema public to authenticated;

-- Lettura (le policy RLS limitano comunque agli utenti attivi)
grant select on
  public.profili,
  public.clienti,
  public.adempimenti,
  public.clienti_adempimenti,
  public.annualita,
  public.colonne_scheda,
  public.righe_scheda,
  public.registro_attivita
to authenticated;

-- Profili: ognuno modifica solo il proprio nome e la preferenza promemoria
-- (il colore passa dalla funzione imposta_colore_utente)
grant update (nome, ricevi_promemoria) on public.profili to authenticated;

-- Clienti, rilevanza e righe delle schede: inserimento e modifica
grant insert, update on public.clienti             to authenticated;
grant insert, update on public.clienti_adempimenti to authenticated;
grant insert, update on public.righe_scheda        to authenticated;

-- Annualità: solo aggiunta di nuovi anni
grant insert on public.annualita to authenticated;

-- Funzioni richiamate dall'app o dalle policy
grant execute on function public.utente_attivo()                                    to authenticated;
grant execute on function public.imposta_colore_utente(uuid, text)                  to authenticated;
grant execute on function public.aggiorna_riga_scheda(bigint, bigint, jsonb)        to authenticated;

-- Nessun permesso per chi non ha fatto login
revoke all on
  public.profili,
  public.clienti,
  public.adempimenti,
  public.clienti_adempimenti,
  public.annualita,
  public.colonne_scheda,
  public.righe_scheda,
  public.registro_attivita
from anon;
