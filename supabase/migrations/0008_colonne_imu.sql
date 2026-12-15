-- =====================================================================
-- Adempimenti SC&N — 0008: blocchi di colonne e colonne della scheda IMU
-- Eseguire nel SQL Editor di Supabase DOPO la 0007.
--
-- Nuovi attributi di colonne_scheda:
--   * gruppo     : nome del blocco (colonne consecutive con lo stesso gruppo
--                  formano un blocco, separato dagli altri). Nei titoli
--                  {anno}, {anno-1}, {anno+1} diventano l'anno della scheda.
--   * ruolo      : significato speciale di una colonna si_no
--                    no_adempimento -> riga grigia (nessun adempimento quell'anno)
--                    fatto          -> blocco verde chiaro
--                    controllato    -> blocco verde scuro
--   * riporta_da : all'apertura di un nuovo anno la colonna riceve il valore
--                  della colonna indicata, presa dall'anno precedente
--   * copia_da   : pulsante "Copia da …" che riporta il valore della colonna
--                  indicata, nella stessa riga
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1) Nuovi attributi
-- ---------------------------------------------------------------------
alter table public.colonne_scheda
  add column gruppo     text,
  add column ruolo      text check (ruolo in ('no_adempimento', 'fatto', 'controllato')),
  add column riporta_da text check (riporta_da ~ '^[a-z][a-z0-9_]*$'),
  add column copia_da   text check (copia_da ~ '^[a-z][a-z0-9_]*$'),
  add constraint colonne_scheda_ruolo_si_no check (ruolo is null or tipo = 'si_no');


-- ---------------------------------------------------------------------
-- 2) Nuovo anno: riporta i dati indicati da riporta_da, dall'anno
--    precedente più vicino, per i clienti rilevanti nel nuovo anno.
--    Il trigger si chiama "annualita_riporta_dati": scatta DOPO
--    "annualita_copia_rilevanza" (i trigger vanno in ordine alfabetico),
--    quindi la rilevanza del nuovo anno è già stata copiata.
-- ---------------------------------------------------------------------
create function public.riporta_dati_nuovo_anno()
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
  where adempimento_id = new.adempimento_id and anno < new.anno
  order by anno desc
  limit 1;

  if v_origine is null then
    return new;
  end if;

  insert into public.righe_scheda (annualita_id, cliente_id, dati)
  select new.id, r.cliente_id, d.dati
  from public.righe_scheda r
  join public.clienti_annualita ca
    on ca.annualita_id = new.id and ca.cliente_id = r.cliente_id and ca.rilevante
  cross join lateral (
    select jsonb_strip_nulls(jsonb_object_agg(c.chiave, r.dati -> c.riporta_da)) as dati
    from public.colonne_scheda c
    where c.adempimento_id = new.adempimento_id and c.attiva and c.riporta_da is not null
  ) d
  where r.annualita_id = v_origine
    and d.dati is not null
    and d.dati <> '{}'::jsonb
  on conflict (annualita_id, cliente_id) do nothing;

  return new;
end;
$$;

create trigger annualita_riporta_dati
  after insert on public.annualita
  for each row execute function public.riporta_dati_nuovo_anno();


-- ---------------------------------------------------------------------
-- 3) Colonne della scheda IMU
-- ---------------------------------------------------------------------
insert into public.colonne_scheda
  (adempimento_id, ordine, chiave, titolo, tipo, opzioni, gruppo, ruolo, riporta_da, copia_da)
select a.id, v.ordine, v.chiave, v.titolo, v.tipo::public.tipo_colonna, v.opzioni, v.gruppo, v.ruolo, v.riporta_da, v.copia_da
from public.adempimenti a
cross join (values
  ( 10, 'no_imu',                'NO IMU',                                      'si_no',      null::text[], null::text,                    'no_adempimento', null::text,         null::text),

  -- Blocco 1: dichiarazione dell'anno precedente
  (100, 'dich_prec_comuni',      'Dich. IMU {anno-1} comune di',                'testo',      null,         'Dichiarazione IMU {anno-1}',  null,             'dich_corr_comuni', null),
  (110, 'dich_prec_scadenza',    'Scadenza pres. Dich. IMU {anno-1}',           'data',       null,         'Dichiarazione IMU {anno-1}',  null,             null,               null),
  (120, 'dich_prec_modalita',    'Modalità di presentazione',                   'scelta',     array['Telematica', 'PEC'], 'Dichiarazione IMU {anno-1}', null, null,          null),
  (130, 'dich_prec_note',        'Note Dich. IMU',                              'testo',      null,         'Dichiarazione IMU {anno-1}',  null,             'dich_corr_note',   null),
  (140, 'dich_prec_fatto',       'Fatto',                                       'si_no',      null,         'Dichiarazione IMU {anno-1}',  'fatto',          null,               null),
  (150, 'dich_prec_controllato', 'Controllato',                                 'si_no',      null,         'Dichiarazione IMU {anno-1}',  'controllato',    null,               null),

  -- Blocco 2: acconto
  (200, 'acc_incaricato',        'Incaricato acconto',                          'incaricato', null,         'Acconto {anno}',              null,             'acc_incaricato',   null),
  (210, 'acc_comuni',            'Comuni acconto',                              'testo',      null,         'Acconto {anno}',              null,             'acc_comuni',       null),
  (220, 'acc_totale',            'Totale acconto',                              'importo',    null,         'Acconto {anno}',              null,             null,               null),
  (230, 'acc_note',              'Note acconto',                                'testo',      null,         'Acconto {anno}',              null,             null,               null),
  (240, 'acc_versamento',        'Totale versamento',                           'importo',    null,         'Acconto {anno}',              null,             null,               null),
  (250, 'acc_f24_generato',      'Mod. F24 generato',                           'si_no',      null,         'Acconto {anno}',              null,             null,               null),
  (260, 'acc_f24_trasmesso',     'Mod. F24 trasmesso dallo Studio',             'si_no',      null,         'Acconto {anno}',              null,             null,               null),
  (270, 'acc_consegna',          'Data condivisione/Consegna al cliente',       'data',       null,         'Acconto {anno}',              null,             null,               null),
  (280, 'acc_note_f24',          'Note F24 acconto',                            'testo',      null,         'Acconto {anno}',              null,             null,               null),
  (290, 'acc_fatto',             'Fatto',                                       'si_no',      null,         'Acconto {anno}',              'fatto',          null,               null),
  (295, 'acc_controllato',       'Controllato',                                 'si_no',      null,         'Acconto {anno}',              'controllato',    null,               null),

  -- Blocco 3: saldo
  (300, 'sal_incaricato',        'Incaricato saldo',                            'incaricato', null,         'Saldo {anno}',                null,             'sal_incaricato',   'acc_incaricato'),
  (310, 'sal_comuni',            'Comuni saldo',                                'testo',      null,         'Saldo {anno}',                null,             'sal_comuni',       'acc_comuni'),
  (320, 'sal_totale',            'Totale saldo',                                'importo',    null,         'Saldo {anno}',                null,             null,               null),
  (330, 'sal_note',              'Note saldo',                                  'testo',      null,         'Saldo {anno}',                null,             null,               null),
  (340, 'sal_versamento',        'Totale versamento',                           'importo',    null,         'Saldo {anno}',                null,             null,               null),
  (350, 'sal_f24_generato',      'Mod. F24 generato',                           'si_no',      null,         'Saldo {anno}',                null,             null,               null),
  (360, 'sal_f24_trasmesso',     'Mod. F24 trasmesso dallo Studio',             'si_no',      null,         'Saldo {anno}',                null,             null,               null),
  (370, 'sal_consegna',          'Data condivisione/Consegna al cliente',       'data',       null,         'Saldo {anno}',                null,             null,               null),
  (380, 'sal_note_f24',          'Note F24 saldo',                              'testo',      null,         'Saldo {anno}',                null,             null,               null),
  (390, 'sal_fatto',             'Fatto',                                       'si_no',      null,         'Saldo {anno}',                'fatto',          null,               null),
  (395, 'sal_controllato',       'Controllato',                                 'si_no',      null,         'Saldo {anno}',                'controllato',    null,               null),

  -- Blocco 4: dichiarazione dell'anno in corso (passa al blocco 1 dell'anno dopo)
  (400, 'dich_corr_comuni',      'Dich. IMU {anno} comune di',                  'testo',      null,         'Dichiarazione IMU {anno}',    null,             null,               null),
  (410, 'dich_corr_note',        'Note Dich. IMU',                              'testo',      null,         'Dichiarazione IMU {anno}',    null,             null,               null)
) as v(ordine, chiave, titolo, tipo, opzioni, gruppo, ruolo, riporta_da, copia_da)
where a.codice = 'imu';
