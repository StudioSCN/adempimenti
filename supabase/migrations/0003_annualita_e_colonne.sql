-- =====================================================================
-- Adempimenti SC&N — 0003: annualità, colonne configurabili, righe scheda
-- Eseguire nel SQL Editor di Supabase DOPO la 0002.
--
--   * annualita       : gli anni di ogni adempimento (le "linguette" in alto nella scheda)
--   * colonne_scheda  : le colonne specifiche di ogni adempimento (titolo, tipo, ordine)
--   * righe_scheda    : i dati di un cliente per un adempimento in un anno
--                       (un campo jsonb "dati": una chiave per colonna)
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) Registro attività: per i campi jsonb "dati" registra quali chiavi
--    sono cambiate (es. "dati.incaricato") invece del solo "dati".
-- ---------------------------------------------------------------------
create or replace function public.registra_attivita()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prima  jsonb;
  v_dopo   jsonb;
  v_campi  text[];
begin
  if tg_op in ('UPDATE', 'DELETE') then v_prima := to_jsonb(old); end if;
  if tg_op in ('INSERT', 'UPDATE') then v_dopo  := to_jsonb(new); end if;

  if tg_op = 'UPDATE' then
    select array_agg(campo order by campo) into v_campi
    from (
      select k as campo
      from jsonb_object_keys(v_dopo) as k
      where k not in ('modificato_il', 'modificato_da', 'dati')
        and (v_dopo -> k) is distinct from (v_prima -> k)
      union all
      select 'dati.' || k
      from jsonb_object_keys(coalesce(v_prima -> 'dati', '{}') || coalesce(v_dopo -> 'dati', '{}')) as k
      where (v_dopo -> 'dati' -> k) is distinct from (v_prima -> 'dati' -> k)
    ) as cambi;

    if v_campi is null then
      return null;  -- nessuna modifica reale: non registro nulla
    end if;
  end if;

  insert into public.registro_attivita
    (utente_id, utente_email, tabella, record_id, azione, dati_prima, dati_dopo, campi_modificati)
  values
    (auth.uid(), auth.jwt() ->> 'email', tg_table_name,
     coalesce(v_dopo ->> 'id', v_prima ->> 'id'), tg_op, v_prima, v_dopo, v_campi);

  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- 2) Annualità
-- ---------------------------------------------------------------------
create table public.annualita (
  id              bigint generated always as identity primary key,
  adempimento_id  bigint not null references public.adempimenti (id) on delete cascade,
  anno            integer not null check (anno between 2000 and 2100),

  creato_il       timestamptz not null default now(),
  creato_da       uuid references public.profili (id) on delete set null,
  modificato_il   timestamptz not null default now(),
  modificato_da   uuid references public.profili (id) on delete set null,

  unique (adempimento_id, anno)
);

insert into public.annualita (adempimento_id, anno)
select id, 2026 from public.adempimenti where codice = 'imu';


-- ---------------------------------------------------------------------
-- 3) Colonne specifiche di ogni adempimento
--    Tipi: testo, numero, importo (euro), data, si_no, scelta (elenco
--    in "opzioni"), incaricato (un utente, mostrato come badge colorato).
--    La "chiave" è il nome del campo dentro righe_scheda.dati:
--    non va cambiata dopo che ci sono dati.
-- ---------------------------------------------------------------------
create type public.tipo_colonna as enum
  ('testo', 'numero', 'importo', 'data', 'si_no', 'scelta', 'incaricato');

create table public.colonne_scheda (
  id              bigint generated always as identity primary key,
  adempimento_id  bigint not null references public.adempimenti (id) on delete cascade,
  chiave          text not null check (chiave ~ '^[a-z][a-z0-9_]*$'),
  titolo          text not null,
  tipo            public.tipo_colonna not null,
  opzioni         text[],
  ordine          integer not null default 0,
  attiva          boolean not null default true,

  creato_il       timestamptz not null default now(),
  creato_da       uuid references public.profili (id) on delete set null,
  modificato_il   timestamptz not null default now(),
  modificato_da   uuid references public.profili (id) on delete set null,

  unique (adempimento_id, chiave),
  check (tipo <> 'scelta' or coalesce(cardinality(opzioni), 0) > 0)
);


-- ---------------------------------------------------------------------
-- 4) Righe delle schede: un cliente, in una annualità
-- ---------------------------------------------------------------------
create table public.righe_scheda (
  id             bigint generated always as identity primary key,
  annualita_id   bigint not null references public.annualita (id) on delete cascade,
  cliente_id     bigint not null references public.clienti (id) on delete cascade,
  dati           jsonb not null default '{}' check (jsonb_typeof(dati) = 'object'),

  creato_il      timestamptz not null default now(),
  creato_da      uuid references public.profili (id) on delete set null,
  modificato_il  timestamptz not null default now(),
  modificato_da  uuid references public.profili (id) on delete set null,

  unique (annualita_id, cliente_id)
);

-- Aggiorna solo le chiavi passate (le altre restano), crea la riga se manca.
-- Un valore null cancella la chiave. Così due utenti che modificano colonne
-- diverse della stessa riga non si sovrascrivono a vicenda.
create function public.aggiorna_riga_scheda(p_annualita_id bigint, p_cliente_id bigint, p_dati jsonb)
returns public.righe_scheda
language sql
security invoker
set search_path = ''
as $$
  insert into public.righe_scheda as r (annualita_id, cliente_id, dati)
  values (p_annualita_id, p_cliente_id, jsonb_strip_nulls(p_dati))
  on conflict (annualita_id, cliente_id)
  do update set dati = jsonb_strip_nulls(r.dati || p_dati)
  returning *;
$$;

revoke execute on function public.aggiorna_riga_scheda(bigint, bigint, jsonb) from public, anon;
grant  execute on function public.aggiorna_riga_scheda(bigint, bigint, jsonb) to authenticated;


-- ---------------------------------------------------------------------
-- 5) Trigger: timbri + registro attività
-- ---------------------------------------------------------------------
create trigger annualita_timbri
  before insert or update on public.annualita
  for each row execute function public.imposta_timbri();
create trigger annualita_audit
  after insert or update or delete on public.annualita
  for each row execute function public.registra_attivita();

create trigger colonne_scheda_timbri
  before insert or update on public.colonne_scheda
  for each row execute function public.imposta_timbri();
create trigger colonne_scheda_audit
  after insert or update or delete on public.colonne_scheda
  for each row execute function public.registra_attivita();

create trigger righe_scheda_timbri
  before insert or update on public.righe_scheda
  for each row execute function public.imposta_timbri();
create trigger righe_scheda_audit
  after insert or update or delete on public.righe_scheda
  for each row execute function public.registra_attivita();


-- ---------------------------------------------------------------------
-- 6) Row Level Security
-- ---------------------------------------------------------------------
alter table public.annualita      enable row level security;
alter table public.colonne_scheda enable row level security;
alter table public.righe_scheda   enable row level security;

revoke all on public.annualita, public.colonne_scheda, public.righe_scheda from anon;

-- Annualità: lettura e aggiunta di nuovi anni dall'app.
create policy "annualita: lettura"
  on public.annualita for select to authenticated
  using (public.utente_attivo());
create policy "annualita: inserimento"
  on public.annualita for insert to authenticated
  with check (public.utente_attivo());
revoke update, delete, truncate on public.annualita from authenticated;

-- Colonne: sola lettura dall'app (si definiscono da SQL).
create policy "colonne_scheda: lettura"
  on public.colonne_scheda for select to authenticated
  using (public.utente_attivo());
revoke insert, update, delete, truncate on public.colonne_scheda from authenticated;

-- Righe: lettura, inserimento, modifica (niente eliminazione).
create policy "righe_scheda: lettura"
  on public.righe_scheda for select to authenticated
  using (public.utente_attivo());
create policy "righe_scheda: inserimento"
  on public.righe_scheda for insert to authenticated
  with check (public.utente_attivo());
create policy "righe_scheda: modifica"
  on public.righe_scheda for update to authenticated
  using (public.utente_attivo()) with check (public.utente_attivo());
revoke delete, truncate on public.righe_scheda from authenticated;
