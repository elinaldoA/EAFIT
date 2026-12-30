-- Fecha o que faltava da auditoria: contas desativadas, banidas ou bloqueadas
-- saem também dos rankings de musculação (a própria pessoa continua se vendo);
-- código de amigo passa a ser longo e aleatório (os antigos continuam valendo);
-- e a observação do treino só chega ao personal com share_health. Corpos
-- copiados das definições vigentes em produção, mudando só essas linhas.

CREATE OR REPLACE FUNCTION public.challenge_leaderboard(p_id uuid)
 RETURNS TABLE(lb_name text, lb_score integer, lb_rank integer, lb_is_me boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  with ch as (
    select c.id, c.start_date, c.end_date, c.metric
    from public.challenges c
    where c.id = p_id
      and exists (select 1 from public.challenge_members m where m.challenge_id = c.id and m.user_id = auth.uid())
  ),
  scores as (
    select cm.user_id, public.metric_score(cm.user_id, ch.start_date, ch.end_date, ch.metric) as score
    from public.challenge_members cm
    join ch on ch.id = cm.challenge_id
    where cm.role = 'member' and (cm.user_id = auth.uid() or not public.ride_ranking_hidden(cm.user_id))
  )
  select coalesce(nullif(btrim(u.raw_user_meta_data->>'apelido'), ''),
                  nullif(split_part(btrim(coalesce(u.raw_user_meta_data->>'nome', '')), ' ', 1), ''),
                  'Atleta'),
         s.score,
         rank() over (order by s.score desc)::int,
         s.user_id = auth.uid()
  from scores s
  join auth.users u on u.id = s.user_id
  order by 3, 1;
$function$;

CREATE OR REPLACE FUNCTION public.ensure_friend_profile(p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  code text;
begin
  if exists (select 1 from public.friend_profiles fp where fp.user_id = p_user) then return; end if;
  loop
    code := public.new_invite_code(10);
    exit when not exists (select 1 from public.friend_profiles fp where fp.friend_code = code);
  end loop;
  insert into public.friend_profiles (user_id, friend_code) values (p_user, code)
  on conflict (user_id) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.friend_leaderboard(p_period text, p_metric text)
 RETURNS TABLE(lb_name text, lb_score integer, lb_is_me boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_from date;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_period not in ('semana', 'mes') or p_metric not in ('dias', 'volume', 'sequencia') then
    raise exception 'invalid_args';
  end if;
  v_from := case when p_period = 'semana' then today - 6 else date_trunc('month', today)::date end;

  return query
    with rel as (
      select case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end as other
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = auth.uid() or f.addressee_id = auth.uid())
    ),
    people as (
      select auth.uid() as pid, true as me
      union all
      select r.other, false
      from rel r
      left join public.friend_profiles fp on fp.user_id = r.other
      where coalesce(fp.share_activity, true) and (r.other = auth.uid() or not public.ride_ranking_hidden(r.other))
    )
    select case when p.me then ''::text else public.friend_display_name(p.pid) end,
           public.metric_score(p.pid, v_from, today, p_metric),
           p.me
    from people p
    order by 2 desc, 1;
end;
$function$;

CREATE OR REPLACE FUNCTION public.league_standings(p_month date)
 RETURNS TABLE(ls_user uuid, ls_division text, ls_days bigint, ls_position integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  with mem as (
    select m.user_id from public.league_members m
    left join public.profiles p on p.id = m.user_id
    where not coalesce(p.is_admin, false)
      and (m.user_id = auth.uid() or not public.ride_ranking_hidden(m.user_id))
      and (m.joined_at at time zone 'America/Sao_Paulo')::date < (p_month + interval '1 month')::date
  ),
  td as (
    select t.user_id, t.day from public.training_days() t
    where t.user_id in (select user_id from mem)
      and t.day >= (p_month - interval '1 month')::date and t.day < (p_month + interval '1 month')::date
  ),
  agg as (
    select mem.user_id,
           public.league_division((select count(*) from td where td.user_id = mem.user_id and td.day < p_month)) as division,
           (select count(*) from td where td.user_id = mem.user_id and td.day >= p_month) as days
    from mem
  )
  select a.user_id, a.division, a.days, (rank() over (partition by a.division order by a.days desc))::int
  from agg a;
$function$;

CREATE OR REPLACE FUNCTION public.my_challenges()
 RETURNS TABLE(ch_id uuid, ch_title text, ch_code text, ch_start date, ch_end date, ch_members bigint, ch_score integer, ch_rank integer, ch_metric text, ch_team_goal integer, ch_team_total integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with mine as (
    select c.id, c.title, c.invite_code, c.start_date, c.end_date, c.metric, c.team_goal
    from public.challenges c
    join public.challenge_members m on m.challenge_id = c.id
    where m.user_id = auth.uid()
      and c.end_date >= (now() at time zone 'America/Sao_Paulo')::date - 14
  ),
  scores as (
    select cm.challenge_id, cm.user_id,
           public.metric_score(cm.user_id, mine.start_date, mine.end_date, mine.metric) as score
    from public.challenge_members cm
    join mine on mine.id = cm.challenge_id
    where cm.role = 'member' and (cm.user_id = auth.uid() or not public.ride_ranking_hidden(cm.user_id))
  ),
  ranked as (
    select s.challenge_id, s.user_id, s.score,
           rank() over (partition by s.challenge_id order by s.score desc)::int as rk
    from scores s
  ),
  totals as (
    select s.challenge_id, sum(s.score)::int as total from scores s group by s.challenge_id
  )
  select mine.id, mine.title, mine.invite_code, mine.start_date, mine.end_date,
         (select count(*) from public.challenge_members x
           where x.challenge_id = mine.id and x.role = 'member' and (x.user_id = auth.uid() or not public.ride_ranking_hidden(x.user_id))),
         r.score, r.rk, mine.metric, mine.team_goal, coalesce(t.total, 0)
  from mine
  left join ranked r on r.challenge_id = mine.id and r.user_id = auth.uid()
  left join totals t on t.challenge_id = mine.id
  order by mine.end_date >= (now() at time zone 'America/Sao_Paulo')::date desc, mine.end_date;
$function$;

CREATE OR REPLACE FUNCTION public.trainer_client_sessions(p_client uuid, p_limit integer DEFAULT 12)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  result jsonb;
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;

  select coalesce(jsonb_agg(q.s order by q.s->>'date' desc), '[]'::jsonb) into result
  from (
    select jsonb_build_object(
             'id', w.id,
             'date', w.workout_date,
             'day', w.day_of_week,
             'completed', w.completed,
             'duration', w.duration_seconds,
             'rating', w.rating,
             -- a observação é texto livre e pode citar dor: só com share_health
             'notes', case when exists (
               select 1 from public.trainer_clients c
               where c.trainer_id = auth.uid() and c.client_id = p_client and c.status = 'active' and c.share_health
             ) then w.notes end,
             'sets', coalesce((
               select jsonb_agg(jsonb_build_object('exercise', es.exercise_name, 'n', es.set_number, 'carga', es.carga, 'reps', es.reps,
                                                   'rir', es.rir, 'tipo', es.tipo)
                                order by es.exercise_name, es.set_number)
               from public.exercise_sets es
               where es.workout_id = w.id and es.completed
             ), '[]'::jsonb)
           ) as s
    from public.workouts w
    where w.user_id = p_client
      and (w.completed or exists (select 1 from public.exercise_sets x where x.workout_id = w.id and x.completed))
    order by w.workout_date desc
    limit least(greatest(p_limit, 1), 40)
  ) q;

  return result;
end;
$function$;

-- O peso alvo é dado de saúde: sem share_health o personal deixa de recebê-lo,
-- inclusive o que ele mesmo definiu antes.
create or replace function public.trainer_client_goals(p_client uuid)
returns table (goal_weekly int, goal_weight numeric, goal_note text, goal_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;

  return query
    select g.weekly_goal,
           case when exists (
             select 1 from public.trainer_clients c
             where c.trainer_id = auth.uid() and c.client_id = p_client and c.status = 'active' and c.share_health
           ) then g.target_weight end,
           g.note, g.updated_at
    from public.trainer_goals g
    where g.client_id = p_client and g.trainer_id = auth.uid();
end;
$$;
