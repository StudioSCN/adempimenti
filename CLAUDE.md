# Adempimenti SC&N

Webapp interna dello studio per gestire gli adempimenti (principalmente fiscali) **per cliente**.
Più utenti, ognuno con il proprio login, lavorano sulla stessa base dati; deve sempre essere possibile ricostruire chi ha fatto cosa.

## Modello
- **Anagrafica utenti** (`profili`): utenti creati a mano da Supabase; a ciascuno si assegna un colore da tavolozza fissa (`PALETTE` in `web/js/costanti.js` = vincolo CHECK su `profili.colore`).
- **Anagrafica clienti** (`clienti`): codice, denominazione, gruppo, tipologia (enum `tipologia_cliente`), attivo. Niente eliminazione: si disattiva.
- **Adempimenti** (`adempimenti`): un record per ogni scheda (per ora solo IMU). Si creano via SQL; il menu e le colonne dell'anagrafica clienti si generano da questa tabella.
- **Rilevanza / righe scheda** (`clienti_adempimenti`): una riga per coppia cliente-adempimento con `rilevante`. Non si cancella mai (togliere la spunta = `rilevante=false`) così i dati della scheda non si perdono. Le colonne specifiche delle schede verranno costruite con l'utente, una alla volta.
- **Registro attività** (`registro_attivita`): scritto solo dai trigger `registra_attivita()`.

## Stack
- Frontend: HTML + JavaScript vanilla (moduli ES), **nessun build, nessun Node.js**. Client Supabase da CDN (jsdelivr `+esm`).
- Backend: Supabase (Postgres + Auth). Hosting: GitHub Pages tramite `.github/workflows/pubblica-pages.yml` (solo `web/`).
- Sul PC non ci sono Node, gh, Supabase CLI: le migrazioni SQL le esegue l'utente nel SQL Editor. Il push su GitHub lo fa Claude (account aziendale `StudioSCN`, identità git locale alla repo).

## Struttura frontend
- `js/app.js`: auth, menu laterale, router su hash (`#/utenti`, `#/clienti`, `#/adempimento/<codice>`, `#/attivita`, `#/profilo`).
- `js/griglia.js`: griglia riutilizzabile. **Ogni anagrafica e ogni scheda deve essere filtrabile e ordinabile su ogni colonna**: usare sempre `creaGriglia`.
- `js/views/`: una pagina per file. Colonne specifiche delle schede: `COLONNE_SPECIFICHE` in `views/scheda.js`.
- Le richieste che possono superare 1000 righe passano da `caricaTutte()` (`js/dati.js`).

## Convenzioni
- Nomi in italiano (tabelle, colonne, funzioni, variabili, testi UI).
- Migrazioni numerate in `supabase/migrations/`; mai modificare una migrazione già eseguita, aggiungerne una nuova.
- Ogni nuova tabella: RLS con policy basate su `public.utente_attivo()`, trigger `imposta_timbri()` (se ha creato_/modificato_) e trigger `registra_attivita()`. Deve avere una colonna `id`.
- Nel frontend ogni dato inserito in `innerHTML` passa da `esc()`.
- Mai la chiave service_role / secret nel frontend.
- Allegati: esclusi per ora. Email di promemoria: volute, da riprogettare quando le schede avranno date/scadenze.
