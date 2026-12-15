-- =====================================================================
-- Adempimenti SC&N — 0009: titoli delle colonne della dichiarazione IMU
-- Eseguire nel SQL Editor di Supabase DOPO la 0008.
-- ({anno} = anno della scheda, {anno-1} = anno precedente)
-- =====================================================================

update public.colonne_scheda c
set titolo = v.titolo
from public.adempimenti a,
  (values
    ('dich_prec_comuni',   'Dich. IMU relativa al {anno-1} Comune di'),
    ('dich_prec_scadenza', 'Scadenza pres. Dich. IMU relativa al {anno-1}'),
    ('dich_corr_comuni',   'Dich. IMU relativa al {anno} Comune di')
  ) as v(chiave, titolo)
where a.codice = 'imu'
  and c.adempimento_id = a.id
  and c.chiave = v.chiave;
