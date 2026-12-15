# Adempimenti SC&N

Webapp interna dello studio per gestire gli adempimenti dei clienti.

- **Anagrafica utenti**: tutti gli utenti registrati, ciascuno con un colore.
- **Anagrafica clienti**: dati anagrafici e, per ogni adempimento, se è rilevante per il cliente nell'anno selezionato (la rilevanza può cambiare di anno in anno; un anno nuovo la copia dal precedente).
- **Schede adempimento** (per ora: IMU): divise per anno, con i clienti per cui l'adempimento è rilevante in quell'anno.
- Tutte le tabelle sono **filtrabili e ordinabili su ogni colonna**.
- **Registro attività**: ogni creazione e modifica è registrata con autore, data e ora, valori prima e dopo.

Frontend in HTML + JavaScript (nessun build), backend su **Supabase**, pubblicazione su **GitHub Pages**:
<https://studioscn.github.io/adempimenti/>

## Struttura

```
web/                          webapp (pubblicata su GitHub Pages)
  index.html                  layout con menu laterale
  css/style.css
  js/config.js                URL e chiave pubblica di Supabase
  js/app.js                   login, menu, navigazione
  js/griglia.js               tabella filtrabile/ordinabile usata da tutte le pagine
  js/views/                   utenti, clienti, scheda adempimento, registro, profilo, login
supabase/migrations/          script SQL da eseguire in ordine nel SQL Editor
.github/workflows/            pubblicazione automatica su GitHub Pages
```

## Database

Eseguire in ordine nel **SQL Editor** di Supabase:

1. `0001_schema_iniziale.sql`: profili utente, registro attività, sicurezza
2. `0002_clienti_e_schede.sql`: clienti, adempimenti (IMU), rilevanza, colori utenti
3. `0003_annualita_e_colonne.sql`: annualità, colonne configurabili delle schede, dati delle schede
4. `0004_permessi_espliciti.sql`: permessi sulle tabelle per gli utenti loggati
5. `0005_rilevanza_per_anno.sql`: rilevanza per anno (`clienti_annualita`), nome utenti modificabile
6. `0006_elimina_annualita.sql`: permesso di eliminare un anno (con i suoi dati)
7. `0007_elimina_cliente.sql`: permesso di eliminare un cliente (con i suoi dati)
8. `0008_colonne_imu.sql`: blocchi di colonne (gruppo, ruolo, riporto al nuovo anno, copia) e colonne della scheda IMU
9. `0009_titoli_dichiarazione_imu.sql`: titoli delle colonne della dichiarazione IMU

## Utenti

Gli utenti si creano a mano da Supabase (le registrazioni libere sono disattivate):

1. **Authentication → Users → Add user → Create new user**.
2. Inserisci email e una password provvisoria e lascia spuntato **Auto Confirm User**.
3. L'utente entra nel sito e cambia la password dal proprio profilo (il suo nome in basso nel menu).

Il profilo nella tabella `profili` viene creato in automatico. Per **disabilitare** un utente: **Table Editor → profili → `attivo = false`**.

## Schede adempimento: anni e colonne

Ogni scheda è divisa per **anno**: le linguette in alto mostrano le annualità, e con **+ Anno** se ne aggiunge una.
In ogni anno compaiono i clienti per cui l'adempimento è spuntato in Anagrafica clienti. Clic su una riga per compilarla.

Le colonne di ogni scheda sono definite nella tabella `colonne_scheda` (valgono per tutti gli anni):

```sql
insert into public.colonne_scheda (adempimento_id, chiave, titolo, tipo, ordine, opzioni)
select id, 'incaricato', 'Incaricato', 'incaricato', 10, null from public.adempimenti where codice = 'imu';
```

| tipo | contenuto |
|---|---|
| `testo` | testo libero |
| `numero` | numero |
| `importo` | importo in euro |
| `data` | data |
| `si_no` | casella Sì/No |
| `scelta` | una voce da un elenco: `opzioni` = `array['Da fare', 'Fatto']` |
| `incaricato` | un utente, mostrato come badge con il suo colore |

`chiave` (minuscolo, senza spazi) è il nome interno del dato: non va cambiata dopo che sono stati inseriti valori.
Per nascondere una colonna senza perdere i dati: `attiva = false`.

## Aggiungere un adempimento

Per ora si fa da SQL Editor, ad esempio:

```sql
insert into public.adempimenti (codice, nome, ordine) values ('iva', 'IVA', 20);
```

Poi si aggiungono le annualità dalla scheda con **+ Anno** e le colonne come sopra.

`codice` va in minuscolo senza spazi (finisce nell'indirizzo della scheda). La nuova voce compare nel menu e come colonna in Anagrafica clienti.

## Prova in locale

I moduli JavaScript non funzionano aprendo `index.html` con doppio clic: serve un piccolo server.
In VS Code: estensione **Live Server** → tasto destro su `web/index.html` → **Open with Live Server**.

## Pubblicazione

Ogni push su `main` che modifica `web/` aggiorna il sito tramite la Action **Pubblica su GitHub Pages**.
