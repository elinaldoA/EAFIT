-- Cutucar um amigo: "bora treinar?". A pessoa toca em "Cutucar" na lista de amigos e o amigo
-- recebe um push. Regras para não virar incômodo:
--   * só entre amigos aceitos (e contas ativas);
--   * no máximo 1 cutucada por amigo por dia e 5 por dia no total (dia de Brasília);
--   * não cutuca quem já treinou hoje, quem está em modo pausa (user_metadata.pausedUntil)
--     nem quem desligou o recurso (user_metadata.friendNudges = false);
--   * o push sai pela edge function friend-nudge-push, que lê a última cutucada gravada aqui.

create table if not exists public.friend_nudges (
  id bigint generated always as identity primary key,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  pushed_at timestamptz
);
create index if not exists friend_nudges_from_idx on public.friend_nudges (from_user, created_at desc);
create index if not exists friend_nudges_to_idx on public.friend_nudges (to_user);

-- Sem policies: o app não lê nem escreve direto; só pela função abaixo e pela edge function.
alter table public.friend_nudges enable row level security;

create or replace function public.nudge_friend(p_id bigint)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  v_other uuid;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_meta jsonb;
  v_paused text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;

  select case when f.requester_id = uid then f.addressee_id else f.requester_id end into v_other
  from public.friendships f
  where f.id = p_id and f.status = 'accepted' and uid in (f.requester_id, f.addressee_id);
  if v_other is null or not public.are_friends(uid, v_other) then raise exception 'not_authorized'; end if;

  select u.raw_user_meta_data into v_meta from auth.users u where u.id = v_other;
  if coalesce(v_meta->>'friendNudges', 'true') = 'false' then raise exception 'nudges_off'; end if;
  v_paused := coalesce(v_meta->>'pausedUntil', '');
  if v_paused <> '' and v_paused >= v_today::text then raise exception 'friend_paused'; end if;
  if exists (select 1 from public.user_training_days(v_other, v_today, v_today)) then raise exception 'already_trained'; end if;

  if exists (
    select 1 from public.friend_nudges n
    where n.from_user = uid and n.to_user = v_other
      and (n.created_at at time zone 'America/Sao_Paulo')::date = v_today
  ) then raise exception 'already_nudged'; end if;
  if (select count(*) from public.friend_nudges n
      where n.from_user = uid and (n.created_at at time zone 'America/Sao_Paulo')::date = v_today) >= 5 then
    raise exception 'too_many_nudges';
  end if;

  insert into public.friend_nudges (from_user, to_user) values (uid, v_other);
  return 'ok';
end;
$$;

revoke execute on function public.nudge_friend(bigint) from public, anon;
grant execute on function public.nudge_friend(bigint) to authenticated;
