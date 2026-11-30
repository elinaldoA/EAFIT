-- Minerais e vitaminas por alimento registrado (cálcio, ferro, magnésio, potássio, zinco, fósforo,
-- vitamina C e vitamina A), já na quantidade registrada, vindos da tabela TACO. Um objeto JSON
-- { ca, fe, mg, k, zn, p, c, a } com só o que a tabela traz; null = alimento sem esse dado.
-- Como fibra e sódio, vive na própria linha do diário: exportação e exclusão de conta já a cobrem.
alter table public.nutrition_entries
  add column if not exists micros jsonb
  check (micros is null or (jsonb_typeof(micros) = 'object' and pg_column_size(micros) <= 400));
