-- Avisos que faltavam no Walk e no Bike.
--
--  * walk_streak — 3 dias seguidos ou mais com caminhada registrada e nada hoje.
--  * walk_goal   — quinta e sexta: faltam 10 min ou mais para os 150 min da semana
--                  (WEEKLY_GOAL_MIN no app), para quem caminhou nos últimos 28 dias.
--  * bike_streak — domingo: 3 semanas seguidas ou mais com pedal e nada nesta semana.
--  * bike_today  — fim da tarde, para quem pedalou nas últimas 2 semanas e ainda não hoje.
--  * desafios da comunidade do Walk: desafio novo e ultrapassagem no ranking, como
--    no Run (20270302010000). Quem envia é a send-run-challenge-alerts.
--
-- engagement_candidates não é copiada: a atual vira engagement_candidates_bike e a
-- nova trata só os tipos daqui, repassando o resto.

insert into public.engagement_rules (kind, label, description, variables, priority, send_hour, weekdays, cooldown_days, title, body, title_en, body_en, sport)
values
  ('walk_streak', 'Sequência de caminhada em risco',
   'Para quem registrou caminhada em 3 dias seguidos ou mais, até ontem, e ainda não registrou hoje.',
   '{nome}, {dias}', 54, 19, null, 3,
   '🔥 {dias} dias seguidos caminhando',
   '{nome}, ainda não tem caminhada registrada hoje. Uma voltinha mantém a sequência viva!',
   '🔥 {dias} days of walking in a row',
   '{nome}, there is no walk logged today yet. A short one keeps your streak alive!',
   'caminhada'),
  ('walk_goal', 'Meta semanal de caminhada',
   'Quinta e sexta, para quem caminhou nos últimos 28 dias e ainda precisa de 10 minutos ou mais para os 150 da semana.',
   '{nome}, {feitos}, {meta}, {faltam}', 34, 18, '{4,5}', 6,
   '🎯 Faltam {faltam} min pra sua meta',
   'Você caminhou {feitos} de {meta} min nesta semana. Ainda dá tempo de fechar!',
   '🎯 {faltam} min to go for your goal',
   'You walked {feitos} of {meta} min this week. There is still time to close it out!',
   'caminhada'),
  ('bike_streak', 'Sequência de pedal em risco',
   'No domingo, para quem pedalou em 3 semanas seguidas ou mais e ainda não pedalou nesta.',
   '{nome}, {semanas}', 29, 18, '{0}', 6,
   '🔥 Sua sequência de {semanas} semanas está em risco',
   '{nome}, você ainda não pedalou nesta semana. Um pedal hoje mantém a sequência viva!',
   '🔥 Your {semanas}-week streak is at risk',
   '{nome}, you have not ridden this week yet. One ride today keeps the streak alive!',
   'ciclismo'),
  ('bike_today', 'Lembrete de pedalar',
   'No fim da tarde, para quem pedalou nas últimas 2 semanas e ainda não pedalou hoje.',
   '{nome}', 61, 18, null, 3,
   '🚴 Que tal um pedal hoje?',
   '{nome}, ainda dá tempo de rodar um pouco hoje. Abra a aba Pedalar e vá!',
   '🚴 How about a ride today?',
   '{nome}, there is still time for a spin today. Open the Ride tab and go!',
   'ciclismo')
on conflict (kind) do nothing;

do $$
begin
  if to_regprocedure('public.engagement_candidates_bike(text, boolean)') is null then
    alter function public.engagement_candidates(text, boolean) rename to engagement_candidates_bike;
  end if;
end;
$$;

create or replace function public.engagement_candidates(rule_kind text, ignore_hour boolean default false)
returns table (user_id uuid, nome text, vars jsonb)
language plpgsql
stable
security definer
set search_path = public, auth
as $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  week_start date := today - ((extract(dow from today)::int + 6) % 7);
  r public.engagement_rules%rowtype;
begin
  if rule_kind not in ('walk_streak', 'walk_goal', 'bike_streak', 'bike_today') then
    return query select * from public.engagement_candidates_bike(rule_kind, ignore_hour);
    return;
  end if;

  select * into r from public.engagement_rules er where er.kind = rule_kind;
  if not found or not r.enabled then return; end if;

  if rule_kind = 'walk_streak' then
    return query
      with days as (
        select distinct w.user_id as uid, w.walk_date as d
        from public.walks w
        where w.walk_date < today
      ),
      islands as (
        select days.uid, days.d,
               days.d - (row_number() over (partition by days.uid order by days.d))::int as grp
        from days
      ),
      streaks as (
        select i.uid, count(*) as n, max(i.d) as last_day
        from islands i
        group by i.uid, i.grp
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('dias', s.n)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join streaks s on s.uid = e.uid
      where s.last_day = today - 1
        and s.n >= 3
        and not exists (select 1 from public.walks w where w.user_id = e.uid and w.walk_date = today);

  elsif rule_kind = 'walk_goal' then
    return query
      with week as (
        select w.user_id as uid, round(sum(w.duration_s) / 60.0)::int as minutes
        from public.walks w
        where w.walk_date between week_start and today
        group by w.user_id
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object(
               'feitos', coalesce(wk.minutes, 0),
               'meta', 150,
               'faltam', 150 - coalesce(wk.minutes, 0))
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      left join week wk on wk.uid = e.uid
      where 150 - coalesce(wk.minutes, 0) >= 10
        and exists (select 1 from public.walks w where w.user_id = e.uid and w.walk_date >= today - 28);

  elsif rule_kind = 'bike_today' then
    return query
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             '{}'::jsonb
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      where exists (select 1 from public.rides p where p.user_id = e.uid and p.ride_date between today - 14 and today - 1)
        and not exists (select 1 from public.rides p where p.user_id = e.uid and p.ride_date = today);

  elsif rule_kind = 'bike_streak' then
    return query
      with weeks as (
        select p.user_id as uid, ((p.ride_date - date '2000-01-03') / 7) as wk
        from public.rides p
        where p.ride_date < week_start
        group by 1, 2
      ),
      islands as (
        select w.uid, w.wk, w.wk - row_number() over (partition by w.uid order by w.wk) as grp
        from weeks w
      ),
      streaks as (
        select i.uid, count(*) as n, max(i.wk) as last_wk
        from islands i
        group by i.uid, i.grp
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('semanas', s.n)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join streaks s on s.uid = e.uid
      where s.last_wk = ((week_start - 7) - date '2000-01-03') / 7
        and s.n >= 3
        and not exists (select 1 from public.rides p where p.user_id = e.uid and p.ride_date >= week_start);
  end if;
end;
$function$;

revoke execute on function public.engagement_candidates_bike(text, boolean) from public, anon, authenticated;
revoke execute on function public.engagement_candidates(text, boolean) from public, anon, authenticated;
grant execute on function public.engagement_candidates(text, boolean) to service_role;

-- Desafios do Walk ----------------------------------------

alter table public.walk_challenges add column if not exists announced_at timestamptz;
alter table public.walk_challenge_members
  add column if not exists last_rank integer,
  add column if not exists alerted_on date;

create or replace function public.walk_challenge_alerts_collect()
returns table (wca_user uuid, wca_kind text, wca_challenge uuid, wca_title text, wca_rank integer)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  walk_open boolean := exists (
    select 1 from public.app_settings s
    where s.key = 'modules' and coalesce(s.value->'enabled', '[]'::jsonb) ? 'caminhada'
  );
begin
  -- 1) Desafios novos: um aviso para cada pessoa do Walk.
  return query
    with fresh as (
      update public.walk_challenges c
      set announced_at = now()
      where walk_open and c.active and c.announced_at is null and c.end_date >= today
      returning c.id, c.title
    )
    select u.id, 'new'::text, f.id, f.title, null::integer
    from fresh f
    cross join auth.users u
    where u.raw_user_meta_data->>'esporte' = 'caminhada';

  -- 2) Ultrapassagens nos desafios em andamento.
  return query
    with running as (
      select c.id, c.title, c.metric, c.start_date, c.end_date
      from public.walk_challenges c
      where c.active and today between c.start_date and c.end_date
    ),
    scores as (
      select m.challenge_id, m.user_id, m.last_rank, m.alerted_on,
             public.walk_challenge_value(r.metric, m.user_id, r.start_date, r.end_date) as val
      from public.walk_challenge_members m
      join running r on r.id = m.challenge_id
    ),
    ranked as (
      select s.*, rank() over (partition by s.challenge_id order by s.val desc)::integer as rk
      from scores s
    ),
    upd as (
      update public.walk_challenge_members m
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

revoke all on function public.walk_challenge_alerts_collect() from public, anon, authenticated;
grant execute on function public.walk_challenge_alerts_collect() to service_role;
