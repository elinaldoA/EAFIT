-- Amigos e desafios, mais variedade.
--
-- 1) Desafios com métrica: além de "quem treinar mais dias" (padrão, o que já existia), dá para
--    disputar o volume total levantado (kg) ou a maior sequência de dias seguidos no período.
-- 2) Meta coletiva (opcional, só em dias ou volume): o grupo soma os pontos de todos e busca um
--    número juntos; o placar individual continua.
-- 3) Ranking de amigos por período (semana ou mês) e métrica (dias, volume, sequência), só com
--    quem compartilha a atividade, como o ranking da semana que já existia.
--
-- A regra de "dia treinado" é a mesma de training_days() (início do treino, primeira série ou
-- fim, no fuso de Brasília), mas por usuário: training_days() é security definer sobre todos os
-- usuários e não aceita filtro antes do cálculo, caro demais para chamar uma vez por participante.

create or replace function public.user_training_days(p_user uuid, p_from date, p_to date)
returns table (td_day date)
language sql
stable
security definer
set search_path = public
as $$
  select d.day
  from (
    select distinct coalesce(
      (coalesce(w.started_at, s.first_set_at, w.finished_at) at time zone 'America/Sao_Paulo')::date,
      w.workout_date
    ) as day
    from public.workouts w
    left join lateral (
      select min(es.updated_at) as first_set_at
      from public.exercise_sets es
      where es.workout_id = w.id and es.completed
    ) s on true
    where w.user_id = p_user
      and (w.completed or w.finished_at is not null or s.first_set_at is not null)
  ) d
  where d.day between p_from and p_to;
$$;
revoke execute on function public.user_training_days(uuid, date, date) from public, anon, authenticated;

-- Pontuação de uma pessoa num período, por métrica: 'dias' (dias treinados), 'volume' (kg de
-- carga × repetições das séries concluídas) ou 'sequencia' (mais dias seguidos treinados).
create or replace function public.metric_score(p_user uuid, p_from date, p_to date, p_metric text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select case p_metric
    when 'volume' then (
      select coalesce(round(sum(es.carga * es.reps)), 0)::int
      from public.workouts w
      join public.exercise_sets es on es.workout_id = w.id
      where w.user_id = p_user and w.workout_date between p_from and p_to
        and es.completed and es.carga > 0 and es.reps > 0
    )
    when 'sequencia' then (
      select coalesce(max(run_len), 0)::int
      from (
        select count(*) as run_len
        from (
          select t.td_day, t.td_day - (row_number() over (order by t.td_day))::int as grp
          from public.user_training_days(p_user, p_from, p_to) t
        ) g
        group by g.grp
      ) r
    )
    else (select count(*)::int from public.user_training_days(p_user, p_from, p_to))
  end;
$$;
revoke execute on function public.metric_score(uuid, date, date, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Desafios: métrica e meta coletiva
-- ---------------------------------------------------------------------------
alter table public.challenges
  add column if not exists metric text not null default 'dias' check (metric in ('dias', 'volume', 'sequencia')),
  add column if not exists team_goal int check (team_goal is null or team_goal between 1 and 1000000);

alter table public.challenges drop constraint if exists challenges_team_goal_metric;
alter table public.challenges
  add constraint challenges_team_goal_metric check (team_goal is null or metric in ('dias', 'volume'));

-- Criar com métrica e meta coletiva. A create_challenge antiga segue valendo (dias, sem meta).
create or replace function public.create_challenge_v2(
  p_title text, p_start date, p_end date, p_metric text default 'dias', p_team_goal int default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
  code text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_metric not in ('dias', 'volume', 'sequencia') then raise exception 'invalid_metric'; end if;
  if p_team_goal is not null and (p_metric = 'sequencia' or p_team_goal < 1 or p_team_goal > 1000000) then
    raise exception 'invalid_team_goal';
  end if;
  if (select count(*) from public.challenges c
      where c.owner_id = uid and c.end_date >= (now() at time zone 'America/Sao_Paulo')::date) >= 5 then
    raise exception 'too_many_challenges';
  end if;

  loop
    code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.challenges c where c.invite_code = code);
  end loop;

  insert into public.challenges (owner_id, title, invite_code, start_date, end_date, metric, team_goal)
  values (uid, btrim(p_title), code, p_start, p_end, p_metric, p_team_goal)
  returning id into new_id;

  insert into public.challenge_members (challenge_id, user_id) values (new_id, uid);
  return new_id;
end;
$$;
revoke execute on function public.create_challenge_v2(text, date, date, text, int) from public, anon;
grant execute on function public.create_challenge_v2(text, date, date, text, int) to authenticated;

-- Meus desafios: três colunas novas (métrica, meta coletiva e o total do grupo). Muda a lista
-- de colunas de saída, então a função é recriada.
drop function if exists public.my_challenges();
create function public.my_challenges()
returns table (
  ch_id uuid,
  ch_title text,
  ch_code text,
  ch_start date,
  ch_end date,
  ch_members bigint,
  ch_score int,
  ch_rank int,
  ch_metric text,
  ch_team_goal int,
  ch_team_total int
)
language sql
stable
security definer
set search_path = public
as $$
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
    where cm.role = 'member' and not public.is_deactivated(cm.user_id)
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
           where x.challenge_id = mine.id and x.role = 'member' and not public.is_deactivated(x.user_id)),
         r.score, r.rk, mine.metric, mine.team_goal, coalesce(t.total, 0)
  from mine
  left join ranked r on r.challenge_id = mine.id and r.user_id = auth.uid()
  left join totals t on t.challenge_id = mine.id
  order by mine.end_date >= (now() at time zone 'America/Sao_Paulo')::date desc, mine.end_date;
$$;
revoke execute on function public.my_challenges() from public, anon;
grant execute on function public.my_challenges() to authenticated;

-- Placar: mesmas colunas, agora pela métrica do desafio.
create or replace function public.challenge_leaderboard(p_id uuid)
returns table (lb_name text, lb_score int, lb_rank int, lb_is_me boolean)
language sql
stable
security definer
set search_path = public, auth
as $$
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
    where cm.role = 'member' and not public.is_deactivated(cm.user_id)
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
$$;

-- ---------------------------------------------------------------------------
-- Ranking de amigos por período e métrica. Só entram quem compartilha a atividade e contas
-- ativas; a própria pessoa sempre aparece. Semana = últimos 7 dias; mês = do dia 1 até hoje.
-- ---------------------------------------------------------------------------
create or replace function public.friend_leaderboard(p_period text, p_metric text)
returns table (lb_name text, lb_score int, lb_is_me boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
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
      where coalesce(fp.share_activity, true) and not public.is_deactivated(r.other)
    )
    select case when p.me then ''::text else public.friend_display_name(p.pid) end,
           public.metric_score(p.pid, v_from, today, p_metric),
           p.me
    from people p
    order by 2 desc, 1;
end;
$$;
revoke execute on function public.friend_leaderboard(text, text) from public, anon;
grant execute on function public.friend_leaderboard(text, text) to authenticated;
