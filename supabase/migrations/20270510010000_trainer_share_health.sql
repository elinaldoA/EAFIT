-- Dados de saúde do aluno (lesões, restrições, medicamentos e PAR-Q) com
-- autorização À PARTE para o personal, desligada por padrão (LGPD, dado
-- sensível). NULL = o aluno ainda não respondeu (o app pergunta); false = não
-- autorizou; true = autorizou. Vale só para o vínculo atual. Sem autorização o
-- personal não lê nem grava esses dados. O contato de emergência não entra aqui.

alter table public.trainer_clients
  add column if not exists share_health boolean;

-- Reativar um vínculo (ou criar um novo) sempre começa sem compartilhar nada.
create or replace function public.trainer_clients_reset_share()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'active' and old.status is distinct from 'active' then
    new.share_photos := false;
    new.share_nutrition := false;
    new.share_health := null;
  end if;
  return new;
end;
$$;

create or replace function public.set_share_health(p_share boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update public.trainer_clients c set share_health = coalesce(p_share, false)
  where c.client_id = auth.uid() and c.status = 'active';
$$;

create or replace function public.my_share_health()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select c.share_health from public.trainer_clients c
  where c.client_id = auth.uid() and c.status = 'active';
$$;

create or replace function public.trainer_client_detail(p_client uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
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
        'peso', u.raw_user_meta_data->>'peso',
        'pesoAlvo', u.raw_user_meta_data->>'pesoAlvo',
        'altura', u.raw_user_meta_data->>'altura',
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
      from public.weight_logs w where w.user_id = p_client and w.log_date >= today - 180
    ), '[]'::jsonb),
    'measurements', coalesce((
      select jsonb_agg(jsonb_build_object('d', m.measured_on, 'cintura', m.cintura, 'quadril', m.quadril,
                                          'peito', m.peito, 'braco', m.braco, 'coxa', m.coxa) order by m.measured_on)
      from public.body_measurements m where m.user_id = p_client and m.measured_on >= today - 365
    ), '[]'::jsonb),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object('d', k.checkin_date, 'energy', k.energy, 'sleep', k.sleep, 'mood', k.mood) order by k.checkin_date)
      from public.daily_checkins k where k.user_id = p_client and k.checkin_date >= today - 30
    ), '[]'::jsonb),
    'discomfort', coalesce((
      select jsonb_agg(jsonb_build_object('d', x.log_date, 'exercise', x.exercise_name, 'severity', x.severity, 'note', x.note)
                       order by x.log_date desc)
      from public.exercise_discomfort x where x.user_id = p_client and x.log_date >= today - 30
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
$$;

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

  foreach k in array array['nome','sexo','peso','pesoAlvo','altura','idade','meta','nivel','weeklyGoal','lesoes','restricoes','emergenciaNome','emergenciaTel'] loop
    -- Sem autorização o personal não vê lesões e restrições, então também não
    -- grava: um campo vazio (tela antiga) apagaria o que o aluno informou.
    continue when k in ('lesoes', 'restricoes') and not v_health;
    if p_data ? k and jsonb_typeof(p_data->k) <> 'null' then
      v_val := left(regexp_replace(btrim(p_data->>k), '\s+', ' ', 'g'),
                    case when k in ('lesoes', 'restricoes') then 200 else 80 end);
      if k in ('peso','pesoAlvo','altura','idade','weeklyGoal') and v_val <> '' and v_val !~ '^[0-9]+([.,][0-9]+)?$' then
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

revoke all on function public.set_share_health(boolean) from public, anon;
revoke all on function public.my_share_health() from public, anon;
grant execute on function public.set_share_health(boolean) to authenticated;
grant execute on function public.my_share_health() to authenticated;
revoke execute on function public.trainer_client_detail(uuid) from public, anon;
grant execute on function public.trainer_client_detail(uuid) to authenticated;
revoke execute on function public.trainer_update_client(uuid, jsonb) from public, anon;
grant execute on function public.trainer_update_client(uuid, jsonb) to authenticated;
