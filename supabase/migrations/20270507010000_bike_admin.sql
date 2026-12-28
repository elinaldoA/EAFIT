-- EAFIT Bike no painel admin: antes, quem só pedalava aparecia como "nenhum".
--
--  * admin_module_stats(): linha 'ciclismo' com os números de public.rides;
--  * admin_module_usage_summary() e admin_module_users(): o uso inclui os pedais
--    (só Bike, filtro 'ciclismo') e o teste fechado do Bike ('beta_bike');
--  * admin_set_module_beta(): aceita o módulo 'ciclismo';
--  * admin_list_users_page(): filtro 'uso_ciclismo'.
--
-- Mesmas funções de 20270406010000 e 20270410010000, só com o Bike a mais.

-- ---- estatísticas por módulo -------------------------------------------------
create or replace function public.admin_module_stats()
returns table (ms_module text, ms_users bigint, ms_new30 bigint, ms_program bigint, ms_runners30 bigint, ms_runs30 bigint, ms_km30 numeric)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_admin() then raise exception 'not_authorized'; end if;

  return query
    with u as (
      select x.id,
             public.user_sport(x.raw_user_meta_data) as module,
             (x.created_at at time zone 'America/Sao_Paulo')::date as joined,
             coalesce(x.raw_user_meta_data->>'runGoal', '') <> '' as has_program
      from auth.users x
      left join public.profiles p on p.id = x.id
      where not coalesce(p.is_admin, false)
    ),
    r as (
      select 'corrida'::text as module, r.user_id, count(*) as n, sum(r.distance_m) as meters
      from public.runs r
      where r.run_date > today - 30
      group by r.user_id
      union all
      select 'caminhada'::text, w.user_id, count(*), sum(w.distance_m)
      from public.walks w
      where w.walk_date > today - 30
      group by w.user_id
      union all
      select 'ciclismo'::text, p.user_id, count(*), sum(p.distance_m)
      from public.rides p
      where p.ride_date > today - 30
      group by p.user_id
    )
    select u.module,
           count(distinct u.id)::bigint,
           count(distinct u.id) filter (where u.joined > today - 30)::bigint,
           count(distinct u.id) filter (where u.has_program)::bigint,
           count(distinct r.user_id)::bigint,
           coalesce(sum(r.n), 0)::bigint,
           round(coalesce(sum(r.meters), 0) / 1000.0, 1)
    from u left join r on r.user_id = u.id
      and r.module = case when u.module in ('caminhada', 'ciclismo') then u.module else 'corrida' end
    group by u.module;
end;
$$;

-- ---- uso por módulo ------------------------------------------------------------
drop function if exists public.admin_module_usage_summary();
create function public.admin_module_usage_summary()
returns table (mu_total bigint, mu_only_strength bigint, mu_only_run bigint, mu_both bigint, mu_none bigint,
               mu_declared_run bigint, mu_beta bigint, mu_waitlist bigint,
               mu_only_walk bigint, mu_declared_walk bigint, mu_beta_walk bigint,
               mu_only_bike bigint, mu_declared_bike bigint, mu_beta_bike bigint)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then raise exception 'not_authorized'; end if;

  return query
    with t as (select distinct d.user_id from public.training_days() d),
         r as (select distinct x.user_id from public.runs x),
         k as (select distinct x.user_id from public.walks x),
         bk as (select distinct x.user_id from public.rides x),
         w as (
           select distinct u.id from auth.users u
           join public.run_waitlist l on l.user_id = u.id or l.email = lower(u.email)
         ),
         b as (
           select x.id,
                  (t.user_id is not null) as has_t,
                  (r.user_id is not null) as has_r,
                  (k.user_id is not null) as has_k,
                  (bk.user_id is not null) as has_b,
                  (x.raw_user_meta_data->>'esporte' = 'ciclismo') as decl_bike,
                  coalesce((x.raw_app_meta_data->'beta_modules') ? 'ciclismo', false) as beta_bike,
                  (x.raw_user_meta_data->>'esporte' = 'corrida') as decl_run,
                  (x.raw_user_meta_data->>'esporte' = 'caminhada') as decl_walk,
                  coalesce((x.raw_app_meta_data->'beta_modules') ? 'corrida', false) as beta,
                  coalesce((x.raw_app_meta_data->'beta_modules') ? 'caminhada', false) as beta_walk,
                  (w.id is not null) as wait
           from auth.users x
           left join public.profiles p on p.id = x.id
           left join t on t.user_id = x.id
           left join r on r.user_id = x.id
           left join k on k.user_id = x.id
           left join bk on bk.user_id = x.id
           left join w on w.id = x.id
           where not coalesce(p.is_admin, false)
         ),
         c as (select b.*, (b.has_t::int + b.has_r::int + b.has_k::int + b.has_b::int) as used from b)
    select count(*)::bigint,
           count(*) filter (where has_t and used = 1)::bigint,
           count(*) filter (where has_r and used = 1)::bigint,
           count(*) filter (where used >= 2)::bigint,
           count(*) filter (where used = 0)::bigint,
           count(*) filter (where decl_run)::bigint,
           count(*) filter (where beta)::bigint,
           count(*) filter (where wait)::bigint,
           count(*) filter (where has_k and used = 1)::bigint,
           count(*) filter (where decl_walk)::bigint,
           count(*) filter (where beta_walk)::bigint,
           count(*) filter (where has_b and used = 1)::bigint,
           count(*) filter (where decl_bike)::bigint,
           count(*) filter (where beta_bike)::bigint
    from c;
end;
$$;

revoke all on function public.admin_module_usage_summary() from public, anon;
grant execute on function public.admin_module_usage_summary() to authenticated;

drop function if exists public.admin_module_users(text, text, integer, integer);
create function public.admin_module_users(p_filter text default null, p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (mu_id uuid, mu_email text, mu_name text, mu_declared text, mu_usage text, mu_beta boolean, mu_waitlist boolean,
               mu_train_30d bigint, mu_last_train date, mu_runs_30d bigint, mu_last_run date, mu_created_at timestamptz, mu_total bigint,
               mu_walks_30d bigint, mu_last_walk date, mu_beta_walk boolean,
               mu_rides_30d bigint, mu_last_ride date, mu_beta_bike boolean)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_filter text := nullif(btrim(p_filter), '');
  v_search text := nullif(btrim(p_search), '');
begin
  if not public.is_admin() then raise exception 'not_authorized'; end if;
  if v_filter is not null and v_filter not in ('musculacao', 'corrida', 'caminhada', 'ciclismo', 'ambos', 'nenhum', 'beta', 'beta_walk', 'beta_bike', 'waitlist') then
    raise exception 'invalid_filter';
  end if;

  return query
    with t as (
      select d.user_id, max(d.day) as last_day, count(*) filter (where d.day > today - 30) as d30
      from public.training_days() d group by d.user_id
    ),
    r as (
      select x.user_id, max(x.run_date) as last_day, count(*) filter (where x.run_date > today - 30) as d30
      from public.runs x group by x.user_id
    ),
    k as (
      select x.user_id, max(x.walk_date) as last_day, count(*) filter (where x.walk_date > today - 30) as d30
      from public.walks x group by x.user_id
    ),
    bk as (
      select x.user_id, max(x.ride_date) as last_day, count(*) filter (where x.ride_date > today - 30) as d30
      from public.rides x group by x.user_id
    ),
    base as (
      select x.id,
             x.email::text as email,
             coalesce(nullif(btrim(x.raw_user_meta_data->>'nome'), ''), nullif(btrim(x.raw_user_meta_data->>'apelido'), ''), x.email::text) as name,
             public.user_sport(x.raw_user_meta_data) as declared,
             case when (t.user_id is not null)::int + (r.user_id is not null)::int + (k.user_id is not null)::int
                       + (bk.user_id is not null)::int >= 2 then 'ambos'
                  when t.user_id is not null then 'musculacao'
                  when r.user_id is not null then 'corrida'
                  when k.user_id is not null then 'caminhada'
                  when bk.user_id is not null then 'ciclismo'
                  else 'nenhum' end as usage,
             coalesce((x.raw_app_meta_data->'beta_modules') ? 'corrida', false) as beta,
             coalesce((x.raw_app_meta_data->'beta_modules') ? 'caminhada', false) as beta_walk,
             exists (select 1 from public.run_waitlist l where l.user_id = x.id or l.email = lower(x.email)) as wait,
             coalesce(t.d30, 0)::bigint as train30, t.last_day as last_train,
             coalesce(r.d30, 0)::bigint as runs30, r.last_day as last_run,
             coalesce(k.d30, 0)::bigint as walks30, k.last_day as last_walk,
             coalesce(bk.d30, 0)::bigint as rides30, bk.last_day as last_ride,
             coalesce((x.raw_app_meta_data->'beta_modules') ? 'ciclismo', false) as beta_bike,
             x.created_at
      from auth.users x
      left join public.profiles p on p.id = x.id
      left join t on t.user_id = x.id
      left join r on r.user_id = x.id
      left join k on k.user_id = x.id
      left join bk on bk.user_id = x.id
      where not coalesce(p.is_admin, false)
    ),
    filtered as (
      select * from base b
      where (v_filter is null
             or (v_filter in ('musculacao', 'corrida', 'caminhada', 'ciclismo', 'ambos', 'nenhum') and b.usage = v_filter)
             or (v_filter = 'beta' and b.beta)
             or (v_filter = 'beta_walk' and b.beta_walk)
             or (v_filter = 'beta_bike' and b.beta_bike)
             or (v_filter = 'waitlist' and b.wait))
        and (v_search is null or b.email ilike '%' || v_search || '%' or b.name ilike '%' || v_search || '%')
    )
    select f.id, f.email, f.name, f.declared, f.usage, f.beta, f.wait,
           f.train30, f.last_train, f.runs30, f.last_run, f.created_at,
           count(*) over ()::bigint,
           f.walks30, f.last_walk, f.beta_walk,
           f.rides30, f.last_ride, f.beta_bike
    from filtered f
    order by f.created_at desc
    limit greatest(least(coalesce(p_limit, 50), 500), 1)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.admin_module_users(text, text, integer, integer) from public, anon;
grant execute on function public.admin_module_users(text, text, integer, integer) to authenticated;

-- ---- liberar o Walk para contas escolhidas -----------------------------------------
create or replace function public.admin_set_module_beta(p_user uuid, p_module text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  current_list jsonb;
  next_list jsonb;
begin
  if not public.is_admin() then raise exception 'not_authorized'; end if;
  if p_module not in ('corrida', 'caminhada', 'ciclismo') then raise exception 'invalid_module'; end if;

  select coalesce(u.raw_app_meta_data->'beta_modules', '[]'::jsonb) into current_list
  from auth.users u where u.id = p_user;
  if not found then raise exception 'not_found'; end if;
  if jsonb_typeof(current_list) <> 'array' then current_list := '[]'::jsonb; end if;

  select coalesce(jsonb_agg(distinct s.v), '[]'::jsonb) into next_list
  from (
    select x.v from jsonb_array_elements_text(current_list) x(v) where x.v <> p_module
    union
    select p_module where p_on
  ) s;

  update auth.users
  set raw_app_meta_data = jsonb_set(coalesce(raw_app_meta_data, '{}'::jsonb), '{beta_modules}', next_list)
  where id = p_user;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_user, case when p_on then 'module_beta_on' else 'module_beta_off' end,
          jsonb_build_object('module', p_module));
end;
$$;

-- ---- lista de usuários ---------------------------------------------------------
create or replace function public.admin_list_users_page(search text DEFAULT NULL::text, status_filter text DEFAULT NULL::text, page_size integer DEFAULT 50, page_offset integer DEFAULT 0, sort_by text DEFAULT 'created_desc'::text, nivel_filter text DEFAULT NULL::text, meta_filter text DEFAULT NULL::text, country_filter text DEFAULT NULL::text, state_filter text DEFAULT NULL::text, city_filter text DEFAULT NULL::text, module_filter text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, email_confirmed_at timestamp with time zone, banned_until timestamp with time zone, is_admin boolean, nome text, sobrenome text, apelido text, peso_alvo text, nivel text, meta text, last_training date, trainings_30d bigint, plan_end_date date, total_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_admin() then
    raise exception 'not_authorized';
  end if;

  return query
    with agg as (
      select t.user_id as uid, max(t.day) as last_day,
             count(*) filter (where t.day > today - 30) as t30
      from public.training_days() t
      group by t.user_id
    ),
    base as (
      select u.id, u.email::text as email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
             u.banned_until, coalesce(p.is_admin, false) as is_admin,
             u.raw_user_meta_data->>'nome' as nome,
             u.raw_user_meta_data->>'sobrenome' as sobrenome,
             u.raw_user_meta_data->>'apelido' as apelido,
             u.raw_user_meta_data->>'pesoAlvo' as peso_alvo,
             u.raw_user_meta_data->>'nivel' as nivel,
             u.raw_user_meta_data->>'meta' as meta,
             a.last_day as last_training,
             coalesce(a.t30, 0)::bigint as trainings_30d,
             (select wp.end_date from public.workout_plans wp where wp.user_id = u.id and wp.is_active limit 1) as plan_end_date
      from auth.users u
      left join public.profiles p on p.id = u.id
      left join agg a on a.uid = u.id
      where (search is null or search = ''
             or u.email ilike '%' || search || '%'
             or (u.raw_user_meta_data->>'nome') ilike '%' || search || '%'
             or (u.raw_user_meta_data->>'sobrenome') ilike '%' || search || '%'
             or (u.raw_user_meta_data->>'apelido') ilike '%' || search || '%')
        and (nivel_filter is null or nivel_filter = '' or u.raw_user_meta_data->>'nivel' = nivel_filter)
        and (meta_filter is null or meta_filter = '' or u.raw_user_meta_data->>'meta' = meta_filter)
        -- pais do ultimo acesso (user_client.country); '__none' = sem localizacao
        and (country_filter is null or country_filter = ''
             or (country_filter = '__none' and not exists (
                   select 1 from public.user_client uc where uc.user_id = u.id and uc.country is not null))
             or exists (select 1 from public.user_client uc where uc.user_id = u.id and uc.country = country_filter))
        -- estado (UF no Brasil, nome da regiao fora dele) e cidade do ultimo acesso
        and (coalesce(state_filter, '') = ''
             or exists (select 1 from public.user_client uc where uc.user_id = u.id and coalesce(uc.uf, uc.region) = state_filter))
        and (coalesce(city_filter, '') = ''
             or exists (select 1 from public.user_client uc where uc.user_id = u.id and uc.city = city_filter))
        -- modulo escolhido (user_sport) ou, com o prefixo uso_, modulo em que ja registrou algo
        and (case coalesce(module_filter, '')
               when '' then true
               when 'uso_musculacao' then a.last_day is not null
               when 'uso_corrida' then exists (select 1 from public.runs r where r.user_id = u.id)
               when 'uso_caminhada' then exists (select 1 from public.walks w where w.user_id = u.id)
               when 'uso_ciclismo' then exists (select 1 from public.rides b where b.user_id = u.id)
               else public.user_sport(u.raw_user_meta_data) = module_filter
             end)
        and (
          status_filter is null or status_filter = ''
          or (status_filter = 'admin' and coalesce(p.is_admin, false))
          or (status_filter = 'deactivated' and public.is_deactivated(u.id))
          or (status_filter = 'banned' and u.banned_until is not null and u.banned_until > now()
              and not public.is_deactivated(u.id))
          or (status_filter = 'unconfirmed' and u.email_confirmed_at is null)
          or (status_filter = 'active' and not coalesce(p.is_admin, false)
              and (u.banned_until is null or u.banned_until <= now())
              and u.email_confirmed_at is not null)
          or (status_filter = 'inactive' and not coalesce(p.is_admin, false)
              and u.email_confirmed_at is not null
              and a.last_day is not null and a.last_day < today - 14)
          or (status_filter = 'never_trained' and not coalesce(p.is_admin, false)
              and u.email_confirmed_at is not null and a.last_day is null)
          -- sumidos: 7+ dias sem treinar (ou nunca treinou) e sem abrir o app
          or (status_filter = 'dormant' and not coalesce(p.is_admin, false)
              and (u.banned_until is null or u.banned_until <= now())
              and u.email_confirmed_at is not null
              and u.created_at < now() - interval '7 days'
              and (a.last_day is null or a.last_day < today - 7)
              and not exists (select 1 from public.app_sessions s
                              where s.user_id = u.id and s.last_seen_at >= now() - interval '7 days'))
        )
    )
    select b.*, count(*) over()::bigint as total_count
    from base b
    order by
      case when sort_by = 'created_asc' then b.created_at end asc,
      case when sort_by = 'login_desc' then b.last_sign_in_at end desc nulls last,
      case when sort_by = 'training_desc' then b.last_training end desc nulls last,
      case when sort_by = 'training_asc' then b.last_training end asc nulls first,
      case when sort_by = 'trainings_desc' then b.trainings_30d end desc,
      b.created_at desc
    limit page_size offset page_offset;
end;
$function$;

revoke all on function public.admin_list_users_page(text, text, integer, integer, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.admin_list_users_page(text, text, integer, integer, text, text, text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
