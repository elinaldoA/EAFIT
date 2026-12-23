-- Alinha admin_validate_access com a constraint de admin_access e com EXTRA_AREAS
-- do painel: 'marketing' pode ser área extra. A versão aplicada antes não a aceitava
-- (salvar um admin com essa área dava invalid_area). Idempotente; os grants já existentes
-- (revoke de public, anon e authenticated) são mantidos pelo create or replace.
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
