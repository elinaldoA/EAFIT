-- Abertura automática do EAFIT Walk (módulo 'caminhada'), como foi com o Run
-- (job liberar-modulo-corrida): em 2027-01-01 10h de Brasília (13h UTC) o job
-- acrescenta 'caminhada' em app_settings 'modules'.enabled, o mesmo campo que
-- o painel admin edita em Configurações do app > Módulos, e se desagenda.
-- O contador do site (/walk/, data-launch) usa este mesmo instante.
-- Para cancelar ou mudar a data antes: select cron.unschedule('liberar-modulo-caminhada');
-- e rode este schedule de novo com outro dia/hora (cron em UTC).
select cron.schedule(
  'liberar-modulo-caminhada',
  '0 13 1 1 *',
  $$
  insert into public.app_settings (key, value)
  values ('modules', jsonb_build_object('enabled', jsonb_build_array('caminhada')))
  on conflict (key) do update
    set value = jsonb_set(
      coalesce(public.app_settings.value, '{}'::jsonb),
      '{enabled}',
      (
        select coalesce(jsonb_agg(distinct e), '[]'::jsonb) || '["caminhada"]'::jsonb
        from jsonb_array_elements(coalesce(public.app_settings.value->'enabled', '[]'::jsonb)) e
        where e <> '"caminhada"'::jsonb
      )
    );
  select cron.unschedule('liberar-modulo-caminhada');
  $$
);
