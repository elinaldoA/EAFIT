-- Marketing: os 8 stories de suspense da corrida que sobraram (s03 a s09 e s14) saem da fila. Eles só saíam com o
-- módulo de corrida desligado e o EAFIT Run já foi lançado; ficavam presos na fila para sempre. Os vídeos foram apagados.
update public.marketing_autopost_queue set skipped_at = now()
where key in (
  'suspense-corrida-s03-story', 'suspense-corrida-s04-story', 'suspense-corrida-s05-story', 'suspense-corrida-s06-story',
  'suspense-corrida-s07-story', 'suspense-corrida-s08-story', 'suspense-corrida-s09-story', 'suspense-corrida-s14-story'
) and posted_at is null and skipped_at is null;
