import { supabase } from '../supabase.js';
import { notifica } from '../utils.js';

export function renderLogin(main) {
  main.innerHTML = `
    <section class="card stretta">
      <div class="marchio">
        <img src="img/logo.png" alt="SC&amp;N Dottori Commercialisti Associati" width="240" height="144">
        <div class="nome-app">Adempimenti</div>
      </div>
      <h2>Accedi</h2>
      <form id="f-login" class="modulo">
        <label>Email
          <input type="email" name="email" required autocomplete="username">
        </label>
        <label>Password
          <input type="password" name="password" required autocomplete="current-password">
        </label>
        <button type="submit">Accedi</button>
        <button type="button" class="link" id="pwd-dimenticata">Password dimenticata?</button>
      </form>
      <p class="nota">Non è possibile registrarsi da qui: se non hai le credenziali, chiedile all'amministratore.</p>
    </section>`;

  const form = main.querySelector('#f-login');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const dati = new FormData(form);
    const bottone = form.querySelector('button[type=submit]');
    bottone.disabled = true;
    const { error } = await supabase.auth.signInWithPassword({
      email: dati.get('email').trim(),
      password: dati.get('password'),
    });
    bottone.disabled = false;
    if (error) notifica('Email o password non corretti.', 'errore');
    // In caso di successo ci pensa onAuthStateChange in app.js
  });

  main.querySelector('#pwd-dimenticata').addEventListener('click', async () => {
    const email = form.email.value.trim();
    if (!email) {
      notifica('Scrivi prima la tua email nel campo Email.', 'errore');
      form.email.focus();
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + location.pathname,
    });
    if (error) notifica(`Invio non riuscito: ${error.message}`, 'errore');
    else notifica('Se l\'email è registrata, riceverai un link per reimpostare la password.');
  });
}

/** Dopo un link di invito o di recupero: l'utente sceglie la password. */
export function renderImpostaPassword(main, alTermine) {
  main.innerHTML = `
    <section class="card stretta">
      <h2>Imposta la tua password</h2>
      <form id="f-password" class="modulo">
        <label>Nuova password
          <input type="password" name="password" required minlength="10" autocomplete="new-password">
        </label>
        <label>Ripeti password
          <input type="password" name="conferma" required minlength="10" autocomplete="new-password">
        </label>
        <button type="submit">Salva password</button>
      </form>
    </section>`;

  const form = main.querySelector('#f-password');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.password.value !== form.conferma.value) {
      notifica('Le due password non coincidono.', 'errore');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: form.password.value });
    if (error) {
      notifica(`Password non salvata: ${error.message}`, 'errore');
      return;
    }
    notifica('Password impostata.');
    alTermine();
  });
}
