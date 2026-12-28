-- EAFIT Bike: pedal falso e contas fora do ar nos rankings.
--
-- 1) A tabela rides aceita gravação direta do app (RLS "own all"), então quem
--    chamasse a API gravava 1.000 km em 1 segundo. Agora, para quem grava
--    logado: média de até 22 m/s (79 km/h), dois pedais não ocupam o mesmo
--    horário, data coerente com o início e subida limitada a 1 m por segundo.
--    Depois de salvo, só mudam nome, tipo, quem vê e percurso.
--    A trava de edição é por gatilho, e não por permissão de coluna, porque o
--    app reenvia o pedal com upsert: o reenvio continua passando.
--    A recusa usa 23514, que o app já trata como "servidor não aceitou".
-- 2) Conta desativada, banida ou bloqueada da comunidade sai dos rankings.
-- 3) Desafio por número de pedais só conta pedal com 500 m ou mais.

create or replace function public.rides_validate()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- service_role e SQL direto (correções) não passam pelas regras.
  if auth.uid() is null then return new; end if;

  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.client_id := old.client_id;
    new.ride_date := old.ride_date;
    new.started_at := old.started_at;
    new.duration_s := old.duration_s;
    new.distance_m := old.distance_m;
    new.max_speed_kmh := old.max_speed_kmh;
    new.elev_gain_m := old.elev_gain_m;
    new.created_at := old.created_at;
    return new;
  end if;

  -- Um por vez por pessoa: sem isso, dois envios juntos passariam pela checagem de horário.
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  -- Reenvio do mesmo pedal: segue para o upsert, que cai no ramo UPDATE acima.
  if exists (select 1 from public.rides r where r.user_id = new.user_id and r.client_id = new.client_id) then
    return new;
  end if;

  if new.started_at > now() + interval '1 day'
     or abs(new.ride_date - (new.started_at at time zone 'America/Sao_Paulo')::date) > 1 then
    raise exception 'ride_invalid_date' using errcode = '23514';
  end if;
  if new.distance_m > new.duration_s::bigint * 22 then
    raise exception 'ride_too_fast' using errcode = '23514';
  end if;
  -- duration_s é o tempo em movimento (sem pausas), então o pedal real nunca é
  -- mais curto que isso. Folga de 5 s para arredondamento.
  if exists (
    select 1 from public.rides r
    where r.user_id = new.user_id
      and r.started_at < new.started_at + make_interval(secs => greatest(new.duration_s - 5, new.duration_s / 2.0))
      and new.started_at < r.started_at + make_interval(secs => greatest(r.duration_s - 5, r.duration_s / 2.0))
  ) then
    raise exception 'ride_overlap' using errcode = '23514';
  end if;
  -- Subida: o ruído do GPS pode passar um pouco, então corta em vez de recusar.
  if new.elev_gain_m is not null then
    new.elev_gain_m := least(new.elev_gain_m, new.duration_s + 100);
  end if;
  return new;
end;
$$;

drop trigger if exists rides_validate on public.rides;
create trigger rides_validate
  before insert or update on public.rides
  for each row execute function public.rides_validate();

create or replace function public.ride_ranking_hidden(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select public.is_deactivated(p_user)
      or public.run_comment_blocked(p_user)
      or exists (select 1 from auth.users u where u.id = p_user and u.banned_until > now());
$$;

revoke all on function public.ride_ranking_hidden(uuid) from public, anon, authenticated;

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
           else (count(p.id) filter (where p.distance_m >= 500))::numeric
         end
  from public.rides p
  where p.user_id = p_user and p.ride_date between p_start and p_end;
$$;

create or replace function public.ride_friends_week()
returns table (rw_name text, rw_is_me boolean, rw_meters bigint, rw_minutes bigint)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  monday date := today - ((extract(isodow from today)::int) - 1);
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
    with people as (
      select uid as id
      union
      select case when f.requester_id = uid then f.addressee_id else f.requester_id end
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = uid or f.addressee_id = uid)
    )
    select public.friend_display_name(p.id), p.id = uid,
           coalesce(sum(r.distance_m), 0)::bigint,
           (coalesce(sum(r.duration_s), 0) / 60)::bigint
    from people p
    left join public.rides r on r.user_id = p.id and r.ride_date >= monday and r.ride_date <= today
      and (p.id = uid or r.visibility = 'amigos')
    where p.id = uid
       or (coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = p.id), true)
           and not public.ride_ranking_hidden(p.id))
    group by p.id
    order by 3 desc, 4 desc;
end;
$$;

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
        and (m.user_id = uid or not public.ride_ranking_hidden(m.user_id))
    ),
    ranked as (
      select s.challenge_id, s.user_id, s.val,
             rank() over (partition by s.challenge_id order by s.val desc)::int as rk
      from scores s
    )
    select v.id, v.title, v.description, v.metric, v.goal, v.start_date, v.end_date,
           (select count(*)::int from public.ride_challenge_members m2
             where m2.challenge_id = v.id and (m2.user_id = uid or not public.ride_ranking_hidden(m2.user_id))),
           r.user_id is not null,
           r.val, r.rk
    from vis v
    left join ranked r on r.challenge_id = v.id and r.user_id = uid
    order by (v.end_date >= today) desc, v.end_date, v.created_at;
end;
$$;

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
        and (m.user_id = uid or not public.ride_ranking_hidden(m.user_id))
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
    where u.raw_user_meta_data->>'esporte' = 'ciclismo'
      and (u.banned_until is null or u.banned_until <= now());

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
      where not public.ride_ranking_hidden(m.user_id)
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
