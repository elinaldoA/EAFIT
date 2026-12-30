-- push_subscriptions: o servidor faz requisição para o endpoint gravado, então
-- só entram serviços de push conhecidos (ou o token do app Android, 'fcm:'),
-- em https na porta 443. No máximo 10 aparelhos por conta: entrando o 11º, sai
-- o mais antigo. Pode rodar mais de uma vez.

create or replace function public.push_endpoint_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- a data escolhe quem sai no limite: não vem do cliente
    if auth.uid() is not null then new.created_at := now(); end if;
  elsif new.endpoint is not distinct from old.endpoint then
    return new;
  end if;
  if new.endpoint !~ '^(fcm:[^[:space:]]+|https://(fcm\.googleapis\.com|android\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(:443)?/[^[:space:]]*)$' then
    raise exception 'push_endpoint_not_allowed' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists push_endpoint_guard on public.push_subscriptions;
create trigger push_endpoint_guard
  before insert or update on public.push_subscriptions
  for each row execute function public.push_endpoint_guard();

create or replace function public.push_subscriptions_trim()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.push_subscriptions s
  where s.id in (
    select x.id from public.push_subscriptions x
    where x.user_id = new.user_id and x.id <> new.id
    order by x.created_at desc, x.id desc
    offset 9
  );
  return null;
end;
$$;

-- update de user_id: push_register_fcm passa o aparelho para a conta logada.
drop trigger if exists push_subscriptions_trim on public.push_subscriptions;
create trigger push_subscriptions_trim
  after insert or update of user_id on public.push_subscriptions
  for each row execute function public.push_subscriptions_trim();

revoke execute on function public.push_endpoint_guard() from public, anon, authenticated;
revoke execute on function public.push_subscriptions_trim() from public, anon, authenticated;
