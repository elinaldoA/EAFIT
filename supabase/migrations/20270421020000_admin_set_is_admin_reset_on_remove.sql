-- Ao remover admin, zera o papel e as áreas extras. Antes, quem era promovido de novo
-- voltava com o papel e as áreas antigas (até superadmin).
-- Mantém assinatura, security definer, search_path, lock eafit_superadmins, regra do
-- último superadmin e MFA recente. Grants preservados pelo create or replace.
-- A trigger guard_profiles_is_admin em produção deixa a função definer mudar
-- admin_role (current_user deixa de ser authenticated).
create or replace function public.admin_set_is_admin(p_target uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_was boolean;
  v_role text;
  v_extra text[];
begin
  if not public.admin_can('admins') then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.require_recent_mfa();
  if p_on is null then raise exception 'invalid_value' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtext('eafit_superadmins'));

  select coalesce(p.is_admin, false), p.admin_role into v_was, v_role
  from public.profiles p where p.id = p_target for update;
  if not found then raise exception 'user_not_found' using errcode = 'P0002'; end if;

  if v_was = p_on then return; end if;

  if not p_on and v_role = 'superadmin'
     and not exists (
       select 1 from public.profiles p
       where p.id <> p_target and p.is_admin and p.admin_role = 'superadmin'
     ) then
    raise exception 'last_superadmin: precisa existir ao menos um superadmin' using errcode = '42501';
  end if;

  if p_on then
    update public.profiles set is_admin = true where id = p_target;
  else
    select a.extra_areas into v_extra from public.admin_access a where a.admin_id = p_target;
    update public.profiles set is_admin = false, admin_role = 'leitura' where id = p_target;
    delete from public.admin_access where admin_id = p_target;
  end if;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_target, case when p_on then 'promoteAdmin' else 'demoteAdmin' end,
          jsonb_build_object('role', v_role, 'extraAreas', to_jsonb(coalesce(v_extra, '{}'::text[]))));
end;
$$;

revoke execute on function public.admin_set_is_admin(uuid, boolean) from public, anon;
grant execute on function public.admin_set_is_admin(uuid, boolean) to authenticated;
