-- EAFIT Walk no painel admin e nas notificações.
--
-- Até aqui, qualquer esporte que não fosse 'corrida' era tratado como musculação:
-- quem escolhesse Caminhada receberia lembretes de treino/água e entraria na conta
-- de "musculação" das estatísticas. Agora 'caminhada' é um esporte próprio.
--
--  * user_sport(): 'musculacao' | 'corrida' | 'caminhada';
--  * engagement_rules.sport aceita 'caminhada' (não há regra de caminhada ainda, então
--    quem está no Walk não recebe nenhuma notificação de engajamento);
--  * admin_module_stats(): uma linha para 'caminhada', com os números tirados de
--    public.walks (ms_runners30 = quem caminhou, ms_runs30 = caminhadas, ms_km30 = km).
--    As demais linhas seguem contando só corridas, como antes (o painel soma a de musculação
--    à do Run);
--  * admin_module_usage_summary() e admin_module_users(): o uso inclui as caminhadas
--    (só Walk) e o "teste fechado" do Walk;
--  * admin_set_module_beta(): aceita o módulo 'caminhada'.

create or replace function public.user_sport(md jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select case md->>'esporte' when 'corrida' then 'corrida' when 'caminhada' then 'caminhada' else 'musculacao' end;
$$;

alter table public.engagement_rules drop constraint if exists engagement_rules_sport_check;
alter table public.engagement_rules add constraint engagement_rules_sport_check
  check (sport in ('musculacao', 'corrida', 'caminhada'));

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
    )
    select u.module,
           count(distinct u.id)::bigint,
           count(distinct u.id) filter (where u.joined > today - 30)::bigint,
           count(distinct u.id) filter (where u.has_program)::bigint,
           count(distinct r.user_id)::bigint,
           coalesce(sum(r.n), 0)::bigint,
           round(coalesce(sum(r.meters), 0) / 1000.0, 1)
    from u left join r on r.user_id = u.id
      and r.module = case when u.module = 'caminhada' then 'caminhada' else 'corrida' end
    group by u.module;
end;
$$;

-- ---- uso por módulo ------------------------------------------------------------
drop function if exists public.admin_module_usage_summary();
create function public.admin_module_usage_summary()
returns table (mu_total bigint, mu_only_strength bigint, mu_only_run bigint, mu_both bigint, mu_none bigint,
               mu_declared_run bigint, mu_beta bigint, mu_waitlist bigint,
               mu_only_walk bigint, mu_declared_walk bigint, mu_beta_walk bigint)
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
         w as (
           select distinct u.id from auth.users u
           join public.run_waitlist l on l.user_id = u.id or l.email = lower(u.email)
         ),
         b as (
           select x.id,
                  (t.user_id is not null) as has_t,
                  (r.user_id is not null) as has_r,
                  (k.user_id is not null) as has_k,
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
           left join w on w.id = x.id
           where not coalesce(p.is_admin, false)
         ),
         c as (select b.*, (b.has_t::int + b.has_r::int + b.has_k::int) as used from b)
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
           count(*) filter (where beta_walk)::bigint
    from c;
end;
$$;

revoke all on function public.admin_module_usage_summary() from public, anon;
grant execute on function public.admin_module_usage_summary() to authenticated;

drop function if exists public.admin_module_users(text, text, integer, integer);
create function public.admin_module_users(p_filter text default null, p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (mu_id uuid, mu_email text, mu_name text, mu_declared text, mu_usage text, mu_beta boolean, mu_waitlist boolean,
               mu_train_30d bigint, mu_last_train date, mu_runs_30d bigint, mu_last_run date, mu_created_at timestamptz, mu_total bigint,
               mu_walks_30d bigint, mu_last_walk date, mu_beta_walk boolean)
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
  if v_filter is not null and v_filter not in ('musculacao', 'corrida', 'caminhada', 'ambos', 'nenhum', 'beta', 'beta_walk', 'waitlist') then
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
    base as (
      select x.id,
             x.email::text as email,
             coalesce(nullif(btrim(x.raw_user_meta_data->>'nome'), ''), nullif(btrim(x.raw_user_meta_data->>'apelido'), ''), x.email::text) as name,
             public.user_sport(x.raw_user_meta_data) as declared,
             case when (t.user_id is not null)::int + (r.user_id is not null)::int + (k.user_id is not null)::int >= 2 then 'ambos'
                  when t.user_id is not null then 'musculacao'
                  when r.user_id is not null then 'corrida'
                  when k.user_id is not null then 'caminhada'
                  else 'nenhum' end as usage,
             coalesce((x.raw_app_meta_data->'beta_modules') ? 'corrida', false) as beta,
             coalesce((x.raw_app_meta_data->'beta_modules') ? 'caminhada', false) as beta_walk,
             exists (select 1 from public.run_waitlist l where l.user_id = x.id or l.email = lower(x.email)) as wait,
             coalesce(t.d30, 0)::bigint as train30, t.last_day as last_train,
             coalesce(r.d30, 0)::bigint as runs30, r.last_day as last_run,
             coalesce(k.d30, 0)::bigint as walks30, k.last_day as last_walk,
             x.created_at
      from auth.users x
      left join public.profiles p on p.id = x.id
      left join t on t.user_id = x.id
      left join r on r.user_id = x.id
      left join k on k.user_id = x.id
      where not coalesce(p.is_admin, false)
    ),
    filtered as (
      select * from base b
      where (v_filter is null
             or (v_filter in ('musculacao', 'corrida', 'caminhada', 'ambos', 'nenhum') and b.usage = v_filter)
             or (v_filter = 'beta' and b.beta)
             or (v_filter = 'beta_walk' and b.beta_walk)
             or (v_filter = 'waitlist' and b.wait))
        and (v_search is null or b.email ilike '%' || v_search || '%' or b.name ilike '%' || v_search || '%')
    )
    select f.id, f.email, f.name, f.declared, f.usage, f.beta, f.wait,
           f.train30, f.last_train, f.runs30, f.last_run, f.created_at,
           count(*) over ()::bigint,
           f.walks30, f.last_walk, f.beta_walk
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
  if p_module not in ('corrida', 'caminhada') then raise exception 'invalid_module'; end if;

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
