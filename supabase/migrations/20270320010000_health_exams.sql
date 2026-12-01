-- Exames e composição corporal: um valor por marcador e data (gordura corporal,
-- massa magra, glicemia, colesterol...). Privado do usuário (lê, grava e apaga só
-- o que é dele). Regravar o mesmo marcador no mesmo dia atualiza o valor.

create table if not exists public.health_exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_date date not null,
  marker text not null check (marker in (
    'body_fat', 'lean_mass', 'muscle_mass', 'visceral_fat',
    'glicemia', 'hba1c', 'col_total', 'ldl', 'hdl', 'triglicerides', 'vit_d', 'tsh', 'ferritina'
  )),
  value numeric(8,2) not null check (value > 0 and value <= 100000),
  created_at timestamptz not null default now(),
  unique (user_id, marker, exam_date)
);

create index if not exists health_exams_user_date_idx on public.health_exams (user_id, exam_date desc);

alter table public.health_exams enable row level security;

drop policy if exists "own all" on public.health_exams;
create policy "own all" on public.health_exams
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
