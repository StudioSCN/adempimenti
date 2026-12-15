-- =====================================================================
-- Adempimenti SC&N — 0007: eliminazione di un cliente
-- Eseguire nel SQL Editor di Supabase DOPO la 0006.
--
-- Eliminare un cliente elimina a cascata anche la sua rilevanza
-- (clienti_annualita) e i suoi dati in tutte le schede (righe_scheda).
-- Ogni riga eliminata resta nel registro attività, con chi l'ha eliminata.
-- =====================================================================

create policy "clienti: eliminazione"
  on public.clienti for delete to authenticated
  using (public.utente_attivo());

grant delete on public.clienti to authenticated;
