import { supabase, configurato, tipoLinkIniziale } from './supabase.js';
import { renderLogin, renderImpostaPassword } from './views/login.js';
import { renderAdempimenti } from './views/adempimenti.js';
import { renderAttivita } from './views/attivita.js';
import { renderProfilo } from './views/profilo.js';

const ROTTE = {
  adempimenti: renderAdempimenti,
  attivita: renderAttivita,
  profilo: renderProfilo,
};

const main = document.getElementById('app');
const nav = document.getElementById('nav');

let sessione = null;
let ultimoUtente; // undefined finché non arriva il primo evento auth
let devePassword = tipoLinkIniziale === 'invite' || tipoLinkIniziale === 'recovery';

function leggiRotta() {
  const h = location.hash.replace(/^#\/?/, '');
  // Hash con token di Supabase Auth: non è una rotta dell'app
  if (h.includes('access_token') || h.includes('error=')) {
    return { nome: 'adempimenti', params: new URLSearchParams() };
  }
  const [nome, query = ''] = h.split('?');
  return { nome: ROTTE[nome] ? nome : 'adempimenti', params: new URLSearchParams(query) };
}

async function render() {
  if (!sessione) {
    nav.hidden = true;
    renderLogin(main);
    return;
  }
  if (devePassword) {
    nav.hidden = true;
    renderImpostaPassword(main, () => {
      devePassword = false;
      location.hash = '#/adempimenti';
      render();
    });
    return;
  }

  const { nome, params } = leggiRotta();
  nav.hidden = false;
  nav.querySelectorAll('a[data-rotta]').forEach((a) => a.classList.toggle('attivo', a.dataset.rotta === nome));
  document.getElementById('utente-corrente').textContent = sessione.user.email;

  await ROTTE[nome](main, { params, utente: sessione.user });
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
  document.getElementById('esci').addEventListener('click', () => supabase.auth.signOut());
}
