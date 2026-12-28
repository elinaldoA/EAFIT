-- Avisos dos clubes do EAFIT Run:
--  * join: alguém entrou no clube (avisa o dono; sair e entrar de novo não repete);
--  * owner: o dono saiu e passou o clube para você;
--  * closed: o dono encerrou o clube (avisa os outros membros);
--  * goal: o clube bateu a meta de km do mês (uma vez por mês, para todos).
-- Cada evento grava o aviso no sino (kind 'club_*', dados em `data` para o app
-- traduzir). O push sai pela edge function run-social-push, chamada pelo app.

-- club_id sem FK de propósito: o aviso de clube encerrado sobrevive ao clube.
create table if not exists public.run_club_events (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('join', 'owner', 'closed', 'goal')),
  club_id uuid not null,
  club_name text not null,
  goal_km integer,
  period date,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  pushed_at timestamptz
);
create unique index if not exists run_club_events_join_idx
  on public.run_club_events (club_id, from_user) where kind = 'join';
create unique index if not exists run_club_events_goal_idx
  on public.run_club_events (club_id, period, to_user) where kind = 'goal';
create index if not exists run_club_events_from_idx on public.run_club_events (from_user, created_at desc);
create index if not exists run_club_events_to_idx on public.run_club_events (to_user);

-- Sem policies: o app não lê nem escreve direto.
alter table public.run_club_events enable row level security;
revoke all on public.run_club_events from anon, authenticated;

create or replace function public.run_club_emit(
  p_kind text, p_club uuid, p_club_name text, p_from uuid, p_to uuid, p_goal integer default null, p_period date default null)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  who text := coalesce(nullif(public.friend_display_name(p_from), ''), 'Um amigo');
  event_id bigint;
  v_title text;
  v_body text;
begin
  insert into public.run_club_events (kind, club_id, club_name, goal_km, period, from_user, to_user)
  values (p_kind, p_club, p_club_name, p_goal, p_period, p_from, p_to)
  on conflict do nothing
  returning id into event_id;
  if event_id is null then return; end if;

  if p_kind = 'join' then
    v_title := '🏃 ' || who || ' entrou no clube ' || p_club_name;
    v_body := 'Veja o ranking do clube na aba Desafios.';
  elsif p_kind = 'owner' then
    v_title := '👑 Você agora cuida do clube ' || p_club_name;
    v_body := who || ' saiu e passou o clube para você.';
  elsif p_kind = 'closed' then
    v_title := 'O clube ' || p_club_name || ' foi encerrado';
    v_body := who || ' encerrou o clube.';
  else
    v_title := '🎉 O clube ' || p_club_name || ' bateu a meta do mês!';
    v_body := p_goal || ' km juntos. Parabéns!';
  end if;

  insert into public.user_notifications (user_id, kind, title, body, data)
  values (p_to, 'club_' || p_kind, v_title, v_body,
          jsonb_build_object('name', who, 'club', p_club_name, 'goal', p_goal));
end;
$$;
revoke all on function public.run_club_emit(text, uuid, text, uuid, uuid, integer, date) from public, anon, authenticated;

create or replace function public.run_club_member_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.run_clubs;
begin
  select * into c from public.run_clubs where id = new.club_id;
  if found and c.owner_id <> new.user_id then
    perform public.run_club_emit('join', c.id, c.name, new.user_id, c.owner_id);
  end if;
  return null;
end;
$$;

-- Só quando é o próprio dono agindo (auth.uid): exclusão de conta não avisa.
create or replace function public.run_club_owner_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_id <> old.owner_id and auth.uid() = old.owner_id then
    perform public.run_club_emit('owner', new.id, new.name, old.owner_id, new.owner_id);
  end if;
  return null;
end;
$$;

create or replace function public.run_club_closed_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() = old.owner_id then
    perform public.run_club_emit('closed', old.id, old.name, old.owner_id, m.user_id)
    from public.run_club_members m
    where m.club_id = old.id and m.user_id <> old.owner_id;
  end if;
  return old;
end;
$$;

-- Corrida nova que leva o clube até a meta. Soma o mesmo que o ranking mostra aos
-- colegas: corridas 'amigos' de quem não desligou o compartilhamento.
create or replace function public.run_club_goal_notify()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  since date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
  c record;
  meters bigint;
begin
  if new.visibility <> 'amigos' or new.run_date < since or new.run_date > today then return null; end if;
  begin
    for c in
      select k.id, k.name, k.goal_km
      from public.run_club_members m join public.run_clubs k on k.id = m.club_id
      where m.user_id = new.user_id and k.goal_km is not null
    loop
      continue when exists (select 1 from public.run_club_events e where e.kind = 'goal' and e.club_id = c.id and e.period = since);
      select coalesce(sum(r.distance_m), 0) into meters
      from public.run_club_members m
      join public.runs r on r.user_id = m.user_id
      where m.club_id = c.id and r.visibility = 'amigos' and r.run_date >= since and r.run_date <= today
        and coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = m.user_id), true);
      if meters >= c.goal_km * 1000 then
        perform public.run_club_emit('goal', c.id, c.name, new.user_id, m.user_id, c.goal_km, since)
        from public.run_club_members m where m.club_id = c.id;
      end if;
    end loop;
  exception when others then
    -- o aviso nunca pode impedir a corrida de ser salva
    raise warning 'run_club_goal_notify: %', sqlerrm;
  end;
  return null;
end;
$$;

revoke all on function public.run_club_member_notify() from public, anon, authenticated;
revoke all on function public.run_club_owner_notify() from public, anon, authenticated;
revoke all on function public.run_club_closed_notify() from public, anon, authenticated;
revoke all on function public.run_club_goal_notify() from public, anon, authenticated;

drop trigger if exists run_club_members_notify on public.run_club_members;
create trigger run_club_members_notify after insert on public.run_club_members
  for each row execute function public.run_club_member_notify();
drop trigger if exists run_clubs_owner_notify on public.run_clubs;
create trigger run_clubs_owner_notify after update of owner_id on public.run_clubs
  for each row execute function public.run_club_owner_notify();
drop trigger if exists run_clubs_closed_notify on public.run_clubs;
create trigger run_clubs_closed_notify before delete on public.run_clubs
  for each row execute function public.run_club_closed_notify();
drop trigger if exists runs_club_goal_notify on public.runs;
create trigger runs_club_goal_notify after insert on public.runs
  for each row execute function public.run_club_goal_notify();
