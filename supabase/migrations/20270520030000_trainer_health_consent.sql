-- Personal só recebe dados de saúde com a autorização do aluno (share_health):
-- desconforto, contagem de dor, alerta 'pain', check-ins (energia, sono, humor),
-- peso, altura e medidas. Sem ela também não grava peso nem altura. Menor de 18
-- não compartilha fotos, e o personal não altera mais a idade. Pode rodar mais
-- de uma vez. Partiu das definições vigentes em produção.

CREATE OR REPLACE FUNCTION public.trainer_client_detail(p_client uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  result jsonb;
  v_health boolean;
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;

  select coalesce(c.share_health, false) into v_health
  from public.trainer_clients c
  where c.trainer_id = auth.uid() and c.client_id = p_client and c.status = 'active';
  v_health := coalesce(v_health, false);

  select jsonb_build_object(
    'profile', (
      select jsonb_build_object(
        'name', coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), split_part(u.email::text, '@', 1)),
        'email', u.email::text,
        'healthShared', v_health,
        'peso', case when v_health then u.raw_user_meta_data->>'peso' end,
        'pesoAlvo', case when v_health then u.raw_user_meta_data->>'pesoAlvo' end,
        'altura', case when v_health then u.raw_user_meta_data->>'altura' end,
        'idade', u.raw_user_meta_data->>'idade',
        'sexo', u.raw_user_meta_data->>'sexo',
        'lesoes', case when v_health then u.raw_user_meta_data->>'lesoes' end,
        'restricoes', case when v_health then u.raw_user_meta_data->>'restricoes' end,
        'emergenciaNome', u.raw_user_meta_data->>'emergenciaNome',
        'emergenciaTel', u.raw_user_meta_data->>'emergenciaTel',
        'medicamentos', case when v_health then u.raw_user_meta_data->>'medicamentos' end,
        'parqAt', case when v_health then u.raw_user_meta_data->>'parqAt' end,
        'parqAnswers', case when v_health then u.raw_user_meta_data->>'parqAnswers' end,
        'parqAlert', case when v_health then u.raw_user_meta_data->>'parqAlert' end,
        'meta', u.raw_user_meta_data->>'meta',
        'nivel', u.raw_user_meta_data->>'nivel',
        'weeklyGoal', u.raw_user_meta_data->>'weeklyGoal',
        'pausedUntil', u.raw_user_meta_data->>'pausedUntil',
        'trainingHour', u.raw_user_meta_data->>'trainingHour'
      )
      from auth.users u where u.id = p_client
    ),
    'training_days', coalesce((
      select jsonb_agg(d.day order by d.day)
      from public.training_days() d where d.user_id = p_client and d.day >= today - 120
    ), '[]'::jsonb),
    'weights', coalesce((
      select jsonb_agg(jsonb_build_object('d', w.log_date, 'v', w.weight) order by w.log_date)
      from public.weight_logs w where v_health and w.user_id = p_client and w.log_date >= today - 180
    ), '[]'::jsonb),
    'measurements', coalesce((
      select jsonb_agg(jsonb_build_object('d', m.measured_on, 'cintura', m.cintura, 'quadril', m.quadril,
                                          'peito', m.peito, 'braco', m.braco, 'coxa', m.coxa) order by m.measured_on)
      from public.body_measurements m where v_health and m.user_id = p_client and m.measured_on >= today - 365
    ), '[]'::jsonb),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object('d', k.checkin_date, 'energy', k.energy, 'sleep', k.sleep, 'mood', k.mood) order by k.checkin_date)
      from public.daily_checkins k where v_health and k.user_id = p_client and k.checkin_date >= today - 30
    ), '[]'::jsonb),
    'discomfort', coalesce((
      select jsonb_agg(jsonb_build_object('d', x.log_date, 'exercise', x.exercise_name, 'severity', x.severity, 'note', x.note)
                       order by x.log_date desc)
      from public.exercise_discomfort x where v_health and x.user_id = p_client and x.log_date >= today - 30
    ), '[]'::jsonb),
    'loads', coalesce((
      select jsonb_agg(l order by l->>'exercise')
      from (
        select jsonb_build_object('exercise', s.exercise_name, 'max', max(s.kg), 'sessions', count(distinct s.workout_date)) as l
        from (
          select es.exercise_name, w.workout_date, es.carga as kg
          from public.exercise_sets es
          join public.workouts w on w.id = es.workout_id
          where w.user_id = p_client and es.completed and es.carga > 0 and w.workout_date >= today - 90
        ) s
        where s.kg is not null
        group by s.exercise_name
        order by count(distinct s.workout_date) desc
        limit 12
      ) q
    ), '[]'::jsonb),
    'plan', (
      select jsonb_build_object('id', p.id, 'name', p.name, 'days', (select count(*) from public.plan_days pd where pd.plan_id = p.id))
      from public.workout_plans p where p.user_id = p_client and p.is_active
      limit 1
    )
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trainer_client_nutrition(p_client uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_shared boolean;
  v_health boolean;
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;

  select c.share_nutrition, coalesce(c.share_health, false) into v_shared, v_health
  from public.trainer_clients c
  where c.trainer_id = auth.uid() and c.client_id = p_client and c.status = 'active';

  if not coalesce(v_shared, false) then
    return jsonb_build_object('shared', false);
  end if;

  return jsonb_build_object(
    'shared', true,
    'profile', (
      select jsonb_build_object(
        'sexo', u.raw_user_meta_data->>'sexo',
        'idade', u.raw_user_meta_data->>'idade',
        'peso', case when v_health then u.raw_user_meta_data->>'peso' end,
        'altura', case when v_health then u.raw_user_meta_data->>'altura' end,
        'meta', u.raw_user_meta_data->>'meta',
        'weeklyGoal', u.raw_user_meta_data->>'weeklyGoal',
        'nutritionGoalOverride', u.raw_user_meta_data->'nutritionGoalOverride',
        'dietRestrictions', u.raw_user_meta_data->'dietRestrictions'
      )
      from auth.users u where u.id = p_client
    ),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('d', p.log_date, 'kcal', p.kcal, 'protein', p.amount_g,
                                          'carbs', p.carbs_g, 'fat', p.fat_g) order by p.log_date)
      from public.protein_logs p where p.user_id = p_client and p.log_date > today - 14
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('d', e.log_date, 'meal', e.meal, 'name', e.name, 'kcal', e.kcal,
                                          'protein', e.protein_g) order by e.log_date desc, e.created_at)
      from public.nutrition_entries e where e.user_id = p_client and e.log_date > today - 3
    ), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.trainer_roster()
 RETURNS TABLE(rs_id uuid, rs_name text, rs_email text, rs_since timestamp with time zone, rs_last_day date, rs_days_7 integer, rs_days_30 integer, rs_paused boolean, rs_goal text, rs_level text, rs_weekly_goal integer, rs_plan_name text, rs_plan_days integer, rs_plan_end date, rs_plan_by_me boolean, rs_pain_7 integer, rs_tags text[], rs_recent date[], rs_chk_n integer, rs_chk_energy numeric, rs_chk_sleep numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.is_trainer() then raise exception 'not_authorized'; end if;

  return query
    with mine as (
      select c.client_id, c.linked_at, coalesce(c.share_health, false) as health
      from public.trainer_clients c
      where c.trainer_id = auth.uid() and c.status = 'active'
    ),
    td as (
      select d.user_id, d.day
      from public.training_days() d
      where d.user_id in (select m.client_id from mine m)
    ),
    agg as (
      select td.user_id,
             max(td.day) as last_day,
             count(*) filter (where td.day >= today - 6)::int as d7,
             count(*) filter (where td.day >= today - 29)::int as d30,
             array_agg(td.day order by td.day) filter (where td.day >= today - 13) as recent
      from td
      group by td.user_id
    )
    select m.client_id,
           coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), split_part(u.email::text, '@', 1)),
           u.email::text,
           m.linked_at,
           a.last_day,
           coalesce(a.d7, 0),
           coalesce(a.d30, 0),
           case
             when (u.raw_user_meta_data->>'pausedUntil') ~ '^\d{4}-\d{2}-\d{2}$'
             then (u.raw_user_meta_data->>'pausedUntil') >= today::text
             else false
           end,
           u.raw_user_meta_data->>'meta',
           u.raw_user_meta_data->>'nivel',
           case when (u.raw_user_meta_data->>'weeklyGoal') ~ '^[1-7]$' then (u.raw_user_meta_data->>'weeklyGoal')::int end,
           p.name,
           p.days,
           p.end_date,
           p.by_me,
           (select count(*) from public.exercise_discomfort x
             where m.health and x.user_id = m.client_id and x.severity in ('forte', 'lesao') and x.log_date >= today - 6)::int,
           coalesce(meta.tags, '{}'),
           coalesce(a.recent, '{}'),
           coalesce(k.n, 0),
           k.energy,
           k.sleep
    from mine m
    join auth.users u on u.id = m.client_id
    left join agg a on a.user_id = m.client_id
    left join public.trainer_client_meta meta on meta.trainer_id = auth.uid() and meta.client_id = m.client_id
    left join lateral (
      select count(*)::int as n, round(avg(ck.energy), 1) as energy, round(avg(ck.sleep), 1) as sleep
      from public.daily_checkins ck
      where m.health and ck.user_id = m.client_id and ck.checkin_date >= today - 3
    ) k on true
    left join lateral (
      select wp.name, wp.end_date, wp.created_by = auth.uid() as by_me,
             (select count(*) from public.plan_days pd where pd.plan_id = wp.id)::int as days
      from public.workout_plans wp
      where wp.user_id = m.client_id and wp.is_active
      limit 1
    ) p on true
    order by a.last_day desc nulls last;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trainer_alert_candidates()
 RETURNS TABLE(al_trainer uuid, al_client uuid, al_name text, al_kind text, al_ref text, al_detail text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  return query
  with links as (
    select c.trainer_id as trainer_id, c.client_id as client_id,
           (c.linked_at at time zone 'America/Sao_Paulo')::date as linked_day,
           coalesce(s.alert_inactive, true) as a_inactive,
           coalesce(s.alert_pr, true) as a_pr,
           coalesce(s.alert_pain, true) and coalesce(c.share_health, false) as a_pain,
           coalesce(s.inactive_days, 7) as idays
    from public.trainer_clients c
    join public.trainers t on t.user_id = c.trainer_id
    left join public.trainer_settings s on s.trainer_id = c.trainer_id
    where c.status = 'active'
  ),
  people as (
    select l.client_id as client_id,
           coalesce(nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), nullif(btrim(u.raw_user_meta_data->>'nome'), ''), split_part(u.email::text, '@', 1)) as nm,
           coalesce(u.raw_user_meta_data->>'pausedUntil', '') >= today::text as paused
    from (select distinct k.client_id from links k) l
    join auth.users u on u.id = l.client_id
  ),
  lastday as (
    select d.user_id as client_id, max(d.day) as ld
    from public.training_days() d
    where d.user_id in (select k.client_id from links k)
    group by d.user_id
  ),
  inactive as (
    select l.trainer_id, l.client_id, p.nm,
           coalesce(ld.ld, l.linked_day) as ref_day,
           today - coalesce(ld.ld, l.linked_day) as gap
    from links l
    join people p on p.client_id = l.client_id
    left join lastday ld on ld.client_id = l.client_id
    where l.a_inactive and not p.paused
      and today - coalesce(ld.ld, l.linked_day) >= l.idays
  ),
  recent as (
    select w.user_id as client_id, es.exercise_name as ex, max(es.carga) as m
    from public.exercise_sets es
    join public.workouts w on w.id = es.workout_id
    where w.user_id in (select k.client_id from links k)
      and es.completed and es.carga > 0 and w.workout_date >= today - 1
    group by w.user_id, es.exercise_name
  ),
  prior as (
    select w.user_id as client_id, es.exercise_name as ex, max(es.carga) as m
    from public.exercise_sets es
    join public.workouts w on w.id = es.workout_id
    where w.user_id in (select k.client_id from links k)
      and es.completed and es.carga > 0 and w.workout_date < today - 1
    group by w.user_id, es.exercise_name
  ),
  prs as (
    select r.client_id, r.ex, r.m
    from recent r
    join prior pr on pr.client_id = r.client_id and pr.ex = r.ex
    where r.m > pr.m
  ),
  pain as (
    select x.user_id as client_id, x.id::text as ref, x.exercise_name as ex, x.severity as sev
    from public.exercise_discomfort x
    where x.user_id in (select k.client_id from links k)
      and x.severity in ('forte', 'lesao')
      and x.created_at > now() - interval '36 hours'
  ),
  alerts as (
    select i.trainer_id, i.client_id, i.nm, 'inactive'::text as kind, i.ref_day::text as ref,
           ('há ' || i.gap || ' dias') as detail
    from inactive i
    union all
    select l.trainer_id, g.client_id, p.nm, 'pr'::text, (g.ex || ':' || g.m::text),
           (g.ex || ' ' || regexp_replace(g.m::text, '\.0+$', '') || ' kg')
    from prs g
    join links l on l.client_id = g.client_id and l.a_pr
    join people p on p.client_id = g.client_id
    union all
    select l.trainer_id, n.client_id, p.nm, 'pain'::text, n.ref,
           (n.ex || ' (' || case n.sev when 'lesao' then 'lesão' else 'dor forte' end || ')')
    from pain n
    join links l on l.client_id = n.client_id and l.a_pain
    join people p on p.client_id = n.client_id
  )
  select a.trainer_id, a.client_id, a.nm, a.kind, a.ref, a.detail
  from alerts a
  where not exists (
    select 1 from public.trainer_alert_log g
    where g.trainer_id = a.trainer_id and g.client_id = a.client_id and g.kind = a.kind and g.ref = a.ref
  )
  order by a.trainer_id, a.kind, a.nm;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trainer_update_client(p_client uuid, p_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_meta jsonb := '{}'::jsonb;
  v_val text;
  v_old text;
  k text;
  v_health boolean;
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;

  select coalesce(c.share_health, false) into v_health
  from public.trainer_clients c
  where c.trainer_id = auth.uid() and c.client_id = p_client and c.status = 'active';
  v_health := coalesce(v_health, false);

  -- A idade só o próprio aluno altera (define as proteções de menor); telas
  -- antigas ainda mandam o campo, que é ignorado.
  foreach k in array array['nome','sexo','peso','pesoAlvo','altura','meta','nivel','weeklyGoal','lesoes','restricoes','emergenciaNome','emergenciaTel'] loop
    -- Sem autorização o personal não vê dados de saúde, peso nem altura, então
    -- também não grava: um campo vazio (tela antiga) apagaria o que o aluno informou.
    continue when k in ('lesoes', 'restricoes', 'peso', 'pesoAlvo', 'altura') and not v_health;
    if p_data ? k and jsonb_typeof(p_data->k) <> 'null' then
      v_val := left(regexp_replace(btrim(p_data->>k), '\s+', ' ', 'g'),
                    case when k in ('lesoes', 'restricoes') then 200 else 80 end);
      if k in ('peso','pesoAlvo','altura','weeklyGoal') and v_val <> '' and v_val !~ '^[0-9]+([.,][0-9]+)?$' then
        raise exception 'invalid_data';
      end if;
      if k = 'meta' and v_val not in ('', 'massa','forca','emagrecer','definicao','saude','resistencia') then
        raise exception 'invalid_data';
      end if;
      if k = 'nivel' and v_val not in ('', 'iniciante','intermediario','avancado') then
        raise exception 'invalid_data';
      end if;
      if k = 'sexo' and v_val not in ('', 'M', 'F') then
        raise exception 'invalid_data';
      end if;
      if k = 'emergenciaTel' and v_val !~ '^[0-9+() .-]{0,20}$' then
        raise exception 'invalid_data';
      end if;
      if k = 'nome' and v_val = '' then raise exception 'invalid_data'; end if;
      if k not in ('nome', 'sexo', 'lesoes', 'restricoes', 'emergenciaNome', 'emergenciaTel') then v_val := replace(v_val, ',', '.'); end if;
      v_meta := v_meta || jsonb_build_object(k, v_val);
    end if;
  end loop;

  -- O e-mail é a identidade de login: só o próprio aluno troca. Versões antigas
  -- da tela mandam o e-mail atual junto; só um e-mail diferente é recusado.
  if nullif(btrim(p_data->>'email'), '') is not null then
    select u.email::text into v_old from auth.users u where u.id = p_client;
    if lower(btrim(p_data->>'email')) is distinct from lower(v_old) then
      raise exception 'email_change_not_allowed';
    end if;
  end if;

  if v_meta <> '{}'::jsonb then
    update auth.users
      set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || v_meta, updated_at = now()
      where id = p_client;
  end if;
end;
$function$;

-- Menor de 18 não liga o compartilhamento de fotos (desligar continua valendo).
create or replace function public.set_share_photos(p_share boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(p_share, false) and public.is_minor_meta(
       (select u.raw_user_meta_data from auth.users u where u.id = auth.uid())) then
    raise exception 'minor_not_allowed';
  end if;
  update public.trainer_clients c set share_photos = coalesce(p_share, false)
  where c.client_id = auth.uid() and c.status = 'active';
end;
$$;

CREATE OR REPLACE FUNCTION public.minor_sharing_off()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_minor_meta(new.raw_user_meta_data) then return new; end if;
  if tg_op = 'UPDATE' and public.is_minor_meta(old.raw_user_meta_data) then return new; end if;
  begin
    perform public.ensure_friend_profile(new.id);
    update public.friend_profiles set share_activity = false where user_id = new.id;
    update public.trainer_clients set share_photos = false where client_id = new.id;
  exception when others then
    -- Nunca derruba o cadastro nem o salvamento do perfil.
    raise warning 'minor_sharing_off: %', sqlerrm;
  end;
  return new;
end;
$function$;

update public.trainer_clients c set share_photos = false
  from auth.users u
 where u.id = c.client_id and c.share_photos and public.is_minor_meta(u.raw_user_meta_data);

revoke execute on function public.set_share_photos(boolean) from public, anon;
grant execute on function public.set_share_photos(boolean) to authenticated;
