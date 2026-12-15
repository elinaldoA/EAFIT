-- EAFIT Walk: notificações e e-mail semanal.
--
-- Regras de engajamento (engagement_rules, painel admin → Notificações), todas do
-- esporte 'caminhada': só chegam a quem está no módulo Walk (a elegibilidade
-- já filtra pelo esporte da regra). Horário, dias e textos se editam no painel.
--  * walk_week     — segunda de manhã: passos e caminhadas da semana passada.
--  * walk_today    — fim da tarde, para quem caminhou nas últimas 2 semanas e
--                    ainda não caminhou hoje.
--  * walk_first    — cadastrou há 2 a 14 dias e nunca registrou uma caminhada.
--  * walk_comeback — a última caminhada foi há 8 a 35 dias.
-- Também cria email_walk_week(), base do e-mail semanal de quem caminha
-- (send-weekly-emails).
--
-- engagement_candidates é recriada a partir da versão de produção, com os tipos novos.

insert into public.engagement_rules (kind, label, description, variables, priority, send_hour, weekdays, cooldown_days, title, body, title_en, body_en, sport)
values
  ('walk_week', 'Resumo da semana de caminhada',
   'Na segunda, para quem caminhou na semana passada (segunda a domingo) e somou pelo menos 1.000 passos: passos e caminhadas.',
   '{nome}, {passos}, {km}, {caminhadas}', 55, 9, '{1}', 6,
   '🚶 Sua semana de caminhada',
   '{nome}, na semana passada você deu {passos} passos em {caminhadas} caminhada(s). Veja o resumo e bora para mais uma semana!',
   '🚶 Your walking week',
   '{nome}, last week you took {passos} steps in {caminhadas} walk(s). Check your summary and let''s go for another week!',
   'caminhada'),
  ('walk_today', 'Lembrete de caminhar',
   'No fim da tarde, para quem caminhou nas últimas 2 semanas e ainda não caminhou hoje.',
   '{nome}', 60, 18, null, 2,
   '🚶 Que tal uma caminhada hoje?',
   '{nome}, ainda dá tempo de bater a meta de passos de hoje. Calce o tênis e vá!',
   '🚶 How about a walk today?',
   '{nome}, there is still time to hit today''s step goal. Lace up and go!',
   'caminhada'),
  ('walk_first', 'Primeira caminhada',
   'Para quem se cadastrou há 2 a 14 dias e ainda não registrou nenhuma caminhada.',
   '{nome}', 58, 10, null, 5,
   '🚶 Sua primeira caminhada te espera',
   '{nome}, caminhe com o GPS ligado ou registre à mão: a meta do dia e a sua sequência começam aqui.',
   '🚶 Your first walk is waiting',
   '{nome}, walk with GPS on or log it by hand: your daily goal and streak start here.',
   'caminhada'),
  ('walk_comeback', 'Volta a caminhar',
   'A última caminhada foi há 8 a 35 dias.',
   '{nome}, {dias}', 62, 17, null, 10,
   '🚶 Sentimos sua falta nas caminhadas',
   '{nome}, faz {dias} dias desde a última caminhada. Uma voltinha de 10 minutos já retoma o ritmo!',
   '🚶 We miss your walks',
   '{nome}, it has been {dias} days since your last walk. Even 10 minutes gets you back on track!',
   'caminhada')
on conflict (kind) do nothing;

create or replace function public.engagement_candidates(rule_kind text, ignore_hour boolean DEFAULT false)
 RETURNS TABLE(user_id uuid, nome text, vars jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  week_start date := today - ((extract(dow from today)::int + 6) % 7);
  r public.engagement_rules%rowtype;
begin
  if rule_kind not in ('protein_today', 'progress_photo', 'dormant', 'run_week', 'run_first', 'run_streak', 'run_goal', 'run_comeback', 'run_today', 'walk_week', 'walk_today', 'walk_first', 'walk_comeback') then
    return query select * from public.engagement_candidates_base(rule_kind, ignore_hour);
    return;
  end if;

  select * into r from public.engagement_rules er where er.kind = rule_kind;
  if not found or not r.enabled then return; end if;

  if rule_kind = 'protein_today' then
    return query
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             '{}'::jsonb
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      where (select count(*) from public.protein_logs pl
             where pl.user_id = e.uid and pl.amount_g > 0
               and pl.log_date between today - 7 and today - 1) >= 3
        and not exists (select 1 from public.protein_logs pl
                        where pl.user_id = e.uid and pl.log_date = today and pl.amount_g > 0);

  elsif rule_kind = 'progress_photo' then
    return query
      with last_photo as (
        select pp.user_id as uid, max(pp.photo_date) as last_day
        from public.progress_photos pp
        group by pp.user_id
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('dias', today - lp.last_day)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join last_photo lp on lp.uid = e.uid
      where lp.last_day between today - 120 and today - 28;

  elsif rule_kind = 'dormant' then
    -- Mesma regra da tela Sumidos (admin_dormant_candidates com 7 dias), só
    -- até 60 dias sumido: depois disso o push não chega mais a quase ninguém.
    return query
      select d.user_id,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('dias', d.days_away)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join public.dormant_users(7) d on d.user_id = e.uid
      where d.days_away <= 60;

  elsif rule_kind = 'run_week' then
    -- Corridas privadas contam: o resumo é só da própria pessoa.
    return query
      with week as (
        select ru.user_id as uid, sum(ru.distance_m) as meters, count(*) as total
        from public.runs ru
        where ru.run_date between week_start - 7 and week_start - 1
        group by ru.user_id
        having sum(ru.distance_m) >= 1000
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('km', public.km_text(w.meters, e.md), 'corridas', w.total)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join week w on w.uid = e.uid;

  elsif rule_kind = 'run_first' then
    return query
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             '{}'::jsonb
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join auth.users u on u.id = e.uid
      where (u.created_at at time zone 'America/Sao_Paulo')::date between today - 14 and today - 2
        and not exists (select 1 from public.runs ru where ru.user_id = e.uid);

  elsif rule_kind = 'run_streak' then
    -- Semanas seguidas com corrida até a semana passada (semana = segunda a
    -- domingo, contada em número de semanas desde uma segunda qualquer).
    return query
      with weeks as (
        select ru.user_id as uid, ((ru.run_date - date '2000-01-03') / 7) as wk
        from public.runs ru
        where ru.run_date < week_start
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
        and not exists (select 1 from public.runs ru where ru.user_id = e.uid and ru.run_date >= week_start);

  elsif rule_kind = 'run_goal' then
    -- A meta vem do perfil (user_metadata.runWeeklyKm, livre para o usuário
    -- escrever): só vale se for um número, senão a conversão quebraria a consulta.
    return query
      with goals as (
        select e.uid, e.md,
               case when e.md->>'runWeeklyKm' ~ '^[0-9]{1,3}(\.[0-9]+)?$'
                    then (e.md->>'runWeeklyKm')::numeric end as goal_km
        from public.engagement_eligible(rule_kind, r.cooldown_days) e
      ),
      week as (
        select ru.user_id as uid, sum(ru.distance_m) as meters
        from public.runs ru
        where ru.run_date between week_start and today
        group by ru.user_id
      )
      select g.uid,
             coalesce(nullif(btrim(g.md->>'apelido'), ''), nullif(btrim(g.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object(
               'feitos', public.km_text(coalesce(w.meters, 0), g.md),
               'meta', public.km_text(g.goal_km * 1000, g.md),
               'faltam', public.km_text(g.goal_km * 1000 - coalesce(w.meters, 0), g.md))
      from goals g
      left join week w on w.uid = g.uid
      where g.goal_km between 1 and 300
        and g.goal_km * 1000 - coalesce(w.meters, 0) >= 1000
        and exists (select 1 from public.runs ru where ru.user_id = g.uid and ru.run_date >= today - 28);

  elsif rule_kind = 'run_comeback' then
    return query
      with last_run as (
        select ru.user_id as uid, max(ru.run_date) as last_day
        from public.runs ru
        group by ru.user_id
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('dias', today - lr.last_day)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join last_run lr on lr.uid = e.uid
      where today - lr.last_day between 8 and 35;
  elsif rule_kind = 'run_today' then
    -- Dia de correr no programa da pessoa (run_day_planned espelha program.js)
    -- e ainda sem corrida hoje.
    return query
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             '{}'::jsonb
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      where public.run_day_planned(e.md, today)
        and not exists (select 1 from public.runs ru where ru.user_id = e.uid and ru.run_date = today);
  elsif rule_kind = 'walk_week' then
    -- Caminhadas privadas contam: o resumo é só da própria pessoa.
    return query
      with week as (
        select w.user_id as uid,
               sum(coalesce(w.steps, round(w.distance_m / 0.75)))::bigint as steps,
               sum(w.distance_m)::bigint as meters,
               count(*) as total
        from public.walks w
        where w.walk_date between week_start - 7 and week_start - 1
        group by w.user_id
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object(
               'passos', replace(to_char(wk.steps, 'FM999,999,999'), ',', case when e.md->>'lang' = 'en' then ',' else '.' end),
               'km', public.km_text(wk.meters, e.md),
               'caminhadas', wk.total)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join week wk on wk.uid = e.uid
      where wk.steps >= 1000;
  elsif rule_kind = 'walk_today' then
    -- Quem caminhou nas últimas 2 semanas e ainda não caminhou hoje.
    return query
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             '{}'::jsonb
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      where exists (select 1 from public.walks w where w.user_id = e.uid and w.walk_date between today - 14 and today - 1)
        and not exists (select 1 from public.walks w where w.user_id = e.uid and w.walk_date = today);
  elsif rule_kind = 'walk_first' then
    return query
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             '{}'::jsonb
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join auth.users u on u.id = e.uid
      where (u.created_at at time zone 'America/Sao_Paulo')::date between today - 14 and today - 2
        and not exists (select 1 from public.walks w where w.user_id = e.uid);
  elsif rule_kind = 'walk_comeback' then
    return query
      with last_walk as (
        select w.user_id as uid, max(w.walk_date) as last_day
        from public.walks w
        group by w.user_id
      )
      select e.uid,
             coalesce(nullif(btrim(e.md->>'apelido'), ''), nullif(btrim(e.md->>'nome'), ''), 'Atleta'),
             jsonb_build_object('dias', today - lw.last_day)
      from public.engagement_eligible(rule_kind, r.cooldown_days) e
      join last_walk lw on lw.uid = e.uid
      where today - lw.last_day between 8 and 35;
  end if;
end;
$function$;

revoke execute on function public.engagement_candidates(text, boolean) from public, anon, authenticated;
grant execute on function public.engagement_candidates(text, boolean) to service_role;


-- Passos e caminhadas da semana passada (segunda a domingo) e passos da semana
-- anterior, só de quem somou 1.000 passos ou mais na semana passada.
-- Caminhadas privadas contam: o e-mail é só da pessoa.
create or replace function public.email_walk_week()
returns table (ww_user uuid, ww_steps bigint, ww_walks bigint, ww_meters bigint, ww_prev_steps bigint)
language sql
stable
security definer
set search_path = public
as $$
  with bounds as (
    select ((now() at time zone 'America/Sao_Paulo')::date
            - ((extract(dow from (now() at time zone 'America/Sao_Paulo')::date)::int + 6) % 7)) as monday
  ),
  rows as (
    select w.user_id, w.walk_date, w.distance_m,
           coalesce(w.steps, round(w.distance_m / 0.75))::bigint as steps
    from public.walks w, bounds b
    where w.walk_date >= b.monday - 14 and w.walk_date < b.monday
  )
  select r.user_id,
         coalesce(sum(r.steps) filter (where r.walk_date >= b.monday - 7), 0)::bigint,
         (count(*) filter (where r.walk_date >= b.monday - 7))::bigint,
         coalesce(sum(r.distance_m) filter (where r.walk_date >= b.monday - 7), 0)::bigint,
         coalesce(sum(r.steps) filter (where r.walk_date < b.monday - 7), 0)::bigint
  from rows r, bounds b
  group by r.user_id
  having coalesce(sum(r.steps) filter (where r.walk_date >= b.monday - 7), 0) >= 1000;
$$;

revoke execute on function public.email_walk_week() from public, anon, authenticated;
grant execute on function public.email_walk_week() to service_role;
