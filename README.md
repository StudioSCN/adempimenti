# Adempimenti SC&N

Webapp interna dello studio per gestire gli adempimenti dei clienti.

- **Anagrafica utenti**: tutti gli utenti registrati, ciascuno con un colore.
- **Anagrafica clienti**: dati anagrafici e, per ogni adempimento, se è rilevante per il cliente.
- **Schede adempimento** (per ora: IMU): i clienti per cui l'adempimento è rilevante.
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

## Utenti

Gli utenti si creano a mano da Supabase (le registrazioni libere sono disattivate):

1. **Authentication → Users → Add user → Create new user**.
2. Inserisci email e una password provvisoria e lascia spuntato **Auto Confirm User**.
3. L'utente entra nel sito e cambia la password dal proprio profilo (il suo nome in basso nel menu).

Il profilo nella tabella `profili` viene creato in automatico. Per **disabilitare** un utente: **Table Editor → profili → `attivo = false`**.

## Aggiungere un adempimento

Per ora si fa da SQL Editor, ad esempio:

```sql
insert into public.adempimenti (codice, nome, ordine) values ('iva', 'IVA', 20);
```

`codice` va in minuscolo senza spazi (finisce nell'indirizzo della scheda). La nuova voce compare nel menu e come colonna in Anagrafica clienti.

## Prova in locale

I moduli JavaScript non funzionano aprendo `index.html` con doppio clic: serve un piccolo server.
In VS Code: estensione **Live Server** → tasto destro su `web/index.html` → **Open with Live Server**.

## Pubblicazione

Ogni push su `main` che modifica `web/` aggiorna il sito tramite la Action **Pubblica su GitHub Pages**.
