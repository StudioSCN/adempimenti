-- =====================================================================
-- Adempimenti SC&N — 0002: clienti, schede adempimento, colori utenti
-- Eseguire nel SQL Editor di Supabase DOPO la 0001.
--
-- Nuovo modello:
--   * clienti              : anagrafica clienti
--   * adempimenti          : un record per scheda (IMU, ...)
--   * clienti_adempimenti  : per ogni cliente, se l'adempimento è rilevante.
--                            Sarà anche la "riga" della scheda adempimento,
--                            a cui aggiungeremo le colonne specifiche.
--   * profili.colore       : colore da tavolozza per ogni utente
--
-- La vecchia tabella "adempimenti" (elenco di scadenze) viene eliminata
-- insieme ai suoi dati di prova.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) Rimozione del vecchio modello "adempimento = singola scadenza"
-- ---------------------------------------------------------------------
drop table if exists public.adempimenti;           -- elimina anche i suoi trigger
drop function if exists public.adempimenti_timbri();
drop type if exists public.stato_adempimento;

-- Le voci di registro del vecchio modello erano solo prove
delete from public.registro_attivita where tabella = 'adempimenti';


-- ---------------------------------------------------------------------
-- 2) Timbri creato/modificato: funzione generica per tutte le tabelle
--    che hanno creato_il, creato_da, modificato_il, modificato_da
-- ---------------------------------------------------------------------
create function public.imposta_timbri()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Operazioni di sistema (SQL Editor, cascate): lascio i valori come sono.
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
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 3) Colore utente (tavolozza fissa, uguale a web/js/costanti.js)
-- ---------------------------------------------------------------------
alter table public.profili
  add column colore text
  check (colore in ('rosso', 'arancione', 'giallo', 'lime', 'verde', 'verde_acqua',
                    'ciano', 'blu', 'indaco', 'viola', 'magenta', 'rosa', 'grigio'));

-- Qualsiasi utente attivo può assegnare il colore a qualsiasi utente.
-- (Funzione dedicata: le policy RLS non possono limitare per colonna.)
create function public.imposta_colore_utente(p_utente uuid, p_colore text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.utente_attivo() then
    raise exception 'Utente non autorizzato' using errcode = '42501';
  end if;

  update public.profili set colore = p_colore where id = p_utente;

  if not found then
    raise exception 'Utente non trovato';
  end if;
end;
$$;

revoke execute on function public.imposta_colore_utente(uuid, text) from public, anon;
grant  execute on function public.imposta_colore_utente(uuid, text) to authenticated;


-- ---------------------------------------------------------------------
-- 4) Clienti
-- ---------------------------------------------------------------------
create type public.tipologia_cliente as enum (
  'persona_fisica',
  'ditta_individuale',
  'libero_professionista',
  'societa_di_persone',
  'societa_di_capitali'
);

create table public.clienti (
  id             bigint generated always as identity primary key,
  codice         text not null unique check (length(trim(codice)) > 0),
  denominazione  text not null check (length(trim(denominazione)) > 0),
  gruppo         text,
  tipologia      public.tipologia_cliente not null,
  attivo         boolean not null default true,

  creato_il      timestamptz not null default now(),
  creato_da      uuid references public.profili (id) on delete set null,
  modificato_il  timestamptz not null default now(),
  modificato_da  uuid references public.profili (id) on delete set null
);


-- ---------------------------------------------------------------------
-- 5) Adempimenti (una scheda ciascuno)
-- ---------------------------------------------------------------------
create table public.adempimenti (
  id             bigint generated always as identity primary key,
  codice         text not null unique check (codice ~ '^[a-z0-9_]+$'),  -- usato nell'indirizzo della scheda
  nome           text not null unique,
  ordine         integer not null default 0,                             -- ordine nel menu e nelle colonne
  attivo         boolean not null default true,

  creato_il      timestamptz not null default now(),
  creato_da      uuid references public.profili (id) on delete set null,
  modificato_il  timestamptz not null default now(),
  modificato_da  uuid references public.profili (id) on delete set null
);

insert into public.adempimenti (codice, nome, ordine) values ('imu', 'IMU', 10);


-- ---------------------------------------------------------------------
-- 6) Rilevanza cliente / adempimento (= riga della scheda)
--    La riga non si cancella mai: togliendo la spunta diventa
--    rilevante = false, così i dati della scheda non vanno persi.
-- ---------------------------------------------------------------------
create table public.clienti_adempimenti (
  id              bigint generated always as identity primary key,
  cliente_id      bigint not null references public.clienti (id) on delete cascade,
  adempimento_id  bigint not null references public.adempimenti (id) on delete cascade,
  rilevante       boolean not null default true,

  creato_il       timestamptz not null default now(),
  creato_da       uuid references public.profili (id) on delete set null,
  modificato_il   timestamptz not null default now(),
  modificato_da   uuid references public.profili (id) on delete set null,

  unique (cliente_id, adempimento_id)
);

create index clienti_adempimenti_scheda_idx
  on public.clienti_adempimenti (adempimento_id) where rilevante;


-- ---------------------------------------------------------------------
-- 7) Trigger: timbri + registro attività
-- ---------------------------------------------------------------------
create trigger clienti_timbri
  before insert or update on public.clienti
  for each row execute function public.imposta_timbri();
create trigger clienti_audit
  after insert or update or delete on public.clienti
  for each row execute function public.registra_attivita();

create trigger adempimenti_timbri
  before insert or update on public.adempimenti
  for each row execute function public.imposta_timbri();
create trigger adempimenti_audit
  after insert or update or delete on public.adempimenti
  for each row execute function public.registra_attivita();

create trigger clienti_adempimenti_timbri
  before insert or update on public.clienti_adempimenti
  for each row execute function public.imposta_timbri();
create trigger clienti_adempimenti_audit
  after insert or update or delete on public.clienti_adempimenti
  for each row execute function public.registra_attivita();


-- ---------------------------------------------------------------------
-- 8) Row Level Security
-- ---------------------------------------------------------------------
alter table public.clienti             enable row level security;
alter table public.adempimenti         enable row level security;
alter table public.clienti_adempimenti enable row level security;

revoke all on public.clienti, public.adempimenti, public.clienti_adempimenti from anon;

-- Clienti: tutti gli utenti attivi leggono, aggiungono e modificano.
-- Niente eliminazione: un cliente cessato si mette "Attivo = No".
create policy "clienti: lettura"
  on public.clienti for select to authenticated
  using (public.utente_attivo());
create policy "clienti: inserimento"
  on public.clienti for insert to authenticated
  with check (public.utente_attivo());
create policy "clienti: modifica"
  on public.clienti for update to authenticated
  using (public.utente_attivo()) with check (public.utente_attivo());
revoke delete, truncate on public.clienti from authenticated;

-- Adempimenti: in sola lettura dall'app (per ora si creano da SQL).
create policy "adempimenti: lettura"
  on public.adempimenti for select to authenticated
  using (public.utente_attivo());
revoke insert, update, delete, truncate on public.adempimenti from authenticated;

-- Rilevanza: lettura, inserimento e modifica (niente eliminazione).
create policy "clienti_adempimenti: lettura"
  on public.clienti_adempimenti for select to authenticated
  using (public.utente_attivo());
create policy "clienti_adempimenti: inserimento"
  on public.clienti_adempimenti for insert to authenticated
  with check (public.utente_attivo());
create policy "clienti_adempimenti: modifica"
  on public.clienti_adempimenti for update to authenticated
  using (public.utente_attivo()) with check (public.utente_attivo());
revoke delete, truncate on public.clienti_adempimenti from authenticated;
