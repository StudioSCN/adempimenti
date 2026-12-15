-- =====================================================================
-- Adempimenti SC&N — schema iniziale
-- Eseguire una sola volta nel SQL Editor di Supabase (o con la CLI).
--
-- Contenuto:
--   * profili             : un profilo per ogni utente di Supabase Auth
--   * adempimenti         : le scadenze da gestire
--   * registro_attivita   : storico immutabile di chi ha fatto cosa
--   * trigger di audit, timbri creato/modificato, RLS
-- =====================================================================


-- ---------------------------------------------------------------------
-- Profili utente
-- ---------------------------------------------------------------------
create table public.profili (
  id                 uuid primary key references auth.users (id) on delete cascade,
  email              text not null,
  nome               text,
  attivo             boolean not null default true,   -- false = utente disabilitato
  ricevi_promemoria  boolean not null default true,   -- riceve le email di promemoria
  creato_il          timestamptz not null default now()
);

comment on table public.profili is 'Un profilo per ogni utente di Supabase Auth, creato in automatico.';

-- Crea il profilo quando un utente viene invitato/registrato in Supabase Auth
create function public.crea_profilo_nuovo_utente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profili (id, email, nome)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger su_nuovo_utente_auth
  after insert on auth.users
  for each row execute function public.crea_profilo_nuovo_utente();


-- L'utente corrente esiste ed è attivo? (usata dalle policy RLS)
create function public.utente_attivo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profili
    where id = (select auth.uid()) and attivo
  );
$$;

revoke execute on function public.utente_attivo() from public, anon;
grant  execute on function public.utente_attivo() to authenticated;


-- ---------------------------------------------------------------------
-- Adempimenti
-- ---------------------------------------------------------------------
create type public.stato_adempimento as enum ('da_fare', 'in_corso', 'completato');

create table public.adempimenti (
  id              bigint generated always as identity primary key,
  titolo          text not null check (length(trim(titolo)) > 0),
  descrizione     text,
  categoria       text not null default 'Fiscale',
  scadenza        date not null,
  stato           public.stato_adempimento not null default 'da_fare',
  assegnato_a     uuid references public.profili (id) on delete set null,

  -- Valorizzati dal trigger: il client non può falsificarli
  completato_il   timestamptz,
  completato_da   uuid references public.profili (id) on delete set null,
  creato_il       timestamptz not null default now(),
  creato_da       uuid references public.profili (id) on delete set null,
  modificato_il   timestamptz not null default now(),
  modificato_da   uuid references public.profili (id) on delete set null
);

create index adempimenti_scadenza_aperti_idx on public.adempimenti (scadenza) where stato <> 'completato';
create index adempimenti_assegnato_a_idx     on public.adempimenti (assegnato_a);

-- Timbri automatici di creazione / modifica / completamento
create function public.adempimenti_timbri()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Operazioni di sistema (SQL Editor, service role, cascate da eliminazione
  -- utente): nessun utente loggato, lascio i valori come sono.
  -- Restano comunque tracciate nel registro attività come "Sistema".
  if tg_op = 'UPDATE' and auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.creato_il := now();
    new.creato_da := auth.uid();
  else
    new.creato_il := old.creato_il;
    new.creato_da := old.creato_da;
  end if;

  new.modificato_il := now();
  new.modificato_da := auth.uid();

  if new.stato = 'completato' then
    if tg_op = 'INSERT' or old.stato is distinct from 'completato' then
      new.completato_il := now();
      new.completato_da := auth.uid();
    else
      new.completato_il := old.completato_il;
      new.completato_da := old.completato_da;
    end if;
  else
    new.completato_il := null;
    new.completato_da := null;
  end if;

  return new;
end;
$$;

create trigger adempimenti_timbri
  before insert or update on public.adempimenti
  for each row execute function public.adempimenti_timbri();


-- ---------------------------------------------------------------------
-- Registro attività (audit log)
-- Scritto solo dai trigger; dal client è in sola lettura.
-- utente_id non ha foreign key, così lo storico resta anche se l'utente
-- viene eliminato; utente_email è una copia al momento dell'azione.
-- ---------------------------------------------------------------------
create table public.registro_attivita (
  id                bigint generated always as identity primary key,
  eseguito_il       timestamptz not null default now(),
  utente_id         uuid,
  utente_email      text,
  tabella           text not null,
  record_id         text not null,
  azione            text not null check (azione in ('INSERT', 'UPDATE', 'DELETE')),
  dati_prima        jsonb,
  dati_dopo         jsonb,
  campi_modificati  text[]
);

create index registro_attivita_record_idx on public.registro_attivita (tabella, record_id, eseguito_il desc);
create index registro_attivita_data_idx   on public.registro_attivita (eseguito_il desc);

create function public.registra_attivita()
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
    select array_agg(k order by k) into v_campi
    from jsonb_object_keys(v_dopo) as k
    where k not in ('modificato_il', 'modificato_da')
      and (v_dopo -> k) is distinct from (v_prima -> k);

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

create trigger adempimenti_audit
  after insert or update or delete on public.adempimenti
  for each row execute function public.registra_attivita();

create trigger profili_audit
  after update or delete on public.profili
  for each row execute function public.registra_attivita();


-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profili           enable row level security;
alter table public.adempimenti       enable row level security;
alter table public.registro_attivita enable row level security;

-- Nessun accesso per utenti non autenticati
revoke all on public.profili, public.adempimenti, public.registro_attivita from anon;

-- Profili: tutti gli utenti attivi vedono gli altri; ognuno modifica
-- solo il proprio nome e la preferenza promemoria.
create policy "profili: lettura utenti attivi"
  on public.profili for select to authenticated
  using (public.utente_attivo());

create policy "profili: modifica del proprio profilo"
  on public.profili for update to authenticated
  using (id = (select auth.uid()) and public.utente_attivo())
  with check (id = (select auth.uid()));

revoke insert, update, delete, truncate on public.profili from authenticated;
grant update (nome, ricevi_promemoria) on public.profili to authenticated;

-- Adempimenti: base condivisa, tutti gli utenti attivi possono tutto
-- (ogni operazione finisce nel registro attività).
create policy "adempimenti: lettura"
  on public.adempimenti for select to authenticated
  using (public.utente_attivo());

create policy "adempimenti: inserimento"
  on public.adempimenti for insert to authenticated
  with check (public.utente_attivo());

create policy "adempimenti: modifica"
  on public.adempimenti for update to authenticated
  using (public.utente_attivo())
  with check (public.utente_attivo());

create policy "adempimenti: eliminazione"
  on public.adempimenti for delete to authenticated
  using (public.utente_attivo());

-- Registro: sola lettura, nessuno può modificarlo o cancellarlo dal client.
create policy "registro: lettura"
  on public.registro_attivita for select to authenticated
  using (public.utente_attivo());

revoke insert, update, delete, truncate on public.registro_attivita from authenticated;
