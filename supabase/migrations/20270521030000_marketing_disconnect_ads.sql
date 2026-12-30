-- Marketing: sem nenhuma Página do Facebook conectada, as contas de anúncios (e
-- o token de usuário guardado nelas) saem junto. Gatilho para valer por
-- qualquer caminho de exclusão, inclusive a RPC marketing_disconnect chamada
-- por um painel antigo. A revogação na Meta é da Edge Function marketing.

create or replace function public.marketing_drop_orphan_ad_accounts()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.marketing_accounts where platform = 'facebook') then
    delete from public.marketing_ad_accounts where true;
  end if;
  return null;
end;
$$;

revoke execute on function public.marketing_drop_orphan_ad_accounts() from public, anon, authenticated;

drop trigger if exists marketing_accounts_drop_ads on public.marketing_accounts;
create trigger marketing_accounts_drop_ads
  after delete on public.marketing_accounts
  for each statement execute function public.marketing_drop_orphan_ad_accounts();

-- O que já ficou órfão.
delete from public.marketing_ad_accounts
where not exists (select 1 from public.marketing_accounts where platform = 'facebook');
