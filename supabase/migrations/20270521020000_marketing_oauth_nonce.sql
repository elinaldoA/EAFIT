-- Marketing: o retorno do OAuth passa a valer uma vez só e reconfere se quem
-- pediu a conexão ainda tem a área Marketing (Edge Function marketing-oauth).

create table if not exists public.marketing_oauth_nonces (
  nonce text primary key,
  admin_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);

alter table public.marketing_oauth_nonces enable row level security;
revoke all on public.marketing_oauth_nonces from anon, authenticated;

create index if not exists marketing_oauth_nonces_admin_idx on public.marketing_oauth_nonces (admin_id);

-- admin_can('marketing') para um usuário dado: no retorno do OAuth não há sessão.
-- Mesma regra de admin_can (superadmin ou área extra); a 2ª etapa foi exigida
-- ao pedir a conexão. Só o service role executa.
create or replace function public.marketing_admin_allowed(p_admin uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_admin and p.is_admin
      and (p.admin_role = 'superadmin'
        or exists (select 1 from public.admin_access a where a.admin_id = p.id and 'marketing' = any(a.extra_areas)))
  );
$$;

revoke execute on function public.marketing_admin_allowed(uuid) from public, anon, authenticated;
grant execute on function public.marketing_admin_allowed(uuid) to service_role;
