-- Dados de saúde no painel: só quem tem a área Usuários (superadmin e suporte,
-- ou quem recebeu a área extra) lê os dados de saúde e de alimentação de uma
-- pessoa. Antes bastava ser admin, inclusive "só leitura". Gravar e apagar já
-- pediam a área; aqui muda a leitura. O dono dos dados continua lendo os seus,
-- e os números agregados do painel não mudam.

alter policy weight_logs_select_m on public.weight_logs
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy water_logs_select_m on public.water_logs
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy protein_logs_select_m on public.protein_logs
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy nutrition_entries_select_m on public.nutrition_entries
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy nutrition_foods_select_m on public.nutrition_foods
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy nutrition_plans_select_m on public.nutrition_plans
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy exercise_discomfort_select_m on public.exercise_discomfort
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy progress_photos_select_m on public.progress_photos
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy body_measurements_select_authenticated on public.body_measurements
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy body_measurements_select_anon on public.body_measurements
  using ((select public.admin_can('users')));

alter policy daily_checkins_select_authenticated on public.daily_checkins
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy daily_checkins_select_anon on public.daily_checkins
  using ((select public.admin_can('users')));


-- Ficha do usuário: sem a área, a conta vem sem os campos de saúde.
CREATE OR REPLACE FUNCTION public.admin_get_user(target uuid)
 RETURNS TABLE(id uuid, email text, created_at timestamp with time zone, last_sign_in_at timestamp with time zone, email_confirmed_at timestamp with time zone, banned_until timestamp with time zone, is_admin boolean, user_metadata jsonb, avatar_data text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.is_admin() then raise exception 'not_authorized'; end if;
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
           u.banned_until, coalesce(p.is_admin, false), case when public.admin_can('users') then u.raw_user_meta_data
                else u.raw_user_meta_data - array['lesoes','restricoes','limitacoes','medicamentos','parqAnswers','parqAlert','parqAt','parqVersion','parqSkippedAt','peso','pesoAlvo','altura'] end,
           p.avatar_data
    from auth.users u left join public.profiles p on p.id = u.id
    where u.id = target;
end;
$function$;

-- Lista de usuários: o peso alvo segue a mesma regra.
CREATE OR REPLACE FUNCTION public.admin_list_users_page(search text DEFAULT NULL::text, status_filter text DEFAULT NULL::text, page_size integer DEFAULT 50, page_offset integer DEFAULT 0, sort_by text DEFAULT 'created_desc'::text, nivel_filter text DEFAULT NULL::text, meta_filter text DEFAULT NULL::text, country_filter text DEFAULT NULL::text, state_filter text DEFAULT NULL::text, city_filter text DEFAULT NULL::text, module_filter text DEFAULT NULL::text)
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
             case when public.admin_can('users') then u.raw_user_meta_data->>'pesoAlvo' end as peso_alvo,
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

-- Listas nominais de dor e de check-in baixo pedem a área.
CREATE OR REPLACE FUNCTION public.admin_list_discomfort(only_severe boolean DEFAULT true, page_size integer DEFAULT 50, page_offset integer DEFAULT 0)
 RETURNS TABLE(id bigint, user_id uuid, user_email text, exercise_name text, log_date date, severity text, note text, reply_title text, reply_body text, reply_at timestamp with time zone, reply_read_at timestamp with time zone, total_count bigint)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if not public.admin_can('users') then raise exception 'not_authorized'; end if;

  return query
    with base as (
      select d.id, d.user_id, u.email::text as user_email, d.exercise_name, d.log_date, d.severity, d.note,
             n.title as reply_title, n.body as reply_body, n.created_at as reply_at, n.read_at as reply_read_at
      from public.exercise_discomfort d
      join auth.users u on u.id = d.user_id
      left join public.user_notifications n on n.id = d.auto_reply_id and n.user_id = d.user_id
      where (not only_severe or d.severity in ('forte', 'lesao'))
    )
    select b.*, count(*) over()::bigint as total_count
    from base b
    order by b.log_date desc, b.id desc
    limit page_size offset page_offset;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_low_checkin_users(days_back integer DEFAULT 30, max_rows integer DEFAULT 50)
 RETURNS TABLE(lc_user uuid, lc_email text, lc_name text, lc_checkins bigint, lc_energy numeric, lc_sleep numeric, lc_mood numeric, lc_last date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  since date := case when days_back is null or days_back <= 0 then null
                     else (now() at time zone 'America/Sao_Paulo')::date - (days_back - 1) end;
begin
  if not public.admin_can('users') then raise exception 'not_authorized'; end if;

  return query
    select c.user_id, u.email::text,
           coalesce(nullif(btrim(u.raw_user_meta_data->>'apelido'), ''),
                    nullif(btrim(u.raw_user_meta_data->>'nome'), ''),
                    split_part(u.email::text, '@', 1)),
           count(*)::bigint, round(avg(c.energy), 1), round(avg(c.sleep), 1), round(avg(c.mood), 1),
           max(c.checkin_date)
    from public.daily_checkins c
    join auth.users u on u.id = c.user_id
    left join public.profiles p on p.id = c.user_id
    where not coalesce(p.is_admin, false) and (since is null or c.checkin_date >= since)
    group by c.user_id, u.email, u.raw_user_meta_data
    having count(*) >= 3 and (avg(c.energy) <= 2 or avg(c.sleep) <= 2)
    order by least(avg(c.energy), avg(c.sleep)), count(*) desc
    limit least(greatest(coalesce(max_rows, 50), 1), 200);
end;
$function$;
