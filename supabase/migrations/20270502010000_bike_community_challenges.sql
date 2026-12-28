-- EAFIT Bike: desafios da comunidade, avisos deles e base do e-mail semanal.
--
-- O admin (Conteúdo > Desafios do Bike) cria um desafio com período e meta:
--   km     somar X km no período
--   elev   somar X metros de subida
--   rides  fazer X pedais
-- Mesmo desenho dos desafios do Walk (20270407010000), em tabelas próprias. O
-- ranking mostra só nome e total; as tabelas são fechadas para o app.

create table if not exists public.ride_challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 60),
  description text check (description is null or char_length(description) <= 300),
  metric text not null check (metric in ('km', 'elev', 'rides')),
  goal numeric(10, 1) not null check (goal > 0 and goal <= 10000000),
  start_date date not null,
  end_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_date >= start_date and end_date - start_date <= 92)
);
create index if not exists ride_challenges_dates_idx on public.ride_challenges (end_date desc);

create table if not exists public.ride_challenge_members (
  challenge_id uuid not null references public.ride_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists ride_challenge_members_user_idx on public.ride_challenge_members (user_id);

alter table public.ride_challenges enable row level security;
alter table public.ride_challenge_members enable row level security;

drop policy if exists "ride_challenges_admin" on public.ride_challenges;
create policy "ride_challenges_admin" on public.ride_challenges
  for all using (admin_can('content'::text)) with check (admin_can('content'::text));

drop policy if exists "ride_challenge_members_admin_select" on public.ride_challenge_members;
create policy "ride_challenge_members_admin_select" on public.ride_challenge_members
  for select using (admin_can('content'::text));
drop policy if exists "ride_challenge_members_admin_delete" on public.ride_challenge_members;
create policy "ride_challenge_members_admin_delete" on public.ride_challenge_members
  for delete using (admin_can('content'::text));

-- Quanto a pessoa já fez no período, na unidade do desafio (km, metros de subida ou pedais).
create or replace function public.ride_challenge_value(p_metric text, p_user uuid, p_start date, p_end date)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case p_metric
           when 'km' then coalesce(sum(p.distance_m), 0) / 1000.0
           when 'elev' then coalesce(sum(p.elev_gain_m), 0)::numeric
           else count(p.id)::numeric
         end
  from public.rides p
  where p.user_id = p_user and p.ride_date between p_start and p_end;
$$;

-- Desafios abertos no app: os ativos que ainda não acabaram (ou acabaram há até
-- 30 dias) e todos em que já entrei. Valor e posição só para quem entrou.
create or replace function public.my_ride_challenges()
returns table (
  bch_id uuid, bch_title text, bch_description text, bch_metric text, bch_goal numeric,
  bch_start date, bch_end date, bch_members integer, bch_joined boolean, bch_value numeric, bch_rank integer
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
      from public.ride_challenges c
      where c.active
        and (c.end_date >= today - 30
             or exists (select 1 from public.ride_challenge_members m where m.challenge_id = c.id and m.user_id = uid))
    ),
    mine as (select v.id from vis v join public.ride_challenge_members m on m.challenge_id = v.id and m.user_id = uid),
    scores as (
      select m.challenge_id, m.user_id,
             public.ride_challenge_value(v.metric, m.user_id, v.start_date, v.end_date) as val
      from public.ride_challenge_members m
      join vis v on v.id = m.challenge_id
      where m.challenge_id in (select id from mine)
    ),
    ranked as (
      select s.challenge_id, s.user_id, s.val,
             rank() over (partition by s.challenge_id order by s.val desc)::int as rk
      from scores s
    )
    select v.id, v.title, v.description, v.metric, v.goal, v.start_date, v.end_date,
           (select count(*)::int from public.ride_challenge_members m2 where m2.challenge_id = v.id),
           r.user_id is not null,
           r.val, r.rk
    from vis v
    left join ranked r on r.challenge_id = v.id and r.user_id = uid
    order by (v.end_date >= today) desc, v.end_date, v.created_at;
end;
$$;

create or replace function public.join_ride_challenge(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  c public.ride_challenges;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into c from public.ride_challenges where id = p_id and active;
  if not found then raise exception 'not_found'; end if;
  if c.end_date < today then raise exception 'challenge_ended'; end if;
  if public.run_comment_blocked(uid) then raise exception 'blocked'; end if;
  insert into public.ride_challenge_members (challenge_id, user_id)
  values (p_id, uid)
  on conflict do nothing;
end;
$$;

create or replace function public.leave_ride_challenge(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  delete from public.ride_challenge_members where challenge_id = p_id and user_id = auth.uid();
end;
$$;

-- Ranking do desafio: só para quem entrou. Os 50 primeiros e, se eu estiver
-- fora deles, a minha linha no fim.
create or replace function public.ride_challenge_ranking(p_id uuid)
returns table (bcr_name text, bcr_is_me boolean, bcr_value numeric, bcr_rank integer)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  c public.ride_challenges;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into c from public.ride_challenges where id = p_id and active;
  if not found or not exists (select 1 from public.ride_challenge_members m where m.challenge_id = p_id and m.user_id = uid) then
    raise exception 'not_found';
  end if;
  return query
    with scores as (
      select m.user_id, public.ride_challenge_value(c.metric, m.user_id, c.start_date, c.end_date) as val
      from public.ride_challenge_members m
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

-- Painel: quem entrou e quanto fez (com e-mail, para tirar quem lançou pedal falso).
create or replace function public.admin_ride_challenge_report(p_id uuid)
returns table (abc_user uuid, abc_name text, abc_email text, abc_value numeric, abc_rank integer, abc_joined timestamptz)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  c public.ride_challenges;
begin
  if not admin_can('content'::text) then raise exception 'forbidden'; end if;
  select * into c from public.ride_challenges where id = p_id;
  if not found then raise exception 'not_found'; end if;
  return query
    with scores as (
      select m.user_id, m.joined_at, public.ride_challenge_value(c.metric, m.user_id, c.start_date, c.end_date) as val
      from public.ride_challenge_members m
      where m.challenge_id = p_id
    )
    select s.user_id, public.friend_display_name(s.user_id), u.email::text, s.val,
           rank() over (order by s.val desc)::int, s.joined_at
    from scores s
    join auth.users u on u.id = s.user_id
    order by s.val desc, s.joined_at;
end;
$$;

revoke all on function public.ride_challenge_value(text, uuid, date, date) from public, anon, authenticated;
revoke all on function public.my_ride_challenges() from public, anon;
revoke all on function public.join_ride_challenge(uuid) from public, anon;
revoke all on function public.leave_ride_challenge(uuid) from public, anon;
revoke all on function public.ride_challenge_ranking(uuid) from public, anon;
revoke all on function public.admin_ride_challenge_report(uuid) from public, anon;
grant execute on function public.my_ride_challenges() to authenticated;
grant execute on function public.join_ride_challenge(uuid) to authenticated;
grant execute on function public.leave_ride_challenge(uuid) to authenticated;
grant execute on function public.ride_challenge_ranking(uuid) to authenticated;
grant execute on function public.admin_ride_challenge_report(uuid) to authenticated;

-- Avisos dos desafios ----------------------------------------

alter table public.ride_challenges add column if not exists announced_at timestamptz;
alter table public.ride_challenge_members
  add column if not exists last_rank integer,
  add column if not exists alerted_on date;

create or replace function public.ride_challenge_alerts_collect()
returns table (bca_user uuid, bca_kind text, bca_challenge uuid, bca_title text, bca_rank integer)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  bike_open boolean := exists (
    select 1 from public.app_settings s
    where s.key = 'modules' and coalesce(s.value->'enabled', '[]'::jsonb) ? 'ciclismo'
  );
begin
  -- 1) Desafios novos: um aviso para cada pessoa do Bike.
  return query
    with fresh as (
      update public.ride_challenges c
      set announced_at = now()
      where bike_open and c.active and c.announced_at is null and c.end_date >= today
      returning c.id, c.title
    )
    select u.id, 'new'::text, f.id, f.title, null::integer
    from fresh f
    cross join auth.users u
    where u.raw_user_meta_data->>'esporte' = 'ciclismo';

  -- 2) Ultrapassagens nos desafios em andamento.
  return query
    with running as (
      select c.id, c.title, c.metric, c.start_date, c.end_date
      from public.ride_challenges c
      where c.active and today between c.start_date and c.end_date
    ),
    scores as (
      select m.challenge_id, m.user_id, m.last_rank, m.alerted_on,
             public.ride_challenge_value(r.metric, m.user_id, r.start_date, r.end_date) as val
      from public.ride_challenge_members m
      join running r on r.id = m.challenge_id
    ),
    ranked as (
      select s.*, rank() over (partition by s.challenge_id order by s.val desc)::integer as rk
      from scores s
    ),
    upd as (
      update public.ride_challenge_members m
      set last_rank = r.rk,
          alerted_on = case
            when r.last_rank is not null and r.rk > r.last_rank and r.val > 0 and r.alerted_on is distinct from today
              then today else m.alerted_on end
      from ranked r
      where m.challenge_id = r.challenge_id and m.user_id = r.user_id and m.last_rank is distinct from r.rk
      returning m.challenge_id, m.user_id, r.rk,
                (r.last_rank is not null and r.rk > r.last_rank and r.val > 0 and r.alerted_on is distinct from today) as fire
    )
    select up.user_id, 'pass'::text, up.challenge_id, ru.title, up.rk
    from upd up
    join running ru on ru.id = up.challenge_id
    where up.fire;
end;
$$;

revoke all on function public.ride_challenge_alerts_collect() from public, anon, authenticated;
grant execute on function public.ride_challenge_alerts_collect() to service_role;

-- E-mail semanal ---------------------------------------------

-- Km e pedais da semana passada (segunda a domingo) e km da anterior, só de quem
-- somou 1 km ou mais na semana passada: base do e-mail semanal de quem pedala.
create or replace function public.email_ride_week()
returns table (bw_user uuid, bw_meters bigint, bw_rides bigint, bw_prev_meters bigint)
language sql
stable
security definer
set search_path = public
as $$
  with bounds as (
    select ((now() at time zone 'America/Sao_Paulo')::date
            - ((extract(dow from (now() at time zone 'America/Sao_Paulo')::date)::int + 6) % 7)) as monday
  )
  select p.user_id,
         coalesce(sum(p.distance_m) filter (where p.ride_date >= b.monday - 7), 0)::bigint,
         (count(*) filter (where p.ride_date >= b.monday - 7))::bigint,
         coalesce(sum(p.distance_m) filter (where p.ride_date < b.monday - 7), 0)::bigint
  from public.rides p, bounds b
  where p.ride_date >= b.monday - 14 and p.ride_date < b.monday
  group by p.user_id
  having coalesce(sum(p.distance_m) filter (where p.ride_date >= b.monday - 7), 0) >= 1000;
$$;

revoke execute on function public.email_ride_week() from public, anon, authenticated;
grant execute on function public.email_ride_week() to service_role;
