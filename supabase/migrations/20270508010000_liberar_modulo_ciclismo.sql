-- Abertura automática do EAFIT Bike (módulo 'ciclismo'), como no Run e no Walk:
-- em 2027-02-01 10h de Brasília (13h UTC) o job acrescenta 'ciclismo' em
-- app_settings 'modules'.enabled, o mesmo campo que o painel admin edita em
-- Configurações do app > Módulos, e se desagenda.
-- Para cancelar ou mudar a data antes: select cron.unschedule('liberar-modulo-ciclismo');
-- e rode este schedule de novo com outro dia/hora (cron em UTC).
select cron.schedule(
  'liberar-modulo-ciclismo',
  '0 13 1 2 *',
  $$
  insert into public.app_settings (key, value)
  values ('modules', jsonb_build_object('enabled', jsonb_build_array('ciclismo')))
  on conflict (key) do update
    set value = jsonb_set(
      coalesce(public.app_settings.value, '{}'::jsonb),
      '{enabled}',
      (
        select coalesce(jsonb_agg(distinct e), '[]'::jsonb) || '["ciclismo"]'::jsonb
        from jsonb_array_elements(coalesce(public.app_settings.value->'enabled', '[]'::jsonb)) e
        where e <> '"ciclismo"'::jsonb
      )
    );
  select cron.unschedule('liberar-modulo-ciclismo');
  $$
);
