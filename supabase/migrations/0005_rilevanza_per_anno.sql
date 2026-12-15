-- =====================================================================
-- Adempimenti SC&N — 0005: rilevanza per anno e nome utenti
-- Eseguire nel SQL Editor di Supabase DOPO la 0004.
--
--   * clienti_annualita : se un adempimento è rilevante per un cliente in
--                         un certo anno (sostituisce clienti_adempimenti,
--                         che valeva per tutti gli anni). I dati esistenti
--                         vengono copiati in ogni annualità già aperta.
--   * Quando si apre un nuovo anno, la rilevanza viene copiata dall'anno
--     precedente dello stesso adempimento.
--   * imposta_nome_utente(): il nome degli utenti si modifica dall'anagrafica.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) Nome utente modificabile dall'Anagrafica utenti
-- ---------------------------------------------------------------------
create function public.imposta_nome_utente(p_utente uuid, p_nome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.utente_attivo() then
    raise exception 'Utente non autorizzato' using errcode = '42501';
  end if;

  update public.profili set nome = nullif(trim(p_nome), '') where id = p_utente;

  if not found then
    raise exception 'Utente non trovato';
  end if;
end;
$$;

revoke execute on function public.imposta_nome_utente(uuid, text) from public, anon;
grant  execute on function public.imposta_nome_utente(uuid, text) to authenticated;


-- ---------------------------------------------------------------------
-- 2) Rilevanza per annualità
-- ---------------------------------------------------------------------
create table public.clienti_annualita (
  id             bigint generated always as identity primary key,
  annualita_id   bigint not null references public.annualita (id) on delete cascade,
  cliente_id     bigint not null references public.clienti (id) on delete cascade,
  rilevante      boolean not null default true,

  creato_il      timestamptz not null default now(),
  creato_da      uuid references public.profili (id) on delete set null,
  modificato_il  timestamptz not null default now(),
  modificato_da  uuid references public.profili (id) on delete set null,

  unique (annualita_id, cliente_id)
);

create index clienti_annualita_cliente_idx on public.clienti_annualita (cliente_id);

-- Dati esistenti: la vecchia rilevanza vale per ogni anno già aperto
insert into public.clienti_annualita (annualita_id, cliente_id, rilevante, creato_il, creato_da, modificato_il, modificato_da)
select a.id, ca.cliente_id, ca.rilevante, ca.creato_il, ca.creato_da, ca.modificato_il, ca.modificato_da
from public.clienti_adempimenti ca
join public.annualita a on a.adempimento_id = ca.adempimento_id;

drop table public.clienti_adempimenti;

create trigger clienti_annualita_timbri
  before insert or update on public.clienti_annualita
  for each row execute function public.imposta_timbri();
create trigger clienti_annualita_audit
  after insert or update or delete on public.clienti_annualita
  for each row execute function public.registra_attivita();

alter table public.clienti_annualita enable row level security;

create policy "clienti_annualita: lettura"
  on public.clienti_annualita for select to authenticated
  using (public.utente_attivo());
create policy "clienti_annualita: inserimento"
  on public.clienti_annualita for insert to authenticated
  with check (public.utente_attivo());
create policy "clienti_annualita: modifica"
  on public.clienti_annualita for update to authenticated
  using (public.utente_attivo()) with check (public.utente_attivo());

revoke all on public.clienti_annualita from anon;
revoke delete, truncate on public.clienti_annualita from authenticated;
grant select, insert, update on public.clienti_annualita to authenticated;


-- ---------------------------------------------------------------------
-- 3) Nuovo anno: copia la rilevanza dall'anno precedente
--    (se non c'è un anno precedente, da quello successivo più vicino)
-- ---------------------------------------------------------------------
create function public.copia_rilevanza_nuovo_anno()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_origine bigint;
begin
  select id into v_origine
  from public.annualita
  where adempimento_id = new.adempimento_id and id <> new.id
  order by (anno > new.anno), abs(anno - new.anno)
  limit 1;

  if v_origine is not null then
    insert into public.clienti_annualita (annualita_id, cliente_id, rilevante)
    select new.id, cliente_id, true
    from public.clienti_annualita
    where annualita_id = v_origine and rilevante;
  end if;

  return new;
end;
$$;

create trigger annualita_copia_rilevanza
  after insert on public.annualita
  for each row execute function public.copia_rilevanza_nuovo_anno();
