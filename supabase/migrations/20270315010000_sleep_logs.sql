-- Sono e recuperação: horas dormidas e qualidade da noite. Privado do usuário
-- (lê, grava e apaga só o que é dele). Um registro por dia: a data é a do
-- despertar (a noite que terminou naquela manhã).

create table if not exists public.sleep_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sleep_date date not null,
  minutes integer not null check (minutes between 30 and 1080),
  quality smallint check (quality is null or quality between 1 and 5),
  created_at timestamptz not null default now(),
  unique (user_id, sleep_date)
);

alter table public.sleep_logs enable row level security;

drop policy if exists "own all" on public.sleep_logs;
create policy "own all" on public.sleep_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
