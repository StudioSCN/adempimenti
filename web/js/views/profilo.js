import { supabase } from '../supabase.js';
import { notifica, errore } from '../utils.js';

export async function renderProfilo(vista, { utente }) {
  vista.innerHTML = '<p class="vuoto">Caricamento…</p>';

  const { data: p, error } = await supabase
    .from('profili')
    .select('nome, email')
    .eq('id', utente.id)
    .single();
  if (errore(error, 'Caricamento profilo')) return;

  vista.innerHTML = `
    <section class="card stretta">
      <h2>Il mio profilo</h2>
      <form id="f-profilo" class="modulo">
        <label>Email
          <input name="email" disabled>
        </label>
        <label>Nome visualizzato
          <input name="nome" required maxlength="100">
        </label>
        <button type="submit">Salva</button>
      </form>
      <p class="nota">Il colore si assegna da Anagrafica utenti.</p>
      <hr>
      <form id="f-nuova-pwd" class="modulo">
        <h3>Cambia password</h3>
        <label>Nuova password
          <input type="password" name="password" required minlength="10" autocomplete="new-password">
        </label>
        <button type="submit" class="secondario">Cambia password</button>
      </form>
    </section>`;

  const form = vista.querySelector('#f-profilo');
  form.email.value = p.email;
  form.nome.value = p.nome ?? '';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error: err } = await supabase
      .from('profili')
      .update({ nome: form.nome.value.trim() })
      .eq('id', utente.id);
    if (errore(err, 'Salvataggio profilo')) return;
    notifica('Profilo aggiornato.');
    window.dispatchEvent(new Event('aggiorna-menu'));
  });

  const formPwd = vista.querySelector('#f-nuova-pwd');
  formPwd.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error: err } = await supabase.auth.updateUser({ password: formPwd.password.value });
    if (errore(err, 'Cambio password')) return;
    formPwd.reset();
    notifica('Password aggiornata.');
  });
}
