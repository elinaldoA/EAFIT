-- Marketing: segundo lote de stories de dezembro, 5 por faixa, depois dos do primeiro lote.
insert into public.marketing_autopost_queue (position, key, format, slot, caption, media)
select v.position, 'story-dez-' || v.nome || '-story', 'story', v.slot, '',
  jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/story-dez-' || v.nome || '.mp4', 'type', 'video'))
from (values
  (230, 'bomdia', 'jejum'),
  (231, 'bomdia', 'suplementos'),
  (232, 'bomdia', 'medidas'),
  (233, 'bomdia', 'retrospectiva'),
  (234, 'bomdia', 'cardio'),
  (240, 'treino', 'metas'),
  (241, 'treino', 'fotos'),
  (242, 'treino', 'nota'),
  (243, 'treino', 'descanso'),
  (244, 'treino', 'aquecimento'),
  (250, 'conta', 'dieta'),
  (251, 'conta', 'dados'),
  (252, 'conta', 'instalar'),
  (253, 'conta', 'codigo_personal'),
  (254, 'conta', 'idioma')
) as v(position, slot, nome)
on conflict (key) do nothing;
