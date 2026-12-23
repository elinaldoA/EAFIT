-- Fecha as escritas diretas do painel (parte 2 de 20270420010000_admin_audit_via_rpc.sql).
--
-- Movido de supabase/pending/ para migrations/ e aplicado depois de confirmar o painel novo no ar.
-- Ver supabase/pending/README.md. Só aplicar DEPOIS que o painel novo (que chama as RPCs admin_*) estiver
-- publicado. O painel antigo ainda faz insert/update direto nestas tabelas e na
-- auditoria e quebraria. A 20270420010000 só cria funções e pode ir antes.
--
-- Conferido: o painel (app-admin/src) não grava mais direto em app_settings,
-- exercise_media, promo_materials, partner_campaigns, profiles nem admin_audit_log;
-- o app (app-react) só lê essas tabelas. Edge Functions usam service_role e não
-- passam por policy. Funções security definer rodam como dono e seguem valendo.
--
-- Fica de fora de propósito: o ramo admin_can('users') das policies de workouts,
-- exercise_sets e workout_plans (outros fluxos do painel e o suporte ainda leem e
-- corrigem por ali; remover exige revisar cada uso). A escrita do dono dos dados
-- segue intacta.

-- 1. Policies de escrita direta (leitura continua como está).
drop policy if exists "app_settings_insert_m" on public.app_settings;
drop policy if exists "app_settings_update_m" on public.app_settings;
drop policy if exists "app_settings_delete_m" on public.app_settings;

drop policy if exists "exercise_media_insert_m" on public.exercise_media;
drop policy if exists "exercise_media_update_m" on public.exercise_media;
drop policy if exists "exercise_media_delete_m" on public.exercise_media;

drop policy if exists "partner_campaigns_insert_m" on public.partner_campaigns;
drop policy if exists "partner_campaigns_update_m" on public.partner_campaigns;
drop policy if exists "partner_campaigns_delete_m" on public.partner_campaigns;

drop policy if exists "content admin inserts promo materials" on public.promo_materials;
drop policy if exists "content admin deletes promo materials" on public.promo_materials;

-- 1b. Sem privilégio de escrita: abas antigas recebem erro 42501 (permission denied)
-- em vez de "0 linhas afetadas" em silêncio. Leitura (select) continua.
revoke insert, update, delete on public.app_settings, public.exercise_media, public.promo_materials, public.partner_campaigns from anon, authenticated;

-- 2. admin_set_trainer só pelas funções definer (admin_set_trainer_audited e as
-- decisões de pedido de personal, que a chamam como dono).
revoke execute on function public.admin_set_trainer(uuid, boolean) from public, anon, authenticated;

-- 3. profiles: is_admin/admin_role deixam de mudar direto pela API (authenticated/anon);
-- só admin_set_role, admin_save_access, admin_save_admin e admin_set_is_admin
-- (definer: current_user deixa de ser authenticated e a trigger não age).
-- No INSERT feito pela API, só vale is_admin=false e admin_role='leitura'
-- (cadastro do próprio usuário); service_role e funções definer não passam aqui.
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
    if coalesce(new.is_admin, false) or coalesce(new.admin_role, 'leitura') <> 'leitura' then
      raise exception 'use_rpc: admin e papel só são definidos por admin_save_admin ou admin_set_role'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.is_admin is distinct from old.is_admin or new.admin_role is distinct from old.admin_role then
    raise exception 'use_rpc: papel e acesso de admin só mudam por admin_set_role, admin_save_admin ou admin_set_is_admin'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- 3b. profiles: tira o ramo admin_can('users') de insert/update e a exclusão por
-- policy. Fica só o dono da linha (avatar, cadastro). Exclusão de conta é pela edge
-- function (service_role); o painel não escreve em profiles direto.
drop policy if exists "profiles_delete_m" on public.profiles;
revoke delete on public.profiles from anon, authenticated;
drop policy if exists "profiles_insert_m" on public.profiles;
create policy "profiles_insert_m" on public.profiles as permissive for insert to public
  with check ((select auth.uid()) = id);
drop policy if exists "profiles_update_m" on public.profiles;
create policy "profiles_update_m" on public.profiles as permissive for update to public
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- 4. Auditoria: ninguém grava pela API; só funções definer e service_role.
revoke insert, update, delete on public.admin_audit_log from anon, authenticated;
drop policy if exists "admin writes own audit entries" on public.admin_audit_log;

-- 5. admin_access: o painel usa admin_save_access/admin_save_admin (definer);
-- sem escrita direta pela API. Leitura (admin_access_select_m) segue.
drop policy if exists "admin_access_insert_m" on public.admin_access;
drop policy if exists "admin_access_update_m" on public.admin_access;
drop policy if exists "admin_access_delete_m" on public.admin_access;
revoke insert, update, delete on public.admin_access from anon, authenticated;
