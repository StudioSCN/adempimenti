import { supabase, configurato, tipoLinkIniziale } from './supabase.js';
import { caricaAdempimenti, caricaProfili } from './dati.js';
import { esc, pallino } from './utils.js';
import { impostaUtenteGriglia } from './griglia.js';
import { renderLogin, renderImpostaPassword } from './views/login.js';
import { renderUtenti } from './views/utenti.js';
import { renderClienti } from './views/clienti.js';
import { renderScheda } from './views/scheda.js';
import { renderAttivita } from './views/attivita.js';
import { renderProfilo } from './views/profilo.js';

// Rotte: #/<prima parte>/<altre parti>?parametri
const ROTTE = {
  utenti: renderUtenti,
  clienti: renderClienti,      // #/clienti/<anno>
  adempimento: renderScheda,  // #/adempimento/<codice>
  attivita: renderAttivita,
  profilo: renderProfilo,
};
const ROTTA_PREDEFINITA = 'clienti';

const main = document.getElementById('app');
const laterale = document.getElementById('laterale');

let sessione = null;
let ultimoUtente; // undefined finché non arriva il primo evento auth
let devePassword = tipoLinkIniziale === 'invite' || tipoLinkIniziale === 'recovery';
let menuCaricato = false;

function leggiRotta() {
  const h = location.hash.replace(/^#\/?/, '');
  const [p, query = ''] = h.split('?');
  const percorso = p.split('/').filter(Boolean).map(decodeURIComponent);
  // Hash con token di Supabase Auth o rotta sconosciuta: pagina predefinita
  if (h.includes('access_token') || h.includes('error=') || !ROTTE[percorso[0]]) {
    return { percorso: [ROTTA_PREDEFINITA], params: new URLSearchParams() };
  }
  return { percorso, params: new URLSearchParams(query) };
}

/** Un contenitore nuovo per ogni pagina: se una pagina lenta finisce dopo
 *  che l'utente ne ha aperta un'altra, scrive in un elemento ormai staccato. */
function nuovaVista() {
  const vista = document.createElement('div');
  vista.className = 'vista';
  main.replaceChildren(vista);
  return vista;
}

async function caricaMenu() {
  const [adempimenti, profili] = await Promise.all([caricaAdempimenti(), caricaProfili()]);
  document.getElementById('menu-adempimenti').innerHTML = adempimenti.length
    ? adempimenti.map((a) => `<a href="#/adempimento/${esc(a.codice)}" data-rotta="adempimento/${esc(a.codice)}">${esc(a.nome)}</a>`).join('')
    : '<span class="tenue">Nessun adempimento</span>';

  const io = profili.get(sessione.user.id);
  document.getElementById('utente-corrente').innerHTML =
    `${pallino(io?.colore)}<span>${esc(io?.nome || sessione.user.email)}</span>`;
  menuCaricato = true;
  evidenziaMenu(leggiRotta().percorso.join('/'));
}

function evidenziaMenu(rotta) {
  // "adempimento/imu" resta evidenziato anche su "adempimento/imu/2026"
  laterale.querySelectorAll('a[data-rotta]').forEach((a) => a.classList.toggle(
    'attivo', rotta === a.dataset.rotta || rotta.startsWith(`${a.dataset.rotta}/`),
  ));
}

async function render() {
  if (!sessione) {
    menuCaricato = false;
    laterale.hidden = true;
    document.body.classList.add('fuori');
    renderLogin(nuovaVista());
    return;
  }
  if (devePassword) {
    laterale.hidden = true;
    document.body.classList.add('fuori');
    renderImpostaPassword(nuovaVista(), () => {
      devePassword = false;
      location.hash = `#/${ROTTA_PREDEFINITA}`;
      render();
    });
    return;
  }

  laterale.hidden = false;
  document.body.classList.remove('fuori');
  if (!menuCaricato) await caricaMenu();

  const { percorso, params } = leggiRotta();
  evidenziaMenu(percorso.join('/'));
  await ROTTE[percorso[0]](nuovaVista(), { percorso, params, utente: sessione.user });
}

if (!configurato) {
  main.innerHTML = `
    <section class="card stretta">
      <h2>Configurazione mancante</h2>
      <p>Inserisci URL e chiave del progetto Supabase in <code>web/js/config.js</code>.</p>
    </section>`;
} else {
  supabase.auth.onAuthStateChange((evento, s) => {
    sessione = s;
    impostaUtenteGriglia(s?.user?.id);
    if (evento === 'PASSWORD_RECOVERY') devePassword = true;

    // Ridisegno solo se cambia l'utente (Supabase può riemettere SIGNED_IN
    // quando la scheda torna in primo piano: non voglio perdere un form aperto).
    const id = s?.user?.id ?? null;
    if (id !== ultimoUtente || evento === 'PASSWORD_RECOVERY') {
      ultimoUtente = id;
      // setTimeout: non chiamare Supabase dentro il callback (rischio deadlock)
      setTimeout(render, 0);
    }
  });

  window.addEventListener('hashchange', () => { if (sessione) render(); });
  // Le pagine lo emettono quando cambia qualcosa mostrato nel menu (es. il proprio colore o nome)
  window.addEventListener('aggiorna-menu', () => { if (sessione) caricaMenu(); });
  document.getElementById('esci').addEventListener('click', () => supabase.auth.signOut());
}
