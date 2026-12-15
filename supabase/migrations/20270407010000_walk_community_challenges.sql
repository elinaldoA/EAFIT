-- EAFIT Walk: desafios da comunidade.
--
-- O admin (Conteúdo > Desafios do Walk) cria um desafio com período e meta:
--   steps  somar X passos no período
--   km     somar X km no período
--   walks  fazer X caminhadas no período
-- Quem usa o app entra com um toque e o progresso sai das próprias caminhadas
-- (public.walks): conta tudo que tem walk_date dentro do período, inclusive o
-- lançado à mão, privado ou feito antes de entrar no desafio.
-- O ranking mostra só nome (apelido ou primeiro nome) e total — nunca a caminhada.
-- Entrar é a autorização para aparecer no ranking; sair tira a pessoa na hora.
--
-- Mesmo desenho dos desafios do Run (20270301010000), em tabelas próprias para
-- não misturar os dois módulos. As tabelas são fechadas para o app: tudo passa
-- pelas funções abaixo (security definer). O painel lê e escreve pelas policies
-- admin_can('content').

create table if not exists public.walk_challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 60),
  description text check (description is null or char_length(description) <= 300),
  metric text not null check (metric in ('steps', 'km', 'walks')),
  goal numeric(10, 1) not null check (goal > 0 and goal <= 10000000),
  start_date date not null,
  end_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 92)
);
create index if not exists walk_challenges_dates_idx on public.walk_challenges (end_date desc);

create table if not exists public.walk_challenge_members (
  challenge_id uuid not null references public.walk_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists walk_challenge_members_user_idx on public.walk_challenge_members (user_id);

alter table public.walk_challenges enable row level security;
alter table public.walk_challenge_members enable row level security;

drop policy if exists "walk_challenges_admin" on public.walk_challenges;
create policy "walk_challenges_admin" on public.walk_challenges
  for all using (admin_can('content'::text)) with check (admin_can('content'::text));

drop policy if exists "walk_challenge_members_admin_select" on public.walk_challenge_members;
create policy "walk_challenge_members_admin_select" on public.walk_challenge_members
  for select using (admin_can('content'::text));
drop policy if exists "walk_challenge_members_admin_delete" on public.walk_challenge_members;
create policy "walk_challenge_members_admin_delete" on public.walk_challenge_members
  for delete using (admin_can('content'::text));

-- Quanto a pessoa já fez no período, na unidade do desafio (passos, km ou caminhadas).
create or replace function public.walk_challenge_value(p_metric text, p_user uuid, p_start date, p_end date)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case p_metric
           when 'steps' then coalesce(sum(w.steps), 0)::numeric
           when 'km' then coalesce(sum(w.distance_m), 0) / 1000.0
           else count(w.id)::numeric
         end
  from public.walks w
  where w.user_id = p_user and w.walk_date between p_start and p_end;
$$;

-- Desafios abertos no app: os ativos que ainda não acabaram (ou acabaram há até
-- 30 dias) e todos em que já entrei. Valor e posição só para quem entrou.
create or replace function public.my_walk_challenges()
returns table (
  wch_id uuid, wch_title text, wch_description text, wch_metric text, wch_goal numeric,
  wch_start date, wch_end date, wch_members integer, wch_joined boolean, wch_value numeric, wch_rank integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
    with vis as (
      select c.*
      from public.walk_challenges c
      where c.active
        and (c.end_date >= today - 30
             or exists (select 1 from public.walk_challenge_members m where m.challenge_id = c.id and m.user_id = uid))
    ),
    mine as (select v.id from vis v join public.walk_challenge_members m on m.challenge_id = v.id and m.user_id = uid),
    scores as (
      select m.challenge_id, m.user_id,
             public.walk_challenge_value(v.metric, m.user_id, v.start_date, v.end_date) as val
      from public.walk_challenge_members m
      join vis v on v.id = m.challenge_id
      where m.challenge_id in (select id from mine)
    ),
    ranked as (
      select s.challenge_id, s.user_id, s.val,
             rank() over (partition by s.challenge_id order by s.val desc)::int as rk
      from scores s
    )
    select v.id, v.title, v.description, v.metric, v.goal, v.start_date, v.end_date,
           (select count(*)::int from public.walk_challenge_members m2 where m2.challenge_id = v.id),
           r.user_id is not null,
           r.val, r.rk
    from vis v
    left join ranked r on r.challenge_id = v.id and r.user_id = uid
    order by (v.end_date >= today) desc, v.end_date, v.created_at;
end;
$$;

create or replace function public.join_walk_challenge(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  c public.walk_challenges;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into c from public.walk_challenges where id = p_id and active;
  if not found then raise exception 'not_found'; end if;
  if c.end_date < today then raise exception 'challenge_ended'; end if;
  if public.run_comment_blocked(uid) then raise exception 'blocked'; end if;
  insert into public.walk_challenge_members (challenge_id, user_id)
  values (p_id, uid)
  on conflict do nothing;
end;
$$;

create or replace function public.leave_walk_challenge(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  delete from public.walk_challenge_members where challenge_id = p_id and user_id = auth.uid();
end;
$$;

-- Ranking do desafio: só para quem entrou. Os 50 primeiros e, se eu estiver
-- fora deles, a minha linha no fim.
create or replace function public.walk_challenge_ranking(p_id uuid)
returns table (wcr_name text, wcr_is_me boolean, wcr_value numeric, wcr_rank integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  c public.walk_challenges;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into c from public.walk_challenges where id = p_id and active;
  if not found or not exists (select 1 from public.walk_challenge_members m where m.challenge_id = p_id and m.user_id = uid) then
    raise exception 'not_found';
  end if;
  return query
    with scores as (
      select m.user_id, public.walk_challenge_value(c.metric, m.user_id, c.start_date, c.end_date) as val
      from public.walk_challenge_members m
      where m.challenge_id = p_id
    ),
    ranked as (
      select s.user_id, s.val, rank() over (order by s.val desc)::int as rk,
             row_number() over (order by s.val desc, public.friend_display_name(s.user_id))::int as pos
      from scores s
    )
    select public.friend_display_name(r.user_id), r.user_id = uid, r.val, r.rk
    from ranked r
    where r.pos <= 50 or r.user_id = uid
    order by r.pos;
end;
$$;

-- Painel: quem entrou e quanto fez (com e-mail, para tirar quem lançou caminhada falsa).
create or replace function public.admin_walk_challenge_report(p_id uuid)
returns table (awc_user uuid, awc_name text, awc_email text, awc_value numeric, awc_rank integer, awc_joined timestamptz)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  c public.walk_challenges;
begin
  if not admin_can('content'::text) then raise exception 'forbidden'; end if;
  select * into c from public.walk_challenges where id = p_id;
  if not found then raise exception 'not_found'; end if;
  return query
    with scores as (
      select m.user_id, m.joined_at, public.walk_challenge_value(c.metric, m.user_id, c.start_date, c.end_date) as val
      from public.walk_challenge_members m
      where m.challenge_id = p_id
    )
    select s.user_id, public.friend_display_name(s.user_id), u.email::text, s.val,
           rank() over (order by s.val desc)::int, s.joined_at
    from scores s
    join auth.users u on u.id = s.user_id
    order by s.val desc, s.joined_at;
end;
$$;

revoke all on function public.walk_challenge_value(text, uuid, date, date) from public, anon, authenticated;
revoke all on function public.my_walk_challenges() from public, anon;
revoke all on function public.join_walk_challenge(uuid) from public, anon;
revoke all on function public.leave_walk_challenge(uuid) from public, anon;
revoke all on function public.walk_challenge_ranking(uuid) from public, anon;
revoke all on function public.admin_walk_challenge_report(uuid) from public, anon;
grant execute on function public.my_walk_challenges() to authenticated;
grant execute on function public.join_walk_challenge(uuid) to authenticated;
grant execute on function public.leave_walk_challenge(uuid) to authenticated;
grant execute on function public.walk_challenge_ranking(uuid) to authenticated;
grant execute on function public.admin_walk_challenge_report(uuid) to authenticated;
