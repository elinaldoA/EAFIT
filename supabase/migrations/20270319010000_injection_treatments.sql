-- Injetável semanal (Mounjaro e semelhantes): o tratamento (qual caneta, dia e
-- horário da aplicação) e cada dose aplicada (data, dose em mg, local, efeitos
-- e nota). Dado de saúde, privado do usuário (lê, grava e apaga só o que é
-- dele). O app só registra e lembra: dose e troca de dose são do médico.

create table if not exists public.injection_treatments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  brand text not null check (brand in ('mounjaro', 'ozempic', 'wegovy', 'outro')),
  weekday smallint not null check (weekday between 0 and 6),
  at_time text not null default '08:00' check (at_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  started_on date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- No máximo um tratamento ativo por pessoa.
create unique index if not exists injection_treatments_one_active
  on public.injection_treatments (user_id) where active;

create table if not exists public.injection_doses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  treatment_id uuid not null references public.injection_treatments(id) on delete cascade,
  dose_date date not null,
  dose_mg numeric(5, 2) not null check (dose_mg between 0.05 and 50),
  site text check (site is null or site in ('abdomen_dir', 'abdomen_esq', 'coxa_dir', 'coxa_esq', 'braco_dir', 'braco_esq')),
  effects text[] not null default '{}' check (cardinality(effects) <= 10),
  note text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (treatment_id, dose_date)
);

create index if not exists injection_doses_user_date_idx
  on public.injection_doses (user_id, dose_date desc);

alter table public.injection_treatments enable row level security;
alter table public.injection_doses enable row level security;

drop policy if exists "own all" on public.injection_treatments;
create policy "own all" on public.injection_treatments
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "own all" on public.injection_doses;
create policy "own all" on public.injection_doses
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.injection_treatments x where x.id = treatment_id and x.user_id = (select auth.uid()))
  );
