-- Rankings e listas da semana de corrida e caminhada escondem contas
-- desativadas, banidas ou bloqueadas, como o ciclismo já faz
-- (ride_ranking_hidden). A própria pessoa continua se vendo. Pode rodar mais de
-- uma vez.

CREATE OR REPLACE FUNCTION public.run_friends_week()
 RETURNS TABLE(rw_name text, rw_is_me boolean, rw_meters bigint, rw_runs bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  monday date := today - ((extract(isodow from today)::int) - 1);
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
    with people as (
      select uid as id
      union
      select case when f.requester_id = uid then f.addressee_id else f.requester_id end
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = uid or f.addressee_id = uid)
    )
    select public.friend_display_name(p.id), p.id = uid,
           coalesce(sum(r.distance_m), 0)::bigint, count(r.id)::bigint
    from people p
    left join public.runs r on r.user_id = p.id and r.run_date >= monday and r.run_date <= today
      and (p.id = uid or r.visibility = 'amigos')
    where p.id = uid
       or (coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = p.id), true)
           and not public.ride_ranking_hidden(p.id))
    group by p.id
    order by 3 desc, 2 desc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.walk_friends_week()
 RETURNS TABLE(ww_name text, ww_is_me boolean, ww_steps bigint, ww_minutes bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  monday date := today - ((extract(isodow from today)::int) - 1);
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
    with people as (
      select uid as id
      union
      select case when f.requester_id = uid then f.addressee_id else f.requester_id end
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = uid or f.addressee_id = uid)
    )
    select public.friend_display_name(p.id), p.id = uid,
           coalesce(sum(coalesce(w.steps, round(w.distance_m / 0.75)::int)), 0)::bigint,
           (coalesce(sum(w.duration_s), 0) / 60)::bigint
    from people p
    left join public.walks w on w.user_id = p.id and w.walk_date >= monday and w.walk_date <= today
      and (p.id = uid or w.visibility = 'amigos')
    where p.id = uid
       or (coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = p.id), true)
           and not public.ride_ranking_hidden(p.id))
    group by p.id
    order by 3 desc, 2 desc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.run_challenge_ranking(p_id uuid)
 RETURNS TABLE(rcr_name text, rcr_is_me boolean, rcr_value numeric, rcr_rank integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  c public.run_challenges;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into c from public.run_challenges where id = p_id and active;
  if not found or not exists (select 1 from public.run_challenge_members m where m.challenge_id = p_id and m.user_id = uid) then
    raise exception 'not_found';
  end if;
  return query
    with scores as (
      select m.user_id, public.run_challenge_value(c.metric, m.user_id, c.start_date, c.end_date) as val
      from public.run_challenge_members m
      where m.challenge_id = p_id
        and (m.user_id = uid or not public.ride_ranking_hidden(m.user_id))
    ),
    ranked as (
      select s.user_id, s.val, rank() over (order by s.val desc)::int as rk,
             row_number() over (order by s.val desc, public.friend_display_name(s.user_id))::int as pos
      from scores s
    )
    select public.friend_display_name(r.user_id), r.user_id = uid, r.val, r.rk
    from ranked r
    where r.pos <= 50 or r.user_id = uid
    order by r.pos;
end;
$function$;

CREATE OR REPLACE FUNCTION public.walk_challenge_ranking(p_id uuid)
 RETURNS TABLE(wcr_name text, wcr_is_me boolean, wcr_value numeric, wcr_rank integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  c public.walk_challenges;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into c from public.walk_challenges where id = p_id and active;
  if not found or not exists (select 1 from public.walk_challenge_members m where m.challenge_id = p_id and m.user_id = uid) then
    raise exception 'not_found';
  end if;
  return query
    with scores as (
      select m.user_id, public.walk_challenge_value(c.metric, m.user_id, c.start_date, c.end_date) as val
      from public.walk_challenge_members m
      where m.challenge_id = p_id
        and (m.user_id = uid or not public.ride_ranking_hidden(m.user_id))
    ),
    ranked as (
      select s.user_id, s.val, rank() over (order by s.val desc)::int as rk,
             row_number() over (order by s.val desc, public.friend_display_name(s.user_id))::int as pos
      from scores s
    )
    select public.friend_display_name(r.user_id), r.user_id = uid, r.val, r.rk
    from ranked r
    where r.pos <= 50 or r.user_id = uid
    order by r.pos;
end;
$function$;

CREATE OR REPLACE FUNCTION public.run_club_ranking(p_club uuid, p_period text DEFAULT 'week'::text)
 RETURNS TABLE(cr_name text, cr_is_me boolean, cr_meters bigint, cr_runs bigint, cr_hidden boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  since date;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.run_club_members m where m.club_id = p_club and m.user_id = uid) then
    raise exception 'not_found';
  end if;
  since := case when p_period = 'month' then date_trunc('month', today)::date
                else today - ((extract(isodow from today)::int) - 1) end;
  return query
    select public.friend_display_name(m.user_id), m.user_id = uid,
           case when m.hidden then 0 else coalesce(sum(r.distance_m), 0)::bigint end,
           case when m.hidden then 0 else count(r.id)::bigint end,
           m.hidden
    from (
      select m0.user_id,
             m0.user_id <> uid
               and not coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = m0.user_id), true) as hidden
      from public.run_club_members m0
      where m0.club_id = p_club and (m0.user_id = uid or not public.ride_ranking_hidden(m0.user_id))
    ) m
    left join public.runs r on r.user_id = m.user_id and not m.hidden
      and r.run_date >= since and r.run_date <= today
      and (m.user_id = uid or r.visibility = 'amigos')
    group by m.user_id, m.hidden
    order by 5 asc, 3 desc, 2 desc;
end;
$function$;

CREATE OR REPLACE FUNCTION public.segment_leaderboard(p_segment uuid)
 RETURNS TABLE(sl_name text, sl_is_me boolean, sl_seconds integer, sl_date date, sl_rank integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  uid uuid := auth.uid();
  owner uuid;
  vis text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select s.user_id, s.visibility into owner, vis from public.segments s where s.id = p_segment;
  if owner is null then return; end if;
  if owner <> uid and not (vis = 'amigos' and public.are_friends(uid, owner)) then return; end if;
  return query
    with best as (
      select distinct on (e.user_id) e.user_id, e.seconds, e.run_date
      from public.segment_efforts e
      join public.runs r on r.id = e.run_id
      where e.segment_id = p_segment
        and (e.user_id = uid or not public.ride_ranking_hidden(e.user_id))
        and (e.user_id = uid
             or (r.visibility = 'amigos'
                 and public.are_friends(uid, e.user_id)
                 and coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = e.user_id), true)))
      order by e.user_id, e.seconds asc, e.run_date asc
    )
    select case when b.user_id = uid then null else public.friend_display_name(b.user_id) end,
           b.user_id = uid, b.seconds, b.run_date,
           (rank() over (order by b.seconds asc))::int
    from best b
    order by b.seconds asc
    limit 20;
end;
$function$;
