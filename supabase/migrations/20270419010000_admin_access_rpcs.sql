-- Papel e permissões de admin por RPC, com a auditoria na mesma transação.
--
-- Até aqui o painel mudava profiles.admin_role / admin_access direto e gravava
-- a auditoria num segundo insert feito pelo navegador (falha virava só
-- console.error). Agora admin_set_role e admin_save_access conferem tudo no
-- servidor (superadmin, código do autenticador recente, último superadmin) e
-- gravam o dado e o admin_audit_log juntos: se um falha, nada é gravado.
--
-- Dentro de função security definer a trigger guard_profiles_is_admin não age
-- (current_user deixa de ser authenticated), então as regras dela são repetidas
-- aqui. As policies de escrita em admin_access continuam valendo para quem
-- ainda gravar direto.

-- Lock único para qualquer mudança que possa tirar um superadmin: dois
-- rebaixamentos simultâneos não enxergam mais "o outro" como superadmin e
-- deixam o sistema sem nenhum. As RPCs e a trigger guard_profiles_is_admin
-- (que cobre as remoções diretas de is_admin feitas pelo painel) usam a mesma chave.

-- Validação comum de áreas extras e telas ocultas (uso interno das RPCs).
create or replace function public.admin_validate_access(p_extra text[], p_hidden text[])
returns void
language plpgsql
immutable
set search_path = public
as $$
begin
  if array_position(p_extra, null) is not null
     or not p_extra <@ array['users', 'notifications', 'segments', 'content', 'settings', 'marketing']::text[] then
    raise exception 'invalid_area' using errcode = '22023';
  end if;
  if cardinality(p_hidden) > 100 then
    raise exception 'too_many_hidden_screens' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(p_hidden) h
    where h is null or left(h, 1) <> '/' or length(h) > 100
  ) then
    raise exception 'invalid_screen' using errcode = '22023';
  end if;
end;
$$;

revoke execute on function public.admin_validate_access(text[], text[]) from public, anon, authenticated;

-- Os parâmetros agora levam o prefixo p_ (evita colidir com colunas); como o
-- nome muda, a versão antiga sai antes (idempotente: drop if exists).
drop function if exists public.admin_set_role(uuid, text);
drop function if exists public.admin_save_access(uuid, text[], text[]);

create or replace function public.admin_set_role(p_target uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
begin
  if not public.admin_can('admins') then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.require_recent_mfa();

  if p_role is null or p_role not in ('superadmin', 'suporte', 'conteudo', 'leitura') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('eafit_superadmins'));

  select p.admin_role into v_old from public.profiles p where p.id = p_target and p.is_admin for update;
  if not found then raise exception 'target_not_admin' using errcode = 'P0002'; end if;

  -- não deixar o sistema sem superadmin
  if v_old = 'superadmin' and p_role <> 'superadmin'
     and not exists (
       select 1 from public.profiles p
       where p.id <> p_target and p.is_admin and p.admin_role = 'superadmin'
     ) then
    raise exception 'last_superadmin: precisa existir ao menos um superadmin' using errcode = '42501';
  end if;

  update public.profiles set admin_role = p_role where id = p_target;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_target, 'setAdminRole', jsonb_build_object('from', v_old, 'role', p_role));
end;
$$;

revoke execute on function public.admin_set_role(uuid, text) from public, anon;
grant execute on function public.admin_set_role(uuid, text) to authenticated;

create or replace function public.admin_save_access(p_target uuid, p_extra_areas text[], p_hidden_screens text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_extra text[] := coalesce(p_extra_areas, '{}');
  v_hidden text[] := coalesce(p_hidden_screens, '{}');
  v_before_extra text[];
  v_before_hidden text[];
begin
  if not public.admin_can('admins') then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.require_recent_mfa();
  perform public.admin_validate_access(v_extra, v_hidden);

  if not exists (select 1 from public.profiles p where p.id = p_target and p.is_admin) then
    raise exception 'target_not_admin' using errcode = 'P0002';
  end if;

  select a.extra_areas, a.hidden_screens into v_before_extra, v_before_hidden
  from public.admin_access a where a.admin_id = p_target;

  insert into public.admin_access (admin_id, extra_areas, hidden_screens, updated_at, updated_by)
  values (p_target, v_extra, v_hidden, now(), auth.uid())
  on conflict (admin_id) do update
    set extra_areas = excluded.extra_areas,
        hidden_screens = excluded.hidden_screens,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_target, 'setAdminAccess',
          jsonb_build_object(
            'extraAreas', to_jsonb(v_extra), 'hiddenScreens', to_jsonb(v_hidden),
            'before', jsonb_build_object(
              'extraAreas', to_jsonb(coalesce(v_before_extra, '{}')),
              'hiddenScreens', to_jsonb(coalesce(v_before_hidden, '{}')))));
end;
$$;

revoke execute on function public.admin_save_access(uuid, text[], text[]) from public, anon;
grant execute on function public.admin_save_access(uuid, text[], text[]) to authenticated;

-- Papel + áreas + telas numa transação só (o painel fazia duas chamadas e podia
-- ficar com o papel trocado e as áreas antigas).
create or replace function public.admin_save_admin(p_target uuid, p_role text, p_extra_areas text[], p_hidden_screens text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_extra text[] := coalesce(p_extra_areas, '{}');
  v_hidden text[] := coalesce(p_hidden_screens, '{}');
  v_old text;
  v_before_extra text[];
  v_before_hidden text[];
begin
  if not public.admin_can('admins') then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.require_recent_mfa();

  if p_role is null or p_role not in ('superadmin', 'suporte', 'conteudo', 'leitura') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  perform public.admin_validate_access(v_extra, v_hidden);

  perform pg_advisory_xact_lock(hashtext('eafit_superadmins'));

  select p.admin_role into v_old from public.profiles p where p.id = p_target and p.is_admin for update;
  if not found then raise exception 'target_not_admin' using errcode = 'P0002'; end if;

  if v_old = 'superadmin' and p_role <> 'superadmin'
     and not exists (
       select 1 from public.profiles p
       where p.id <> p_target and p.is_admin and p.admin_role = 'superadmin'
     ) then
    raise exception 'last_superadmin: precisa existir ao menos um superadmin' using errcode = '42501';
  end if;

  if v_old is distinct from p_role then
    update public.profiles set admin_role = p_role where id = p_target;
    insert into public.admin_audit_log (admin_id, target_user_id, action, details)
    values (auth.uid(), p_target, 'setAdminRole', jsonb_build_object('from', v_old, 'role', p_role));
  end if;

  select a.extra_areas, a.hidden_screens into v_before_extra, v_before_hidden
  from public.admin_access a where a.admin_id = p_target;

  insert into public.admin_access (admin_id, extra_areas, hidden_screens, updated_at, updated_by)
  values (p_target, v_extra, v_hidden, now(), auth.uid())
  on conflict (admin_id) do update
    set extra_areas = excluded.extra_areas,
        hidden_screens = excluded.hidden_screens,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_target, 'setAdminAccess',
          jsonb_build_object(
            'extraAreas', to_jsonb(v_extra), 'hiddenScreens', to_jsonb(v_hidden),
            'before', jsonb_build_object(
              'extraAreas', to_jsonb(coalesce(v_before_extra, '{}')),
              'hiddenScreens', to_jsonb(coalesce(v_before_hidden, '{}')))));
end;
$$;

revoke execute on function public.admin_save_admin(uuid, text, text[], text[]) from public, anon;
grant execute on function public.admin_save_admin(uuid, text, text[], text[]) to authenticated;

-- Trigger guard_profiles_is_admin: corpo de 20270225030000_recent_mfa_for_sensitive_actions.sql,
-- só com o lock acrescentado antes da checagem do último superadmin (cobre as
-- remoções diretas de is_admin feitas pelo painel).
create or replace function public.guard_profiles_is_admin()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if (coalesce(new.is_admin, false) or new.admin_role <> 'leitura') and not public.admin_can('admins') then
      raise exception 'not_authorized: só um superadmin pode definir admin/papel' using errcode = '42501';
    end if;
    if (coalesce(new.is_admin, false) or new.admin_role <> 'leitura') then
      perform public.require_recent_mfa();
    end if;
    return new;
  end if;

  if (new.is_admin is distinct from old.is_admin or new.admin_role is distinct from old.admin_role)
     and not public.admin_can('admins') then
    raise exception 'not_authorized: só um superadmin pode definir admin/papel' using errcode = '42501';
  end if;

  if new.is_admin is distinct from old.is_admin or new.admin_role is distinct from old.admin_role then
    perform public.require_recent_mfa();
  end if;

  -- não deixar o sistema sem superadmin (rebaixar ou remover o último)
  if old.is_admin and old.admin_role = 'superadmin'
     and (not new.is_admin or new.admin_role <> 'superadmin') then
    perform pg_advisory_xact_lock(hashtext('eafit_superadmins'));
    if not exists (
      select 1 from public.profiles p
      where p.id <> old.id and p.is_admin and p.admin_role = 'superadmin'
    ) then
      raise exception 'last_superadmin: precisa existir ao menos um superadmin' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- Restringir o insert direto em admin_audit_log (policy "admin writes own audit
-- entries") ficou de fora de propósito: ainda há telas do painel que gravam a
-- auditoria pelo navegador (appSettings, exerciseMedia, ops, partnerCampaigns,
-- promoMaterials, userDetailHelpers, userExport, workoutPlanFile, UserDetail).
-- Remover a policy só depois de levar cada uma para RPC.
