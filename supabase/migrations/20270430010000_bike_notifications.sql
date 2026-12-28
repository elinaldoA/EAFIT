-- EAFIT Bike nas notificações automáticas.
--
-- Até aqui o banco tratava 'ciclismo' como musculação: quem pedala recebia os
-- avisos de treino. Agora é um esporte próprio, com regras no mesmo padrão das de
-- corrida e caminhada (horário, dias e textos se editam no painel):
--  * bike_week     — segunda de manhã: km e pedais da semana passada.
--  * bike_first    — cadastrou há 2 a 14 dias e nunca registrou um pedal.
--  * bike_goal     — quinta e sexta: faltam 1 km ou mais para a meta semanal
--                    (user_metadata.bikeWeeklyKm), para quem pedalou em 28 dias.
--  * bike_comeback — o último pedal foi há 8 a 35 dias.
--
-- engagement_candidates não é copiada: a atual vira engagement_candidates_sport e
-- a nova trata só os tipos do Bike, repassando o resto.

create or replace function public.user_sport(md jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select case md->>'esporte'
           when 'corrida' then 'corrida'
           when 'caminhada' then 'caminhada'
           when 'ciclismo' then 'ciclismo'
           else 'musculacao' end;
$$;

alter table public.engagement_rules drop constraint if exists engagement_rules_sport_check;
alter table public.engagement_rules add constraint engagement_rules_sport_check
  check (sport in ('musculacao', 'corrida', 'caminhada', 'ciclismo'));

insert into public.engagement_rules (kind, label, description, variables, priority, send_hour, weekdays, cooldown_days, title, body, title_en, body_en, sport)
values
  ('bike_week', 'Resumo da semana de pedal',
   'Na segunda, para quem pedalou na semana passada (segunda a domingo) e somou pelo menos 1 km.',
   '{nome}, {km}, {pedais}', 56, 9, '{1}', 6,
   '🚴 Sua semana de pedal',
   '{nome}, na semana passada você pedalou {km} km em {pedais} pedal(is). Veja o resumo e bora para mais uma semana!',
   '🚴 Your riding week',
   '{nome}, last week you rode {km} km in {pedais} ride(s). Check your summary and let''s go for another week!',
   'ciclismo'),
  ('bike_first', 'Primeiro pedal',
   'Para quem se cadastrou há 2 a 14 dias e ainda não registrou nenhum pedal.',
   '{nome}', 59, 10, null, 5,
   '🚴 Seu primeiro pedal te espera',
   '{nome}, abra a aba Pedalar e saia com o GPS ligado: o app mede a distância, a velocidade e a subida.',
   '🚴 Your first ride is waiting',
   '{nome}, open the Ride tab and head out with GPS on: the app measures distance, speed and climbing.',
   'ciclismo'),
  ('bike_goal', 'Meta semanal de km (pedal)',
   'Quinta e sexta, para quem definiu meta de km por semana (Perfil), pedalou nos últimos 28 dias e ainda falta 1 km ou mais.',
   '{nome}, {feitos}, {meta}, {faltam}', 33, 18, '{4,5}', 6,
   '🎯 Faltam {faltam} km pra sua meta',
   'Você pedalou {feitos} de {meta} km nesta semana. Ainda dá tempo de fechar!',
   '🎯 {faltam} km to go for your goal',
   'You rode {feitos} of {meta} km this week. There is still time to close it out!',
   'ciclismo'),
  ('bike_comeback', 'Voltar a pedalar',
   'Para quem já pedalou e o último pedal foi há 8 a 35 dias.',
   '{nome}, {dias}', 63, 11, null, 7,
   '🚴 Que tal um pedal?',
   '{nome}, faz {dias} dias do seu último pedal. Uma volta curta já retoma o ritmo!',
   '🚴 How about a ride?',
   '{nome}, it has been {dias} days since your last ride. A short spin gets you back on track!',
   'ciclismo')
on conflict (kind) do nothing;

do $$
begin
  if to_regprocedure('public.engagement_candidates_sport(text, boolean)') is null then
    alter function public.engagement_candidates(text, boolean) rename to engagement_candidates_sport;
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
  if rule_kind not in ('bike_week', 'bike_first', 'bike_goal', 'bike_comeback') then
    return query select * from public.engagement_candidates_sport(rule_kind, ignore_hour);
    return;
  end if;

  select * into r from public.engagement_rules er where er.kind = rule_kind;
  if not found or not r.enabled then return; end if;

  if rule_kind = 'bike_week' then
    -- Pedais privados contam: o resumo é só da própria pessoa.
    return query
      with week as (
        select p.user_id as uid, sum(p.distance_m) as meters, count(*) as total
        from public.rides p
        where p.ride_date between week_start - 7 and week_start - 1
        group by p.user_id
        having sum(p.distance_m) >= 1000
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('km', public.km_text(w.meters, e.md), 'pedais', w.total)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join week w on w.uid = e.uid;

  elsif rule_kind = 'bike_first' then
    return query
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             '{}'::jsonb
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join auth.users u on u.id = e.uid
      where (u.created_at at time zone 'America/Sao_Paulo')::date between today - 14 and today - 2
        and not exists (select 1 from public.rides p where p.user_id = e.uid);

  elsif rule_kind = 'bike_goal' then
    -- A meta é um campo livre do perfil: só vale se for um número.
    return query
      with goals as (
        select e.uid, e.md,
               case when e.md->>'bikeWeeklyKm' ~ '^[0-9]{1,4}(\.[0-9]+)?$'
                    then (e.md->>'bikeWeeklyKm')::numeric end as goal_km
        from public.engagement_eligible(rule_kind, r.cooldown_days) e
      ),
      week as (
        select p.user_id as uid, sum(p.distance_m) as meters
        from public.rides p
        where p.ride_date between week_start and today
        group by p.user_id
      )
      select g.uid,
             coalesce(nullif(btrim(g.md->>'apelido'), ''), nullif(btrim(g.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object(
               'feitos', public.km_text(coalesce(w.meters, 0), g.md),
               'meta', public.km_text(g.goal_km * 1000, g.md),
               'faltam', public.km_text(g.goal_km * 1000 - coalesce(w.meters, 0), g.md))
      from goals g
      left join week w on w.uid = g.uid
      where g.goal_km between 5 and 1000
        and g.goal_km * 1000 - coalesce(w.meters, 0) >= 1000
        and exists (select 1 from public.rides p where p.user_id = g.uid and p.ride_date >= today - 28);

  elsif rule_kind = 'bike_comeback' then
    return query
      with last_ride as (
        select p.user_id as uid, max(p.ride_date) as last_day
        from public.rides p
        group by p.user_id
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('dias', today - l.last_day)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join last_ride l on l.uid = e.uid
      where today - l.last_day between 8 and 35;
  end if;
end;
$function$;

revoke execute on function public.engagement_candidates_sport(text, boolean) from public, anon, authenticated;
revoke execute on function public.engagement_candidates(text, boolean) from public, anon, authenticated;
grant execute on function public.engagement_candidates(text, boolean) to service_role;
