-- Códigos de convite (personal e desafio) mais longos e aleatórios de verdade
-- (gen_random_bytes), com limite de tentativas erradas. Os códigos antigos
-- continuam valendo. Pode rodar mais de uma vez.
--
-- Código errado não usa mais raise: o raise desfaria o registro da tentativa.
-- A função responde HTTP 400 com {"message":"invalid_code"}, que o app
-- publicado entende igual. Por isso o retorno virou jsonb (no sucesso o JSON
-- é idêntico ao de antes).

create table if not exists public.code_attempts (
  id bigint generated always as identity primary key,
  who text not null,
  kind text not null,
  created_at timestamptz not null default now()
);
create index if not exists code_attempts_who_idx on public.code_attempts (who, kind, created_at);
alter table public.code_attempts enable row level security;
revoke all on public.code_attempts from anon, authenticated;

-- Alfabeto sem I, O, 0 e 1 (32 símbolos: o resto da divisão não vicia).
create or replace function public.new_invite_code(p_len integer)
returns text
language plpgsql
volatile
set search_path = public, extensions
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(p_len);
  out text := '';
begin
  for i in 0..p_len - 1 loop
    out := out || substr(alphabet, 1 + get_byte(bytes, i) % 32, 1);
  end loop;
  return out;
end;
$$;

-- Quem está tentando: a conta, ou o IP quando não há login.
create or replace function public.code_attempt_who()
returns text
language sql
stable
set search_path = public
as $$
  select coalesce(auth.uid()::text, host(public.request_ip()));
$$;

-- Até 10 erros por hora e 30 por dia, por tipo de código.
create or replace function public.code_attempts_blocked(p_kind text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_who text := public.code_attempt_who();
begin
  if v_who is null then return false; end if;
  -- um por vez por pessoa: pedidos paralelos não passam juntos pela contagem
  perform pg_advisory_xact_lock(hashtextextended('code:' || p_kind || v_who, 0));
  return (
    select count(*) filter (where a.created_at > now() - interval '1 hour') >= 10 or count(*) >= 30
    from public.code_attempts a
    where a.who = v_who and a.kind = p_kind and a.created_at > now() - interval '1 day'
  );
end;
$$;

create or replace function public.code_attempt_failed(p_kind text)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_who text := public.code_attempt_who();
begin
  if v_who is null then return; end if;
  delete from public.code_attempts a where a.created_at < now() - interval '1 day';
  insert into public.code_attempts (who, kind) values (v_who, p_kind);
end;
$$;

create or replace function public.code_invalid()
returns jsonb
language plpgsql
volatile
set search_path = public
as $$
begin
  perform set_config('response.status', '400', true);
  return jsonb_build_object('code', 'P0001', 'message', 'invalid_code');
end;
$$;

revoke execute on function public.new_invite_code(integer) from public, anon, authenticated;
revoke execute on function public.code_attempt_who() from public, anon, authenticated;
revoke execute on function public.code_attempts_blocked(text) from public, anon, authenticated;
revoke execute on function public.code_attempt_failed(text) from public, anon, authenticated;
revoke execute on function public.code_invalid() from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_challenge(p_title text, p_start date, p_end date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  new_id uuid;
  code text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if (select count(*) from public.challenges c
      where c.owner_id = uid and c.end_date >= (now() at time zone 'America/Sao_Paulo')::date) >= 5 then
    raise exception 'too_many_challenges';
  end if;

  loop
    code := public.new_invite_code(10);
    exit when not exists (select 1 from public.challenges c where c.invite_code = code);
  end loop;

  insert into public.challenges (owner_id, title, invite_code, start_date, end_date)
  values (uid, btrim(p_title), code, p_start, p_end)
  returning id into new_id;

  insert into public.challenge_members (challenge_id, user_id) values (new_id, uid);
  return new_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.create_challenge_v2(p_title text, p_start date, p_end date, p_metric text DEFAULT 'dias'::text, p_team_goal integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    code := public.new_invite_code(10);
    exit when not exists (select 1 from public.challenges c where c.invite_code = code);
  end loop;

  insert into public.challenges (owner_id, title, invite_code, start_date, end_date, metric, team_goal)
  values (uid, btrim(p_title), code, p_start, p_end, p_metric, p_team_goal)
  returning id into new_id;

  insert into public.challenge_members (challenge_id, user_id) values (new_id, uid);
  return new_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trainer_create_challenge(p_title text, p_start date, p_end date, p_clients uuid[] DEFAULT NULL::uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  v_targets uuid[];
  new_id uuid;
  code text;
begin
  if not public.is_trainer() then raise exception 'not_authorized'; end if;

  select array_agg(c.client_id) into v_targets
  from public.trainer_clients c
  where c.trainer_id = uid and c.status = 'active'
    and (p_clients is null or c.client_id = any(p_clients));
  if v_targets is null then raise exception 'no_recipients'; end if;
  if array_length(v_targets, 1) > 50 then raise exception 'challenge_full'; end if;

  if (select count(*) from public.challenges c
      where c.owner_id = uid and c.end_date >= (now() at time zone 'America/Sao_Paulo')::date) >= 10 then
    raise exception 'too_many_challenges';
  end if;

  loop
    code := public.new_invite_code(10);
    exit when not exists (select 1 from public.challenges c where c.invite_code = code);
  end loop;

  insert into public.challenges (owner_id, title, invite_code, start_date, end_date)
  values (uid, btrim(p_title), code, p_start, p_end)
  returning id into new_id;

  insert into public.challenge_members (challenge_id, user_id, role) values (new_id, uid, 'coach');
  insert into public.challenge_members (challenge_id, user_id, role)
  select new_id, t, 'member' from unnest(v_targets) t;

  return new_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_create_official_challenge(p_title text, p_start date, p_end date)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_title text := btrim(coalesce(p_title, ''));
  code text;
begin
  if not public.admin_can('content') then raise exception 'not_authorized'; end if;
  if length(v_title) not between 3 and 50 then raise exception 'invalid_title'; end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 60 then
    raise exception 'invalid_period';
  end if;

  loop
    code := public.new_invite_code(10);
    exit when not exists (select 1 from public.challenges c where c.invite_code = code);
  end loop;

  insert into public.challenges (owner_id, title, invite_code, start_date, end_date, is_official)
  values (null, v_title, code, p_start, p_end, true);

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'createOfficialChallenge',
          jsonb_build_object('title', v_title, 'code', code, 'start', p_start, 'end', p_end));
  return code;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ops_spawn_series_challenges()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  s record;
  p record;
  code text;
  made int := 0;
begin
  for s in select * from public.challenge_series where active loop
    for p in
      select * from public.challenge_series_period(s.cadence, today)
      union
      select n.* from public.challenge_series_period(s.cadence, today) c,
             lateral public.challenge_series_period(s.cadence, c.ps_end + 1) n
      where n.ps_start - today <= 3
    loop
      continue when exists (select 1 from public.challenges c where c.series_id = s.id and c.start_date = p.ps_start);
      -- A série nova não cria edição já pela metade (começa na próxima).
      continue when p.ps_start < (s.created_at at time zone 'America/Sao_Paulo')::date;
      loop
        code := public.new_invite_code(10);
        exit when not exists (select 1 from public.challenges c where c.invite_code = code);
      end loop;
      insert into public.challenges (owner_id, title, invite_code, start_date, end_date, is_official, series_id)
      values (null, public.challenge_series_title(s.title, s.cadence, p.ps_start), code, p.ps_start, p.ps_end, true, s.id);
      made := made + 1;
    end loop;
  end loop;
  return made;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_trainer(p_user uuid, p_on boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_code text;
begin
  if not public.admin_can('users') then raise exception 'not_authorized'; end if;
  if p_on is null then raise exception 'invalid_value' using errcode = '22023'; end if;
  if not p_on then perform public.require_recent_mfa(); end if;

  if p_on then
    select t.code into v_code from public.trainers t where t.user_id = p_user;
    if v_code is null then
      loop
        v_code := 'P' || public.new_invite_code(9);
        exit when not exists (select 1 from public.trainers t where t.code = v_code);
      end loop;
      insert into public.trainers (user_id, code) values (p_user, v_code);
    end if;
    return v_code;
  end if;

  update public.trainer_clients tc set status = 'revoked', revoked_at = now()
  where tc.trainer_id = p_user and tc.status = 'active';
  delete from public.trainers t where t.user_id = p_user;
  return null;
end;
$function$;

-- Mudança de tipo de retorno exige recriar.
drop function if exists public.join_challenge(text);
CREATE OR REPLACE FUNCTION public.join_challenge(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  ch public.challenges%rowtype;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if public.code_attempts_blocked('challenge') then raise exception 'too_many_attempts'; end if;

  select * into ch from public.challenges c where c.invite_code = upper(btrim(p_code));
  if not found then
    perform public.code_attempt_failed('challenge');
    return public.code_invalid();
  end if;
  if ch.end_date < (now() at time zone 'America/Sao_Paulo')::date then raise exception 'challenge_ended'; end if;

  if exists (select 1 from public.challenge_members m where m.challenge_id = ch.id and m.user_id = uid) then
    return to_jsonb(ch.id);
  end if;
  if not ch.is_official
     and (select count(*) from public.challenge_members m where m.challenge_id = ch.id) >= 20 then
    raise exception 'challenge_full';
  end if;

  insert into public.challenge_members (challenge_id, user_id) values (ch.id, uid);
  return to_jsonb(ch.id);
end;
$function$;

drop function if exists public.link_trainer_invite(text);
drop function if exists public.link_trainer(text);
CREATE OR REPLACE FUNCTION public.link_trainer(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  uid uuid := auth.uid();
  v_trainer uuid;
  v_name text;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if public.code_attempts_blocked('trainer') then raise exception 'too_many_attempts'; end if;

  select t.user_id into v_trainer from public.trainers t where t.code = upper(btrim(p_code));
  if v_trainer is null then
    perform public.code_attempt_failed('trainer');
    return public.code_invalid();
  end if;
  if v_trainer = uid then raise exception 'self_link'; end if;

  if exists (select 1 from public.trainer_clients c where c.client_id = uid and c.status = 'active' and c.trainer_id <> v_trainer) then
    raise exception 'already_linked';
  end if;

  insert into public.trainer_clients (trainer_id, client_id, status, linked_at, revoked_at)
  values (v_trainer, uid, 'active', now(), null)
  on conflict (trainer_id, client_id)
  do update set status = 'active', linked_at = now(), revoked_at = null;

  select coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), 'seu personal')
    into v_name from auth.users u where u.id = v_trainer;
  return to_jsonb(v_name);
end;
$function$;

CREATE OR REPLACE FUNCTION public.link_trainer_invite(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_name jsonb;
begin
  v_name := public.link_trainer(p_code);
  -- código errado: devolve o erro sem mexer no vínculo que já existe
  if jsonb_typeof(v_name) <> 'string' then return v_name; end if;
  update public.trainer_clients c set source = 'link'
  where c.client_id = auth.uid() and c.status = 'active';
  return v_name;
end;
$function$;

-- Página de convite (sem login): nome do personal. Erros contam por IP; acima
-- do limite responde como código desconhecido.
create or replace function public.trainer_invite_name(p_code text)
returns text
language plpgsql
volatile
security definer
set search_path = public, auth
as $$
declare
  v_name text;
begin
  if public.code_attempts_blocked('invite_name') then return null; end if;
  select coalesce(nullif(split_part(btrim(u.raw_user_meta_data->>'nome'), ' ', 1), ''),
                  nullif(btrim(u.raw_user_meta_data->>'apelido'), ''), 'Seu personal')
    into v_name
  from public.trainers t
  join auth.users u on u.id = t.user_id
  where t.code = upper(btrim(coalesce(p_code, '')));
  if v_name is null then perform public.code_attempt_failed('invite_name'); end if;
  return v_name;
end;
$$;

revoke execute on function public.join_challenge(text) from public, anon;
revoke execute on function public.link_trainer(text) from public, anon;
revoke execute on function public.link_trainer_invite(text) from public, anon;
grant execute on function public.join_challenge(text) to authenticated, service_role;
grant execute on function public.link_trainer(text) to authenticated, service_role;
grant execute on function public.link_trainer_invite(text) to authenticated, service_role;
grant execute on function public.trainer_invite_name(text) to anon, authenticated, service_role;
