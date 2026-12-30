-- Pode rodar mais de uma vez.

-- 1) O limite de 5 feedbacks por dia conta por created_at, que o cliente podia
--    mandar no passado.
create or replace function public.feedback_stamp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null then new.created_at := now(); end if;
  return new;
end;
$$;

drop trigger if exists feedback_stamp on public.feedback;
create trigger feedback_stamp
  before insert on public.feedback
  for each row execute function public.feedback_stamp();

revoke execute on function public.feedback_stamp() from public, anon, authenticated;

-- 2) app_settings: só as chaves que o app e o site usam são públicas. O resto
--    (cost_plan, push_cap, league, palavras bloqueadas) só o painel lê.
alter policy app_settings_select_m on public.app_settings
  using (key in ('maintenance', 'banner', 'flags', 'season', 'modules', 'moved', 'min_version') or (select public.is_admin()));

-- 3) search_path fixo.
alter function public.is_minor_meta(jsonb) set search_path = public;
