-- Suplementos e medicamentos: o que a pessoa toma, em que horários, e o que já
-- tomou em cada dia. Dado de saúde, privado do usuário (lê, grava e apaga só o
-- que é dele). Sem dose-limite nem recomendação: o app só lembra e registra.

create table if not exists public.supplements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  dose text check (dose is null or char_length(dose) <= 60),
  kind text not null default 'suplemento' check (kind in ('suplemento', 'medicamento')),
  times text[] not null default '{}' check (cardinality(times) <= 6),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.supplement_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  supplement_id uuid not null references public.supplements(id) on delete cascade,
  log_date date not null,
  slot text not null check (slot ~ '^[0-2][0-9]:[0-5][0-9]$'),
  taken_at timestamptz not null default now(),
  unique (supplement_id, log_date, slot)
);

create index if not exists supplements_user_idx on public.supplements (user_id);
create index if not exists supplement_logs_user_date_idx on public.supplement_logs (user_id, log_date);

alter table public.supplements enable row level security;
alter table public.supplement_logs enable row level security;

drop policy if exists "own all" on public.supplements;
create policy "own all" on public.supplements
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own all" on public.supplement_logs;
create policy "own all" on public.supplement_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.supplements s where s.id = supplement_id and s.user_id = (select auth.uid()))
  );
