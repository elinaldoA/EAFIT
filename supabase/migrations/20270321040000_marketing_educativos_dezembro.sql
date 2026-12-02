-- Marketing: 10 stories (quiz, curiosidades e "você sabia") na faixa das 12:30 e 5 carrosséis educativos
-- intercalados no feed. Os carrosséis levam requires_module = 'corrida' porque, enquanto houver post de módulo
-- ligado pendente, os demais não saem.

insert into public.marketing_autopost_queue (position, key, format, caption, media)
select v.position, 'story-dez-' || v.nome || '-story', 'story', '',
  jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/story-dez-' || v.nome || '.mp4', 'type', 'video'))
from (values
  (300, 'quiz-musculo'),
  (301, 'cur-600'),
  (302, 'app-rota'),
  (303, 'cur-coracao'),
  (304, 'quiz-supino'),
  (305, 'app-clube'),
  (306, 'cur-gluteo'),
  (307, 'cur-ossos'),
  (308, 'app-mapa'),
  (309, 'cur-descida')
) as v(position, nome)
on conflict (key) do nothing;

-- Abre espaço (a posição é inteira) para intercalar o segundo e o terceiro carrossel.
update public.marketing_autopost_queue set position = 27 where key = 'corrida-ao-vivo-feed' and position = 26;
update public.marketing_autopost_queue set position = 31 where key = 'corrida-desafios-feed' and position = 30;

insert into public.marketing_autopost_queue (position, key, format, caption, media, requires_module)
select v.position, v.key, 'feed', v.caption, v.media::jsonb, 'corrida'
from (values
  (21, 'edu-serie-feed',
E'Está começando e a ficha parece outro idioma? 🤔\nSalve este post e mande para quem acabou de entrar na academia.\nComece agora. Link na bio 👇\n\n#iniciante #academia #musculacao #treino #EAFIT',
  '[{"url":"https://eafit.com.br/img/marketing/edu-serie-1.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-serie-2.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-serie-3.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-serie-4.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-serie-5.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-serie-6.jpg","type":"image"}]'),
  (26, 'edu-reserva-feed',
E'Você sabe medir o esforço de uma série? 💪\nSalve para conferir no próximo treino.\nComece agora. Link na bio 👇\n\n#treino #musculacao #hipertrofia #academia #EAFIT',
  '[{"url":"https://eafit.com.br/img/marketing/edu-reserva-1.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-reserva-2.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-reserva-3.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-reserva-4.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-reserva-5.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-reserva-6.jpg","type":"image"}]'),
  (30, 'edu-progressao-feed',
E'Fazendo sempre igual há semanas? 📈\nSalve estas formas de progredir.\nComece agora. Link na bio 👇\n\n#progressao #musculacao #treino #academia #EAFIT',
  '[{"url":"https://eafit.com.br/img/marketing/edu-progressao-1.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-progressao-2.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-progressao-3.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-progressao-4.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-progressao-5.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-progressao-6.jpg","type":"image"}]'),
  (200, 'edu-composto-feed',
E'Seu treino tem mais composto ou isolado? 🏋️\nSalve e confira a sua ficha.\nComece agora. Link na bio 👇\n\n#treino #musculacao #academia #exercicios #EAFIT',
  '[{"url":"https://eafit.com.br/img/marketing/edu-composto-1.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-composto-2.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-composto-3.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-composto-4.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-composto-5.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-composto-6.jpg","type":"image"}]'),
  (201, 'edu-oms-feed',
E'Você está se movimentando o suficiente? 🚶\nSegundo a OMS, adultos devem fazer pelo menos 150 minutos de atividade moderada por semana e força em 2 dias ou mais.\nTem alguma condição de saúde? Procure orientação profissional.\nComece agora. Link na bio 👇\n\n#saude #atividadefisica #treino #corrida #EAFIT',
  '[{"url":"https://eafit.com.br/img/marketing/edu-oms-1.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-oms-2.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-oms-3.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-oms-4.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-oms-5.jpg","type":"image"},{"url":"https://eafit.com.br/img/marketing/edu-oms-6.jpg","type":"image"}]')
) as v(position, key, caption, media)
on conflict (key) do nothing;
