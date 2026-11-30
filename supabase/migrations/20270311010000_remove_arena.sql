-- Remove a EAFIT Arena por completo (XP, missões, ranking, times, chefão, herói).
-- Apaga as funções (e os gatilhos que dependem delas em workouts/runs), as tabelas,
-- as configurações, as medalhas de temporada e o agendamento do fechamento.

do $$
declare r record;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('close-arena-season', 'arena-next-boss');
  end if;

  for r in
    select p.oid::regprocedure::text as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname like 'arena\_%' or p.proname in ('join_arena_ranking', 'leave_arena_ranking', 'ops_close_arena_season', 'ops_arena_next_boss'))
  loop
    execute format('drop function if exists %s cascade', r.sig);
  end loop;
end $$;

drop table if exists public.arena_boss_claims cascade;
drop table if exists public.arena_bosses cascade;
drop table if exists public.arena_season_results cascade;
drop table if exists public.arena_members cascade;
drop table if exists public.arena_seasons cascade;
drop table if exists public.arena_mission_claims cascade;
drop table if exists public.arena_missions cascade;
drop table if exists public.arena_heroes cascade;
drop table if exists public.arena_profiles cascade;
drop table if exists public.arena_xp_events cascade;

delete from public.app_settings where key in ('arena', 'arena_boss_templates');
delete from public.achievements where badge_id like 'arena\_%';
delete from public.user_notifications where title ilike '%arena%' or body ilike '%arena%';
