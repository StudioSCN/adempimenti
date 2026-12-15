# Adempimenti SC&N

Webapp interna per gestire le scadenze/adempimenti (principalmente fiscali) dell'organizzazione.
Più utenti, ognuno con il proprio login, lavorano sulla stessa base dati; deve sempre essere possibile ricostruire chi ha fatto cosa.

## Stack
- Frontend: HTML + JavaScript vanilla (moduli ES), **nessun build, nessun Node.js**. Client Supabase caricato da CDN (jsdelivr `+esm`).
- Backend: Supabase (Postgres + Auth + Edge Functions + pg_cron).
- Hosting: GitHub Pages, pubblicato dalla GitHub Action `.github/workflows/pubblica-pages.yml` (solo la cartella `web/`).
- Sul PC di sviluppo non ci sono Node, gh, Supabase CLI: le migrazioni SQL si eseguono a mano nel SQL Editor di Supabase.

## Struttura
- `web/` — la webapp statica. `js/app.js` = auth + router su hash (`#/adempimenti`, `#/attivita`, `#/profilo`); una vista per file in `js/views/`.
- `supabase/migrations/` — SQL numerato (`0001_...`, `0002_...`). Non modificare una migrazione già eseguita: aggiungerne una nuova.
- `supabase/functions/` — Edge Functions (Deno/TypeScript).
- `supabase/setup/` — script da eseguire una volta con valori da sostituire (es. cron + Vault).

## Convenzioni
- Nomi in italiano (tabelle, colonne, funzioni, variabili, testi UI).
- Ogni nuova tabella con dati di business deve avere: RLS attiva con policy basate su `public.utente_attivo()`, il trigger `public.registra_attivita()` per l'audit, e se serve colonne `creato_da/modificato_da` valorizzate da trigger (mai dal client).
- `registro_attivita` è scritto solo dai trigger; il client non deve poterlo modificare.
- Nel frontend, ogni dato inserito in `innerHTML` passa da `esc()` (`web/js/utils.js`).
- Mai mettere la chiave service_role / secret nel frontend.
- Allegati: per ora esclusi. Funzionalità aggiuntive verranno descritte dall'utente.
