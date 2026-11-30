-- Respiração e relaxamento: cada sessão guiada concluída (ou encerrada depois de
-- algum tempo) guarda a data, a técnica e quantos segundos durou. Privado do
-- usuário (lê, grava e apaga só o que é dele).

create table if not exists public.breathing_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_date date not null,
  technique text not null check (technique in ('478', 'box', 'coerente', 'relax')),
  seconds integer not null check (seconds between 20 and 3600),
  created_at timestamptz not null default now()
);

create index if not exists breathing_sessions_user_date_idx
  on public.breathing_sessions (user_id, session_date desc);

alter table public.breathing_sessions enable row level security;

drop policy if exists "own all" on public.breathing_sessions;
create policy "own all" on public.breathing_sessions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
