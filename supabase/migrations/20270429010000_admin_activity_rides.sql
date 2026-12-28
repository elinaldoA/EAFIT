-- Painel admin → Análises → Atividades passa a contar os pedais do EAFIT Bike
-- (public.rides). Mesmas funções de 20270425010000_admin_activity_usage.sql, com
-- o tipo 'pedal'. Continua sem percurso, cargas ou anotações.

create or replace function public.admin_usage_status(
  p_days integer default 7,
  p_status text default null,
  p_search text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_days integer := greatest(1, least(coalesce(p_days, 7), 365));
  v_status text := nullif(btrim(p_status), '');
  v_search text := nullif(btrim(p_search), '');
  v_result jsonb;
begin
  if not public.admin_can('users') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if v_status is not null and v_status not in ('ativo', 'parado', 'nunca') then
    raise exception 'invalid_status';
  end if;

  with t as (
    select d.user_id, max(d.day) as last_day, count(*) filter (where d.day > today - v_days) as n
    from public.training_days() d where d.day <= today group by d.user_id
  ),
  r as (
    select x.user_id, max(x.run_date) as last_day, count(*) filter (where x.run_date > today - v_days) as n
    from public.runs x where x.run_date <= today group by x.user_id
  ),
  k as (
    select x.user_id, max(x.walk_date) as last_day, count(*) filter (where x.walk_date > today - v_days) as n
    from public.walks x where x.walk_date <= today group by x.user_id
  ),
  b as (
    select x.user_id, max(x.ride_date) as last_day, count(*) filter (where x.ride_date > today - v_days) as n
    from public.rides x where x.ride_date <= today group by x.user_id
  ),
  s as (
    select a.user_id, max(a.last_seen_at) as last_seen from public.app_sessions a group by a.user_id
  ),
  base as (
    select u.id,
           u.email::text as email,
           coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), u.email::text) as name,
           greatest(t.last_day, r.last_day, k.last_day, b.last_day) as last_activity,
           coalesce(t.n, 0) as workouts,
           coalesce(r.n, 0) as runs,
           coalesce(k.n, 0) as walks,
           coalesce(b.n, 0) as rides,
           s.last_seen,
           u.created_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join t on t.user_id = u.id
    left join r on r.user_id = u.id
    left join k on k.user_id = u.id
    left join b on b.user_id = u.id
    left join s on s.user_id = u.id
    where not coalesce(p.is_admin, false)
  ),
  classified as (
    select a.*,
           case when a.workouts + a.runs + a.walks + a.rides > 0 then 'ativo'
                when a.last_activity is not null then 'parado'
                else 'nunca' end as status
    from base a
  ),
  filtered as (
    select * from classified c
    where (v_status is null or c.status = v_status)
      and (v_search is null or c.email ilike '%' || v_search || '%' or c.name ilike '%' || v_search || '%')
  ),
  page as (
    select * from filtered f
    order by f.last_activity desc nulls last, f.last_seen desc nulls last, f.created_at desc, f.id
    limit greatest(least(coalesce(p_limit, 50), 500), 1)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'total', count(*),
        'ativo', count(*) filter (where status = 'ativo'),
        'parado', count(*) filter (where status = 'parado'),
        'nunca', count(*) filter (where status = 'nunca'),
        'workouts', coalesce(sum(workouts), 0),
        'runs', coalesce(sum(runs), 0),
        'walks', coalesce(sum(walks), 0),
        'rides', coalesce(sum(rides), 0))
      from classified
    ),
    'total', (select count(*) from filtered),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(page) order by page.last_activity desc nulls last, page.last_seen desc nulls last, page.created_at desc, page.id)
      from page
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_usage_status(integer, text, text, integer, integer) from public, anon;
grant execute on function public.admin_usage_status(integer, text, text, integer, integer) to authenticated;

create or replace function public.admin_activity_feed(
  p_days integer default 7,
  p_kind text default null,
  p_search text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_days integer := greatest(1, least(coalesce(p_days, 7), 365));
  v_kind text := nullif(btrim(p_kind), '');
  v_search text := nullif(btrim(p_search), '');
  v_result jsonb;
begin
  if not public.admin_can('users') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if v_kind is not null and v_kind not in ('treino', 'corrida', 'caminhada', 'pedal') then
    raise exception 'invalid_kind';
  end if;

  with activity as (
    select 'treino'::text as kind, w.id, w.user_id,
           coalesce(
             (coalesce(w.started_at, s.first_set_at, w.finished_at) at time zone 'America/Sao_Paulo')::date,
             w.workout_date) as day,
           coalesce(w.started_at, s.first_set_at, w.finished_at) as at,
           w.duration_seconds as duration_s,
           null::integer as distance_m,
           s.sets_done,
           w.day_of_week as label
    from public.workouts w
    left join lateral (
      select min(es.updated_at) as first_set_at, count(*) as sets_done
      from public.exercise_sets es
      where es.workout_id = w.id and es.completed
    ) s on true
    where (v_kind is null or v_kind = 'treino')
      and (w.completed or w.finished_at is not null or s.first_set_at is not null)
    union all
    select 'corrida', r.id, r.user_id, r.run_date, r.started_at, r.duration_s, r.distance_m, null, r.kind
    from public.runs r
    where (v_kind is null or v_kind = 'corrida') and r.run_date > today - v_days
    union all
    select 'caminhada', k.id, k.user_id, k.walk_date, k.created_at, k.duration_s, k.distance_m, null, null
    from public.walks k
    where (v_kind is null or v_kind = 'caminhada') and k.walk_date > today - v_days
    union all
    select 'pedal', p.id, p.user_id, p.ride_date, p.started_at, p.duration_s, p.distance_m, null, p.ride_type
    from public.rides p
    where (v_kind is null or v_kind = 'pedal') and p.ride_date > today - v_days
  ),
  filtered as (
    select a.*,
           u.email::text as email,
           coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), u.email::text) as name
    from activity a
    join auth.users u on u.id = a.user_id
    left join public.profiles p on p.id = a.user_id
    where a.day > today - v_days and a.day <= today
      and not coalesce(p.is_admin, false)
      and (v_search is null or u.email ilike '%' || v_search || '%'
           or coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), '') ilike '%' || v_search || '%')
  ),
  page as (
    select * from filtered f
    order by f.day desc, f.at desc nulls last, f.id
    limit greatest(least(coalesce(p_limit, 50), 500), 1)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(page) - 'at' order by page.day desc, page.at desc nulls last, page.id)
      from page
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_activity_feed(integer, text, text, integer, integer) from public, anon;
grant execute on function public.admin_activity_feed(integer, text, text, integer, integer) to authenticated;
