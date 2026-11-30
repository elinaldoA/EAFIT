-- Jejum intermitente: cada jejum tem início, meta em horas e fim (nulo enquanto
-- está em andamento). Privado do usuário (lê, grava e apaga só o que é dele).
-- No máximo um jejum em andamento por pessoa.

create table if not exists public.fasting_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  target_hours smallint not null check (target_hours between 8 and 48),
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at > started_at)
);

create unique index if not exists fasting_logs_one_active
  on public.fasting_logs (user_id) where ended_at is null;
create index if not exists fasting_logs_user_started_idx
  on public.fasting_logs (user_id, started_at desc);

alter table public.fasting_logs enable row level security;

drop policy if exists "own all" on public.fasting_logs;
create policy "own all" on public.fasting_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
