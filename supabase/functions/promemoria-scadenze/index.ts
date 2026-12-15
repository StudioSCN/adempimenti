// Edge Function: promemoria-scadenze
// Invia a ogni utente attivo (con promemoria abilitati) un'email riepilogativa
// con gli adempimenti scaduti o in scadenza nei prossimi GIORNI_PREAVVISO giorni,
// assegnati a lui oppure non assegnati a nessuno.
//
// Viene chiamata ogni giorno da pg_cron (vedi supabase/setup/promemoria_cron.sql).
//
// Segreti richiesti (Dashboard > Edge Functions > Secrets):
//   RESEND_API_KEY    chiave API di Resend (https://resend.com)
//   EMAIL_MITTENTE    es. "Adempimenti SC&N <adempimenti@tuodominio.it>" (dominio verificato su Resend)
//   CRON_SECRET       stringa casuale, uguale a quella salvata nel Vault del database
//   APP_URL           (facoltativo) indirizzo della webapp, per il link nell'email
//   GIORNI_PREAVVISO  (facoltativo) default 7
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY sono già disponibili automaticamente.
//
// IMPORTANTE: disattivare "Verify JWT" per questa funzione: l'accesso è
// protetto dall'header x-cron-secret.

import { createClient } from 'npm:@supabase/supabase-js@2';

const GIORNI_PREAVVISO = Number(Deno.env.get('GIORNI_PREAVVISO') ?? '7');
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const EMAIL_MITTENTE = Deno.env.get('EMAIL_MITTENTE');
const CRON_SECRET = Deno.env.get('CRON_SECRET');
const APP_URL = Deno.env.get('APP_URL') ?? '';

type Adempimento = {
  id: number;
  titolo: string;
  categoria: string;
  scadenza: string; // YYYY-MM-DD
  stato: 'da_fare' | 'in_corso' | 'completato';
  assegnato_a: string | null;
};

const STATI: Record<string, string> = { da_fare: 'Da fare', in_corso: 'In corso', completato: 'Completato' };

/** Data di oggi (fuso Europe/Rome) spostata di n giorni, formato YYYY-MM-DD. */
function dataRoma(n = 0): string {
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
  const d = new Date(`${oggi}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const formatData = (iso: string) => iso.split('-').reverse().join('/');

function tabella(righe: Adempimento[]): string {
  return `<table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">
    <tr style="background:#f1f3f5;text-align:left"><th>Scadenza</th><th>Adempimento</th><th>Categoria</th><th>Stato</th></tr>
    ${righe.map((a) => `<tr style="border-top:1px solid #dee2e6">
      <td>${formatData(a.scadenza)}</td><td>${esc(a.titolo)}</td><td>${esc(a.categoria)}</td><td>${STATI[a.stato]}</td>
    </tr>`).join('')}
  </table>`;
}

function corpoEmail(nome: string, scaduti: Adempimento[], inArrivo: Adempimento[]): string {
  return `<div style="font-family:sans-serif;font-size:14px;color:#212529">
    <p>Ciao ${esc(nome)},</p>
    ${scaduti.length ? `<h3 style="color:#c92a2a">Scaduti (${scaduti.length})</h3>${tabella(scaduti)}` : ''}
    ${inArrivo.length ? `<h3>In scadenza nei prossimi ${GIORNI_PREAVVISO} giorni (${inArrivo.length})</h3>${tabella(inArrivo)}` : ''}
    ${APP_URL ? `<p><a href="${esc(APP_URL)}">Apri Adempimenti SC&amp;N</a></p>` : ''}
    <p style="color:#868e96;font-size:12px">Email automatica: puoi disattivare i promemoria dal tuo profilo.</p>
  </div>`;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return json({ errore: 'Non autorizzato' }, 401);
  }
  if (!RESEND_API_KEY || !EMAIL_MITTENTE) {
    return json({ errore: 'RESEND_API_KEY o EMAIL_MITTENTE non configurati' }, 500);
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  const oggi = dataRoma(0);
  const limite = dataRoma(GIORNI_PREAVVISO);

  const [adempimentiRes, utentiRes] = await Promise.all([
    supabase.from('adempimenti')
      .select('id, titolo, categoria, scadenza, stato, assegnato_a')
      .neq('stato', 'completato')
      .lte('scadenza', limite)
      .order('scadenza'),
    supabase.from('profili')
      .select('id, email, nome')
      .eq('attivo', true)
      .eq('ricevi_promemoria', true),
  ]);

  const errore = adempimentiRes.error ?? utentiRes.error;
  if (errore) return json({ errore: errore.message }, 500);

  const adempimenti = adempimentiRes.data as Adempimento[];
  const esiti: { email: string; adempimenti: number; ok: boolean; errore?: string }[] = [];

  for (const utente of utentiRes.data ?? []) {
    const suoi = adempimenti.filter((a) => a.assegnato_a === utente.id || a.assegnato_a === null);
    if (suoi.length === 0) continue;

    const scaduti = suoi.filter((a) => a.scadenza < oggi);
    const inArrivo = suoi.filter((a) => a.scadenza >= oggi);
    const oggetto = scaduti.length
      ? `Adempimenti: ${scaduti.length} scaduti, ${inArrivo.length} in scadenza`
      : `Adempimenti: ${inArrivo.length} in scadenza nei prossimi ${GIORNI_PREAVVISO} giorni`;

    const risposta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: EMAIL_MITTENTE,
        to: [utente.email],
        subject: oggetto,
        html: corpoEmail(utente.nome ?? utente.email, scaduti, inArrivo),
      }),
    });

    esiti.push({
      email: utente.email,
      adempimenti: suoi.length,
      ok: risposta.ok,
      ...(risposta.ok ? {} : { errore: await risposta.text() }),
    });

    // Resend limita le richieste al secondo: piccola pausa tra un invio e l'altro
    await new Promise((r) => setTimeout(r, 600));
  }

  console.log(JSON.stringify({ oggi, limite, esiti }));
  return json({ oggi, limite, inviate: esiti.filter((e) => e.ok).length, esiti });
});
