# Adempimenti SC&N

Webapp interna per gestire le scadenze e gli adempimenti (principalmente fiscali).

- **Più utenti**, ognuno con il proprio login (account creati dall'amministratore in Supabase).
- **Registro attività**: ogni creazione, modifica ed eliminazione viene registrata con autore, data e valori prima/dopo.
- **Promemoria via email**: riepilogo giornaliero degli adempimenti scaduti o in scadenza.
- Frontend in HTML + JavaScript (nessun build), backend su **Supabase**, pubblicazione su **GitHub Pages**.

## Struttura

```
web/                         webapp (pubblicata su GitHub Pages)
  index.html
  css/style.css
  js/config.js               URL e chiave pubblica di Supabase  <-- da compilare
  js/app.js                  login e navigazione
  js/views/                  pagine: adempimenti, registro attività, profilo, login
supabase/
  migrations/0001_schema_iniziale.sql     tabelle, audit, sicurezza (RLS)
  functions/promemoria-scadenze/index.ts  Edge Function per le email
  setup/promemoria_cron.sql               pianificazione giornaliera delle email
.github/workflows/pubblica-pages.yml      pubblicazione automatica su GitHub Pages
```

---

## Messa in funzione

### 1. Progetto Supabase

1. Su <https://supabase.com/dashboard> crea un nuovo progetto (regione consigliata: **Central EU (Frankfurt)**).
2. **SQL Editor** → incolla tutto il contenuto di `supabase/migrations/0001_schema_iniziale.sql` → **Run**.
3. **Authentication → Sign In / Providers**: disattiva **Allow new users to sign up**. Così nessuno può registrarsi da solo: gli utenti si invitano.
4. **Authentication → URL Configuration**:
   - **Site URL**: l'indirizzo GitHub Pages, ad es. `https://NOME-UTENTE.github.io/NOME-REPO/`
   - **Redirect URLs**: aggiungi lo stesso indirizzo e, per le prove in locale, `http://127.0.0.1:5500/**`
5. **Project Settings → API** (o pulsante **Connect**): copia **Project URL** e la chiave **publishable** (o *anon*) in `web/js/config.js`.

> La chiave publishable può stare nel codice pubblico: i dati sono protetti dalle regole RLS del database.
> La chiave **secret / service_role** invece non va **mai** messa nel frontend.

### 2. Creare gli utenti

Gli utenti si creano a mano da Supabase (le registrazioni libere sono disattivate):

1. **Authentication → Users → Add user → Create new user**.
2. Inserisci email e una password provvisoria e lascia spuntato **Auto Confirm User**.
3. Comunica le credenziali all'utente: al primo accesso cambia la password dalla pagina del proprio profilo (link con la sua email in alto a destra).

Il profilo nella tabella `profili` viene creato in automatico, con nome visualizzato uguale alla parte dell'email prima della `@`.
Per cambiarlo: **Table Editor → profili → colonna `nome`**, oppure lo cambia l'utente dal proprio profilo.

In alternativa si può usare **Add user → Send invitation**: l'utente riceve un'email e imposta da solo la password.

Per **disabilitare** un utente (es. un collega che lascia): in **Table Editor → profili** metti `attivo = false`. Lo storico delle sue azioni resta nel registro.

> Le email di Supabase Auth (inviti, recupero password) col servizio integrato hanno limiti bassi di invio.
> Per l'uso reale conviene configurare un SMTP proprio in **Authentication → Emails → SMTP Settings** (può essere lo stesso Resend usato per i promemoria).

### 3. Repository GitHub e pubblicazione

1. Crea un repository su GitHub (es. `adempimenti-scn`).
2. Carica i file del progetto (con GitHub Desktop, oppure da terminale `git remote add origin ...` e `git push -u origin main`).
3. Nel repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Ad ogni push su `main` che tocca `web/`, la Action **Pubblica su GitHub Pages** aggiorna il sito. Si può anche lanciare a mano da **Actions**.

> Nota: GitHub Pages su repository **privato** richiede un piano GitHub a pagamento (Pro/Team). Con un repository pubblico il codice è visibile, ma i dati restano protetti in Supabase.

### 4. Email di promemoria

1. Crea un account su <https://resend.com>, **verifica il dominio** da cui inviare (es. `tuodominio.it`) e crea una **API key**.
2. Supabase → **Edge Functions → Deploy a new function → Via Editor**: nome `promemoria-scadenze`, incolla il contenuto di `supabase/functions/promemoria-scadenze/index.ts`, pubblica.
3. Nelle impostazioni della funzione **disattiva "Verify JWT"** (l'accesso è protetto da `CRON_SECRET`).
4. **Edge Functions → Secrets**, aggiungi:
   | Nome | Valore |
   |---|---|
   | `RESEND_API_KEY` | la chiave di Resend |
   | `EMAIL_MITTENTE` | es. `Adempimenti SC&N <adempimenti@tuodominio.it>` |
   | `CRON_SECRET` | una stringa casuale lunga (es. generata da un password manager) |
   | `APP_URL` | l'indirizzo GitHub Pages (facoltativo, per il link nell'email) |
   | `GIORNI_PREAVVISO` | facoltativo, default `7` |
5. Apri `supabase/setup/promemoria_cron.sql`, sostituisci URL del progetto e `CRON_SECRET`, eseguilo nel **SQL Editor**.

Le email partono dal lunedì al venerdì verso le 6–7 del mattino. Ogni utente attivo con promemoria abilitati riceve gli adempimenti **assegnati a lui** o **non assegnati**. Ognuno può disattivarli dalla pagina del proprio profilo.

---

## Prova in locale

I moduli JavaScript non funzionano aprendo `index.html` con doppio clic (`file://`): serve un piccolo server.
Il modo più semplice in VS Code è l'estensione **Live Server**: tasto destro su `web/index.html` → **Open with Live Server** (si apre su `http://127.0.0.1:5500/...`).

## Registro attività

La tabella `registro_attivita` è scritta **solo** da trigger nel database. Gli utenti possono leggerla ma non modificarla né cancellarla.
Per ogni operazione registra utente, data e ora, azione, dati prima e dopo, campi modificati. Dall'elenco adempimenti il pulsante **Storico** mostra le operazioni su un singolo adempimento.
