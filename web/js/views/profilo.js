import { supabase } from '../supabase.js';
import { notifica, errore } from '../utils.js';

export async function renderProfilo(main, { utente }) {
  main.innerHTML = '<p class="vuoto">Caricamento…</p>';

  const { data: p, error } = await supabase
    .from('profili')
    .select('nome, email, ricevi_promemoria')
    .eq('id', utente.id)
    .single();
  if (errore(error, 'Caricamento profilo')) return;

  main.innerHTML = `
    <section class="card stretta">
      <h2>Il mio profilo</h2>
      <form id="f-profilo" class="modulo">
        <label>Email
          <input value="" name="email" disabled>
        </label>
        <label>Nome visualizzato
          <input name="nome" required maxlength="100">
        </label>
        <label class="check">
          <input type="checkbox" name="ricevi_promemoria">
          Ricevi le email di promemoria sulle scadenze
        </label>
        <button type="submit">Salva</button>
      </form>
      <hr>
      <form id="f-nuova-pwd" class="modulo">
        <h3>Cambia password</h3>
        <label>Nuova password
          <input type="password" name="password" required minlength="10" autocomplete="new-password">
        </label>
        <button type="submit" class="secondario">Cambia password</button>
      </form>
    </section>`;

  const form = main.querySelector('#f-profilo');
  form.email.value = p.email;
  form.nome.value = p.nome ?? '';
  form.ricevi_promemoria.checked = p.ricevi_promemoria;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error: err } = await supabase
      .from('profili')
      .update({ nome: form.nome.value.trim(), ricevi_promemoria: form.ricevi_promemoria.checked })
      .eq('id', utente.id);
    if (!errore(err, 'Salvataggio profilo')) notifica('Profilo aggiornato.');
  });

  const formPwd = main.querySelector('#f-nuova-pwd');
  formPwd.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error: err } = await supabase.auth.updateUser({ password: formPwd.password.value });
    if (errore(err, 'Cambio password')) return;
    formPwd.reset();
    notifica('Password aggiornata.');
  });
}
