-- Marketing: 9 stories de dezembro, 3 por faixa. Bom dia e treino entram depois dos de café e água que ainda
-- esperam; a faixa de criar conta estava vazia.
insert into public.marketing_autopost_queue (position, key, format, slot, caption, media)
select v.position, 'story-dez-' || v.nome || '-story', 'story', v.slot, '',
  jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/story-dez-' || v.nome || '.mp4', 'type', 'video'))
from (values
  (200, 'bomdia', 'checkin'),
  (201, 'bomdia', 'sono'),
  (202, 'bomdia', 'respiracao'),
  (210, 'conta', 'ficha'),
  (211, 'conta', 'gpx'),
  (212, 'conta', 'conta'),
  (220, 'treino', 'texto'),
  (221, 'treino', 'codigo'),
  (222, 'treino', 'compras')
) as v(position, slot, nome)
on conflict (key) do nothing;
