-- Marketing do Walk: as 14 pecas de suspense (Reels 9:16, texto animado + musica, fecho "Em breve" e chamada para a lista
-- de pre-cadastro) entram no fim da fila de Reels. Saem com o modulo Walk desligado (hide_when_module = 'walk') e param
-- quando ele liga. Sem preco, sem data e sem funcao do modulo. Videos: app-react/public/landing/img/marketing/suspense-walk-reel-NN.mp4
-- (gerados por app-admin/scripts/marketing-walk-suspense.mjs). Legendas: marketing/walk-textos-pecas.md.
insert into public.marketing_autopost_queue (position, key, format, caption, media, hide_when_module)
select (select coalesce(max(position), 0) from public.marketing_autopost_queue) + v.n, v.key, 'reel', v.caption, v.media::jsonb, 'walk'
from (values
  (1, 'suspense-walk-r01-reel', E'Um passo de cada vez. 👟\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-01.mp4"}]'),
  (2, 'suspense-walk-r02-reel', E'Sério. Não precisa. 🌅\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-02.mp4"}]'),
  (3, 'suspense-walk-r03-reel', E'Quantos passos tem do seu sofá até a rua? 🛋️➡️🚪\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-03.mp4"}]'),
  (4, 'suspense-walk-r04-reel', E'Marca essa pessoa. 👇\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-04.mp4"}]'),
  (5, 'suspense-walk-r05-reel', E'Alguns treinadores têm quatro patas. 🐕\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-05.mp4"}]'),
  (6, 'suspense-walk-r06-reel', E'E amanhã contam de novo. 🍂\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-06.mp4"}]'),
  (7, 'suspense-walk-r07-reel', E'Manda pra alguém que precisa ler isso. 💛\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-07.mp4"}]'),
  (8, 'suspense-walk-r08-reel', E'Responde nos comentários. 🎧\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-08.mp4"}]'),
  (9, 'suspense-walk-r09-reel', E'Todo dia tem uma desculpa. E quase todo dia tem uma brecha. 🌦️\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-09.mp4"}]'),
  (10, 'suspense-walk-r10-reel', E'Qual é o seu? Conta aqui. 🌇\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-10.mp4"}]'),
  (11, 'suspense-walk-r11-reel', E'É assim que vira hábito. 📅\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-11.mp4"}]'),
  (12, 'suspense-walk-r12-reel', E'Está chegando. 👀\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-12.mp4"}]'),
  (13, 'suspense-walk-r13-reel', E'Agora você sabe o nome. 🚶 EAFIT Walk, em breve no EAFIT App.\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-13.mp4"}]'),
  (14, 'suspense-walk-r14-reel', E'Deixa seu e-mail e a gente avisa no dia. 🚶\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=post#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-reel-14.mp4"}]')
) as v(n, key, caption, media)
where not exists (select 1 from public.marketing_autopost_queue q where q.key = v.key);
