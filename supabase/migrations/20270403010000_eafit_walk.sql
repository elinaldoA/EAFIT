-- EAFIT Walk (módulo de caminhada do app, app-react/src/modules/caminhada):
-- cada caminhada registrada vira uma linha aqui, separada do plano de
-- musculação e das corridas. Privada do usuário: lê, grava e apaga só o que é dele.
--
-- client_id é gerado no aparelho: o reenvio de uma caminhada não duplica
-- (upsert por user_id + client_id). Nenhuma coordenada é guardada.
-- O módulo nasce fechado: app_settings.modules.enabled só ganha 'caminhada'
-- quando o painel admin (ou um update) liberar.

create table if not exists public.walks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 64),
  walk_date date not null,
  duration_s integer not null check (duration_s between 1 and 86400),
  distance_m integer not null default 0 check (distance_m between 0 and 200000),
  steps integer check (steps between 0 and 200000),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create index if not exists walks_user_date_idx on public.walks (user_id, walk_date desc);

alter table public.walks enable row level security;

drop policy if exists "own all" on public.walks;
create policy "own all" on public.walks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.walks to authenticated;
