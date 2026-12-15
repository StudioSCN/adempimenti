-- =====================================================================
-- Adempimenti SC&N — 0006: eliminazione di un'annualità
-- Eseguire nel SQL Editor di Supabase DOPO la 0005.
--
-- Eliminare un anno elimina a cascata anche la rilevanza dei clienti
-- (clienti_annualita) e i dati della scheda (righe_scheda) di quell'anno.
-- Ogni riga eliminata resta nel registro attività, con chi l'ha eliminata.
-- =====================================================================

create policy "annualita: eliminazione"
  on public.annualita for delete to authenticated
  using (public.utente_attivo());

grant delete on public.annualita to authenticated;
