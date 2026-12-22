-- Pedido de personal (O1): endurecimento do fluxo de 20261128190000_trainer_verification.sql
-- e avisos automáticos.
--   * e-mail confirmado + limite de pedidos (24 h depois de recusa, teto de 3 em 7 dias),
--     com trava por usuário contra corrida entre dois pedidos simultâneos;
--   * painel: área 'users' (admin_can) em vez de is_admin(), e aviso de CREF já em uso;
--   * tabela só gravada pelas RPCs (revoke de escrita do papel authenticated);
--   * avisos: um agregado por hora aos admins com área 'users' e um push genérico a quem
--     teve o pedido decidido (Edge Function send-admin-digest, que usa as funções abaixo);
--   * notificação do app com código de tipo + dados para o app traduzir;
--   * retenção LGPD: pedidos recusados somem depois de 12 meses.
-- Idempotente e compatível com o app antigo (só colunas novas e anuláveis).

-- 1) Colunas de controle de aviso. O backfill roda só quando a coluna é criada agora:
--    pedidos já decididos antes desta migration não geram push atrasado.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'trainer_requests' and column_name = 'user_notified_at'
  ) then
    alter table public.trainer_requests add column user_notified_at timestamptz;
    update public.trainer_requests set user_notified_at = coalesce(decided_at, now()) where status <> 'pendente';
  end if;
end $$;
alter table public.trainer_requests add column if not exists admin_notified_at timestamptz;

-- Código do tipo e dados do aviso no sino do app (o app traduz pelo kind; title/body em
-- português seguem como texto de reserva para o app antigo).
alter table public.user_notifications add column if not exists data jsonb;

-- 2) CREF único entre personais (checado em leitura: não havia duplicatas nem CREF gravado).
create unique index if not exists trainers_cref_unique on public.trainers (cref) where cref is not null;

-- 3) Pedido: trava por usuário, e-mail confirmado e limite.
create or replace function public.request_trainer_access(p_name text, p_cref text, p_note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cref text := public.normalize_cref(p_cref);
begin
  if auth.uid() is null then raise exception 'not_authorized'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  if exists (select 1 from public.trainers where user_id = auth.uid()) then raise exception 'already_trainer'; end if;
  if v_cref is null then raise exception 'invalid_cref'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 5 and 120 then raise exception 'invalid_name'; end if;
  if not exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null) then
    raise exception 'email_not_confirmed';
  end if;
  if exists (select 1 from public.trainer_requests where user_id = auth.uid() and status = 'pendente') then
    raise exception 'already_pending';
  end if;
  if exists (
       select 1 from public.trainer_requests
       where user_id = auth.uid() and status = 'recusado' and decided_at > now() - interval '24 hours'
     )
     or (select count(*) from public.trainer_requests
         where user_id = auth.uid() and created_at > now() - interval '7 days') >= 3 then
    raise exception 'rate_limited';
  end if;
  insert into public.trainer_requests (user_id, full_name, cref, note)
  values (auth.uid(), btrim(p_name), v_cref, left(btrim(coalesce(p_note, '')), 500));
end;
$$;
revoke execute on function public.request_trainer_access(text, text, text) from public, anon;
grant execute on function public.request_trainer_access(text, text, text) to authenticated;

-- 4) Tabela só pelas RPCs; leitura: o dono ou admin da área 'users'.
revoke insert, update, delete, truncate, trigger, references on public.trainer_requests from authenticated;
drop policy if exists "own trainer requests" on public.trainer_requests;
create policy "own trainer requests" on public.trainer_requests for select
  using (user_id = auth.uid() or public.admin_can('users'));

-- 5) Fila do painel: área 'users' e aviso de CREF já usado por outra pessoa.
-- (muda o retorno, então precisa recriar)
drop function if exists public.admin_trainer_requests(text);
create function public.admin_trainer_requests(p_status text default 'pendente')
returns table (
  tr_id uuid, tr_user uuid, tr_email text, tr_name text, tr_cref text, tr_note text, tr_status text, tr_reason text,
  tr_created timestamptz, tr_decided timestamptz, tr_decided_by text, tr_account_created timestamptz, tr_previous bigint,
  cref_em_uso boolean
)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.admin_can('users') then raise exception 'not_authorized'; end if;
  return query
    select r.id, r.user_id, u.email::text, r.full_name, r.cref, r.note, r.status, r.reason,
           r.created_at, r.decided_at, d.email::text, u.created_at,
           (select count(*) from public.trainer_requests o where o.user_id = r.user_id and o.id <> r.id),
           (exists (select 1 from public.trainers t where t.cref = r.cref and t.user_id <> r.user_id)
            or exists (select 1 from public.trainer_requests o2
                       where o2.cref = r.cref and o2.user_id <> r.user_id and o2.status in ('pendente', 'aprovado')))
    from public.trainer_requests r
    join auth.users u on u.id = r.user_id
    left join auth.users d on d.id = r.decided_by
    where p_status is null or r.status = p_status
    order by case when r.status = 'pendente' then r.created_at end asc nulls last, r.decided_at desc
    limit 200;
end;
$$;
revoke execute on function public.admin_trainer_requests(text) from public, anon;
grant execute on function public.admin_trainer_requests(text) to authenticated;

create or replace function public.admin_trainer_crefs()
returns table (tc_user uuid, tc_email text, tc_code text, tc_cref text, tc_verified_at timestamptz, tc_since timestamptz)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
begin
  if not public.admin_can('users') then raise exception 'not_authorized'; end if;
  return query
    select t.user_id, u.email::text, t.code, t.cref, t.cref_verified_at, t.created_at
    from public.trainers t join auth.users u on u.id = t.user_id
    order by t.cref_verified_at nulls first, t.created_at;
end;
$$;
revoke execute on function public.admin_trainer_crefs() from public, anon;
grant execute on function public.admin_trainer_crefs() to authenticated;

-- 6) Decisão: avisos com código de tipo + dados, e CREF repetido vira erro claro.
create or replace function public.admin_decide_trainer_request(p_id uuid, p_approve boolean, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.trainer_requests;
begin
  if not public.admin_can('users') then raise exception 'not_authorized'; end if;
  select * into r from public.trainer_requests where id = p_id for update;
  if r.id is null then raise exception 'not_found'; end if;
  if r.status <> 'pendente' then raise exception 'already_decided'; end if;
  if not p_approve and char_length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'reason_required'; end if;
  if p_approve and exists (select 1 from public.trainers t where t.cref = r.cref and t.user_id <> r.user_id) then
    raise exception 'cref_em_uso';
  end if;

  update public.trainer_requests
     set status = case when p_approve then 'aprovado' else 'recusado' end,
         reason = left(btrim(coalesce(p_reason, '')), 300), decided_at = now(), decided_by = auth.uid()
   where id = p_id;

  if p_approve then
    perform public.admin_set_trainer(r.user_id, true);
    update public.trainers set cref = r.cref, cref_verified_at = now(), cref_verified_by = auth.uid() where user_id = r.user_id;
    insert into public.user_notifications (user_id, kind, title, body, data)
    values (r.user_id, 'trainer_approved', '✅ Acesso de personal liberado',
            'Seu CREF foi confirmado. Reabra o app e toque em 🧑‍🏫 Personal, no topo, para convidar seus alunos.',
            jsonb_build_object('cref', r.cref));
  else
    insert into public.user_notifications (user_id, kind, title, body, data)
    values (r.user_id, 'trainer_rejected', 'Pedido de acesso de personal',
            'Não conseguimos confirmar seu pedido: ' || btrim(p_reason) || ' Você pode enviar um novo pedido em Perfil → Sou personal trainer.',
            jsonb_build_object('reason', left(btrim(p_reason), 300)));
  end if;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), r.user_id, case when p_approve then 'approveTrainerRequest' else 'rejectTrainerRequest' end,
          jsonb_build_object('cref', r.cref, 'reason', nullif(btrim(coalesce(p_reason, '')), '')));
end;
$$;
revoke execute on function public.admin_decide_trainer_request(uuid, boolean, text) from public, anon;
grant execute on function public.admin_decide_trainer_request(uuid, boolean, text) to authenticated;

-- Com o índice único, gravar CREF repetido pelo painel daria erro de banco cru.
create or replace function public.admin_set_trainer_cref(p_user uuid, p_cref text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cref text := public.normalize_cref(p_cref);
begin
  if not public.admin_can('users') then raise exception 'not_authorized'; end if;
  if not exists (select 1 from public.trainers where user_id = p_user) then raise exception 'not_trainer'; end if;
  if btrim(coalesce(p_cref, '')) <> '' and v_cref is null then raise exception 'invalid_cref'; end if;
  if v_cref is not null and exists (select 1 from public.trainers where cref = v_cref and user_id <> p_user) then
    raise exception 'cref_em_uso';
  end if;
  update public.trainers
     set cref = v_cref,
         cref_verified_at = case when v_cref is null then null else now() end,
         cref_verified_by = case when v_cref is null then null else auth.uid() end
   where user_id = p_user;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_user, 'setTrainerCref', jsonb_build_object('cref', v_cref));
  return v_cref;
end;
$$;
revoke execute on function public.admin_set_trainer_cref(uuid, text) from public, anon;
grant execute on function public.admin_set_trainer_cref(uuid, text) to authenticated;

-- 7) Avisos (só service_role, usadas por send-admin-digest).
-- Candidatos: 'admin' = pedidos pendentes ainda não avisados (nada se já houve aviso há menos
-- de 55 min: limite de 1 por hora mesmo com chamada repetida); 'user' = decididos nos últimos
-- 3 dias sem push ao usuário. Só o mínimo: sem nome, CREF, e-mail nem motivo.
create or replace function public.trainer_request_alert_candidates()
returns table (rc_target text, rc_id uuid, rc_created_at timestamptz, rc_user_id uuid, rc_status text)
language sql
stable
security definer
set search_path = public
as $$
  (select 'admin'::text, r.id, r.created_at, null::uuid, r.status
     from public.trainer_requests r
    where r.status = 'pendente' and r.admin_notified_at is null
      and not exists (select 1 from public.trainer_requests x where x.admin_notified_at > now() - interval '55 minutes')
    order by r.created_at
    limit 500)
  union all
  (select 'user'::text, r.id, r.created_at, r.user_id, r.status
     from public.trainer_requests r
    where r.status in ('aprovado', 'recusado') and r.user_notified_at is null
      and r.decided_at > now() - interval '3 days'
    order by r.decided_at
    limit 500);
$$;
revoke execute on function public.trainer_request_alert_candidates() from public, anon, authenticated;
grant execute on function public.trainer_request_alert_candidates() to service_role;

-- Marcação idempotente: só os ids recebidos e só o que ainda não estava marcado.
create or replace function public.trainer_request_mark_admin_notified(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.trainer_requests set admin_notified_at = now()
   where id = any(coalesce(p_ids, '{}')) and admin_notified_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.trainer_request_mark_admin_notified(uuid[]) from public, anon, authenticated;
grant execute on function public.trainer_request_mark_admin_notified(uuid[]) to service_role;

create or replace function public.trainer_request_mark_user_notified(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.trainer_requests set user_notified_at = now()
   where id = any(coalesce(p_ids, '{}')) and user_notified_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.trainer_request_mark_user_notified(uuid[]) from public, anon, authenticated;
grant execute on function public.trainer_request_mark_user_notified(uuid[]) to service_role;

-- Destinatários do aviso de pedidos: admins com a área 'users' (superadmin, suporte ou
-- 'users' em extra_areas) e alertas ligados em admin_notify_prefs (padrão: ligado).
-- admin_can() não serve aqui: depende de auth.uid(), e a função roda como service_role.
create or replace function public.trainer_request_admin_recipients()
returns table (user_id uuid, email text)
language sql
stable
security definer
set search_path = public, auth
as $$
  select u.id, u.email::text
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.admin_notify_prefs np on np.user_id = p.id
  left join public.admin_access a on a.admin_id = p.id
  where p.is_admin and u.email is not null
    and coalesce(np.alerts, true)
    and (p.admin_role in ('superadmin', 'suporte') or 'users' = any(coalesce(a.extra_areas, '{}')));
$$;
revoke execute on function public.trainer_request_admin_recipients() from public, anon, authenticated;
grant execute on function public.trainer_request_admin_recipients() to service_role;

-- 8) Retenção (LGPD): pedidos recusados com mais de 12 meses saem. Aprovados ficam (o CREF
-- verificado também mora em trainers). Roda no dia 2 de cada mês, 05:40 UTC.
create or replace function public.ops_purge_trainer_requests()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.trainer_requests where status = 'recusado' and decided_at < now() - interval '12 months';
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.ops_purge_trainer_requests() from public, anon, authenticated;
grant execute on function public.ops_purge_trainer_requests() to service_role;

-- Pra desligar: select cron.unschedule('purge-trainer-requests-monthly');
select cron.schedule('purge-trainer-requests-monthly', '40 5 2 * *', $$ select public.ops_purge_trainer_requests(); $$);
