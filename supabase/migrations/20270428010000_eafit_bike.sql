-- EAFIT Bike (módulo de ciclismo do app, app-react/src/modules/ciclismo):
-- cada pedal gravado vira uma linha aqui. Privado do usuário: lê, grava e apaga
-- só o que é dele. O percurso chega do app já sem os 200 m das pontas e sem as
-- zonas de privacidade.
--
-- client_id é gerado no aparelho: o reenvio de um pedal não duplica.
-- visibility: 'amigos' entra no ranking da semana; 'privado' só conta para a própria pessoa.
-- O módulo nasce fechado: app_settings.modules.enabled só ganha 'ciclismo' quando liberar.

create table if not exists public.rides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null check (char_length(client_id) between 1 and 64),
  ride_date date not null,
  started_at timestamptz not null,
  duration_s integer not null check (duration_s between 1 and 172800),
  distance_m integer not null default 0 check (distance_m between 0 and 1000000),
  max_speed_kmh numeric(5,1) check (max_speed_kmh between 0 and 150),
  elev_gain_m integer check (elev_gain_m between 0 and 20000),
  ride_type text not null default 'estrada' check (ride_type in ('estrada', 'urbano', 'trilha')),
  title text check (char_length(title) <= 80),
  visibility text not null default 'amigos' check (visibility in ('amigos', 'privado')),
  route jsonb not null default '[]'::jsonb check (jsonb_typeof(route) = 'array' and pg_column_size(route) <= 400000),
  elev_profile jsonb not null default '[]'::jsonb check (jsonb_typeof(elev_profile) = 'array' and pg_column_size(elev_profile) <= 60000),
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create index if not exists rides_user_started_idx on public.rides (user_id, started_at desc);

alter table public.rides enable row level security;

drop policy if exists "own all" on public.rides;
create policy "own all" on public.rides
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on public.rides to authenticated;

-- Ranking de km da semana (segunda a domingo, fuso do app) entre mim e os amigos
-- que compartilham atividade, igual a walk_friends_week().
create or replace function public.ride_friends_week()
returns table (rw_name text, rw_is_me boolean, rw_meters bigint, rw_minutes bigint)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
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
           coalesce(sum(r.distance_m), 0)::bigint,
           (coalesce(sum(r.duration_s), 0) / 60)::bigint
    from people p
    left join public.rides r on r.user_id = p.id and r.ride_date >= monday and r.ride_date <= today
      and (p.id = uid or r.visibility = 'amigos')
    where p.id = uid
       or coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = p.id), true)
    group by p.id
    order by 3 desc, 4 desc;
end;
$$;

revoke all on function public.ride_friends_week() from public, anon;
grant execute on function public.ride_friends_week() to authenticated;
