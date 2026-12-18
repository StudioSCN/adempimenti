# Adempimenti SC&N

Webapp interna dello studio per gestire gli adempimenti (principalmente fiscali) **per cliente**.
Più utenti, ognuno con il proprio login, lavorano sulla stessa base dati; deve sempre essere possibile ricostruire chi ha fatto cosa.

## Modello
- **Anagrafica utenti** (`profili`): utenti creati a mano da Supabase; a ciascuno si assegna un colore da tavolozza fissa (`PALETTE` in `web/js/costanti.js` = vincolo CHECK su `profili.colore`).
- **Anagrafica clienti** (`clienti`): codice, denominazione, gruppo, tipologia (enum `tipologia_cliente`), attivo. Di norma un cliente cessato si disattiva; dalla 0007 si può anche eliminare (conferma digitando il codice), con cascata su rilevanza e righe scheda.
- **Adempimenti** (`adempimenti`): un record per ogni scheda (per ora solo IMU). Si creano via SQL; il menu e le colonne dell'anagrafica clienti si generano da questa tabella.
- **Rilevanza** (`clienti_annualita`, dalla 0005): una riga per coppia cliente-annualità con `rilevante` (cambia di anno in anno). Non si cancella mai: togliere la spunta = `rilevante=false`. L'anagrafica clienti ha un selettore anno (`#/clienti/<anno>`); aprire un anno (insert in `annualita`) copia la rilevanza dall'anno precedente (trigger `copia_rilevanza_nuovo_anno`). La vecchia `clienti_adempimenti` è stata eliminata.
- **Annualità** (`annualita`): ogni adempimento è diviso per anno (linguette in cima alla scheda, rotta `#/adempimento/<codice>/<anno>`).
- **Colonne scheda** (`colonne_scheda`): definite per adempimento, valgono per tutti gli anni. Tipi: testo, numero, importo, data, si_no, scelta, incaricato (badge col colore dell'utente). Attributi (0008): `gruppo` (blocco con intestazione comune e separatore; colonne consecutive), `ruolo` (si_no: `no_adempimento` = riga grigia, `fatto`/`controllato` = blocco verde chiaro/scuro), `riporta_da` (all'apertura di un nuovo anno copia quella chiave dall'anno precedente, trigger `riporta_dati_nuovo_anno`), `copia_da` (pulsante "Copia da …" per riga e per tutte le righe visibili, solo campi vuoti). Nei titoli/gruppi `{anno}`, `{anno-1}`, `{anno+1}` = anno della scheda (`testoAnno`). Si aggiungono via SQL; il frontend le legge (`js/colonne.js`). Le colonne si costruiscono con l'utente, una alla volta.
- **Righe scheda** (`righe_scheda`): dati di un cliente in un'annualità, in `dati jsonb` (una chiave per colonna). Si scrivono SOLO con la RPC `aggiorna_riga_scheda` che fa merge delle chiavi cambiate (niente sovrascritture tra utenti). La scheda mostra i clienti rilevanti + quelli con dati in quell'anno. Le celle si modificano direttamente nella griglia (opzione `modifica` delle colonne di `creaGriglia`: Invio/Tab salvano, Esc annulla; le caselle si salvano al clic); una cella salvata = una chiamata RPC con la sola chiave cambiata.
- **Registro attività** (`registro_attivita`): scritto solo dai trigger `registra_attivita()`.

## Stack
- Frontend: HTML + JavaScript vanilla (moduli ES), **nessun build, nessun Node.js**. Client Supabase da CDN (jsdelivr `+esm`).
- Backend: Supabase (Postgres + Auth). Hosting: GitHub Pages tramite `.github/workflows/pubblica-pages.yml` (solo `web/`).
- Sul PC non ci sono Node, gh, Supabase CLI: le migrazioni SQL le esegue l'utente nel SQL Editor. Il push su GitHub lo fa Claude (account aziendale `StudioSCN`, identità git locale alla repo).

## Struttura frontend
- `js/app.js`: auth, menu laterale, router su hash (`#/utenti`, `#/clienti`, `#/adempimento/<codice>`, `#/attivita`, `#/profilo`).
- `js/griglia.js`: griglia riutilizzabile. **Ogni anagrafica e ogni scheda deve essere filtrabile e ordinabile su ogni colonna**: usare sempre `creaGriglia`. Le colonne si adattano al contenuto; si riordinano col drag&drop sulle intestazioni e si ridimensionano dal bordo destro (doppio clic = adatta al contenuto). I blocchi (`gruppo`) si comprimono/espandono dal pulsante nell'intestazione del blocco: compresso = una colonna segnaposto che mantiene il colore Fatto/Controllato. Ordine, larghezze e blocchi compressi sono personali (localStorage, per utente e id griglia).
- Le schede adempimento mostrano del cliente solo Codice e Denominazione (colonne `fissa: true`: restano a sinistra nello scorrimento orizzontale e sempre per prime), poi le colonne di `colonne_scheda`. Intestazioni e filtri restano fissi in alto.
- Eliminare un anno (`eliminaAnnualita` in `js/dati.js`, dalla 0006) chiede di digitare l'anno ed elimina a cascata rilevanza e righe scheda.
- `js/importa-clienti.js`: import anagrafica clienti da Excel/CSV (SheetJS da cdn.sheetjs.com, caricata solo quando serve); solo colonne anagrafiche, i codici esistenti si aggiornano solo se cambiati.
- `js/views/`: una pagina per file. Le colonne delle schede NON sono nel codice: vengono da `colonne_scheda` (vedi `js/colonne.js`).
- Le richieste che possono superare 1000 righe passano da `caricaTutte()` (`js/dati.js`).

## Convenzioni
- Nomi in italiano (tabelle, colonne, funzioni, variabili, testi UI).
- Migrazioni numerate in `supabase/migrations/`; mai modificare una migrazione già eseguita, aggiungerne una nuova.
- Il progetto Supabase NON concede permessi automatici sulle nuove tabelle: ogni nuova tabella/funzione richiede `GRANT` espliciti a `authenticated` (solo quelli necessari, vedi 0004), altrimenti "permission denied".
- Ogni nuova tabella: RLS con policy basate su `public.utente_attivo()`, trigger `imposta_timbri()` (se ha creato_/modificato_) e trigger `registra_attivita()`. Deve avere una colonna `id`.
- Nel frontend ogni dato inserito in `innerHTML` passa da `esc()`.
- Quando si modifica `css/style.css`, aggiornare il `?v=` del link in `index.html` (GitHub Pages tiene in cache i file per 10 minuti).
- Mai la chiave service_role / secret nel frontend.
- Allegati: esclusi per ora. Email di promemoria: volute, da riprogettare quando le schede avranno date/scadenze.
