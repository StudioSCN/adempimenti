-- =====================================================================
-- Pianificazione giornaliera delle email di promemoria
-- Eseguire UNA volta nel SQL Editor, DOPO aver pubblicato la Edge Function
-- "promemoria-scadenze" e averne impostato i segreti.
--
-- Sostituire i due valori segnaposto qui sotto prima di eseguire.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 1) Segreti nel Vault (non finiscono nel codice né nei log del cron)
select vault.create_secret('https://IL-TUO-PROGETTO.supabase.co', 'project_url');
select vault.create_secret('STESSO-VALORE-DI-CRON_SECRET-DELLA-FUNZIONE', 'cron_secret');

-- 2) Esecuzione dal lunedì al venerdì alle 05:00 UTC (06:00 / 07:00 ora italiana)
select cron.schedule(
  'promemoria-scadenze',
  '0 5 * * 1-5',
  $cron$
    select net.http_post(
      url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
                 || '/functions/v1/promemoria-scadenze',
      headers := jsonb_build_object(
                   'Content-Type',  'application/json',
                   'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
                 ),
      body    := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $cron$
);

-- Utili:
--   select * from cron.job;                                        -- job pianificati
--   select * from cron.job_run_details order by start_time desc;   -- esecuzioni
--   select * from net._http_response order by created desc;        -- risposte HTTP
--   select cron.unschedule('promemoria-scadenze');                 -- disattiva
