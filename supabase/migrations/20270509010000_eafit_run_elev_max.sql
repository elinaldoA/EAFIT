-- EAFIT Run: elevação máxima da corrida.
--
-- runs.elev_max_m: maior altitude (m) registrada pelo GPS, já suavizada no
-- aparelho (modules/corrida/elevation.js). null em corrida sem GPS ou sem
-- altitude, e nas corridas anteriores a esta coluna. Aparece na foto
-- compartilhada da corrida. Privado como o resto da linha (política "own all"
-- de public.runs) e apagado junto com a conta (cascade). O app funciona antes
-- desta migration: sem a coluna, a corrida salva sem a elevação máxima.

alter table public.runs
  add column if not exists elev_max_m integer check (elev_max_m is null or elev_max_m between -500 and 9000);
