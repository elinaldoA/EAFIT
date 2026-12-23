-- Menor de 18 começa com o compartilhamento de atividade desligado (ECA Digital:
-- configuração mais protetiva por padrão). friend_profiles.share_activity é a chave
-- única que libera feed, corridas, caminhadas, pedaladas, clubes e segmentos para
-- os amigos. Sem linha na tabela as consultas tratam como ligado, por isso a linha
-- é criada já desligada assim que a idade entra no cadastro. A pessoa pode ligar
-- depois: o gatilho só age quando ela PASSA a constar como menor.

create or replace function public.is_minor_meta(p_meta jsonb)
returns boolean
language sql
immutable
as $$
  select case
    when trim(p_meta->>'idade') ~ '^[0-9]{1,3}([.,][0-9]+)?$'
      then replace(trim(p_meta->>'idade'), ',', '.')::numeric < 18
    else false
  end;
$$;

create or replace function public.minor_sharing_off()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_minor_meta(new.raw_user_meta_data) then return new; end if;
  if tg_op = 'UPDATE' and public.is_minor_meta(old.raw_user_meta_data) then return new; end if;
  begin
    perform public.ensure_friend_profile(new.id);
    update public.friend_profiles set share_activity = false where user_id = new.id;
  exception when others then
    -- Nunca derruba o cadastro nem o salvamento do perfil.
    raise warning 'minor_sharing_off: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke execute on function public.is_minor_meta(jsonb) from public, anon, authenticated;
revoke execute on function public.minor_sharing_off() from public, anon, authenticated;

drop trigger if exists minor_sharing_off_on_insert on auth.users;
create trigger minor_sharing_off_on_insert
  after insert on auth.users
  for each row execute function public.minor_sharing_off();

drop trigger if exists minor_sharing_off_on_update on auth.users;
create trigger minor_sharing_off_on_update
  after update of raw_user_meta_data on auth.users
  for each row execute function public.minor_sharing_off();

-- Contas que já existem com menos de 18 (roda uma vez, na aplicação).
select public.ensure_friend_profile(u.id) from auth.users u where public.is_minor_meta(u.raw_user_meta_data);
update public.friend_profiles fp set share_activity = false
  from auth.users u
 where u.id = fp.user_id and public.is_minor_meta(u.raw_user_meta_data);
