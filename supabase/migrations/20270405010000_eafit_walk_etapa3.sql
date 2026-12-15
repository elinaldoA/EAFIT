-- EAFIT Walk, etapa 3: percurso de cada caminhada (app-react/src/modules/caminhada).
-- Mesmo formato do EAFIT Run (runs.route): trechos de pontos [lat, lon] em inteiros de
-- 1e-5 grau, gravado sem os primeiros e os últimos 200 m e sem as zonas de privacidade
-- (corrida/route.js). Privado como o resto da linha (política "own all" de public.walks)
-- e apagado junto com a conta (cascade).

alter table public.walks
  add column if not exists route jsonb not null default '[]'::jsonb;

alter table public.walks drop constraint if exists walks_route_shape;
alter table public.walks add constraint walks_route_shape
  check (jsonb_typeof(route) = 'array' and jsonb_array_length(route) <= 200 and octet_length(route::text) <= 400000);
