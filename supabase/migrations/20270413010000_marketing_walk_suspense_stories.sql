-- Marketing do Walk: os 14 Stories de suspense (9:16, texto animado + musica, fecho "EAFIT App · Em breve", a 13 revela o nome
-- e a 14 pede o pre-cadastro) entram no fim da fila de Stories (faixa geral, 12h30). Saem com o modulo Walk desligado
-- (hide_when_module = 'walk'). Sem preco, sem data e sem funcao do modulo. Videos: app-react/public/landing/img/marketing/
-- suspense-walk-story-NN.mp4 (gerados por app-admin/scripts/marketing-walk-suspense.mjs com STORY=1).
insert into public.marketing_autopost_queue (position, key, format, caption, media, hide_when_module)
select (select coalesce(max(position), 0) from public.marketing_autopost_queue) + v.n, v.key, 'story', v.caption, v.media::jsonb, 'walk'
from (values
  (1, 'suspense-walk-r01-story', E'Bom dia. 🌅\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-01.mp4"}]'),
  (2, 'suspense-walk-r02-story', E'Cinco minutos até a porta. 🚪\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-02.mp4"}]'),
  (3, 'suspense-walk-r03-story', E'Hoje você anda quanto? 🍂\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-03.mp4"}]'),
  (4, 'suspense-walk-r04-story', E'Chama alguém. 👇\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-04.mp4"}]'),
  (5, 'suspense-walk-r05-story', E'Põe a música. 🎧\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-05.mp4"}]'),
  (6, 'suspense-walk-r06-story', E'Choveu? Olha a brecha. 🌦️\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-06.mp4"}]'),
  (7, 'suspense-walk-r07-story', E'O tênis está esperando. 👟\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-07.mp4"}]'),
  (8, 'suspense-walk-r08-story', E'Sem pressa. 💛\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-08.mp4"}]'),
  (9, 'suspense-walk-r09-story', E'É assim que começa. 📅\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-09.mp4"}]'),
  (10, 'suspense-walk-r10-story', E'Qual é o seu caminho? 🌇\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-10.mp4"}]'),
  (11, 'suspense-walk-r11-story', E'Ele já sabe a hora. 🐕\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-11.mp4"}]'),
  (12, 'suspense-walk-r12-story', E'Vem aí algo novo no EAFIT App. 👀\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-12.mp4"}]'),
  (13, 'suspense-walk-r13-story', E'Agora tem nome. 🚶 EAFIT Walk, em breve no EAFIT App.\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-13.mp4"}]'),
  (14, 'suspense-walk-r14-story', E'Deixa seu e-mail e a gente avisa no dia. 🚶\n\nSiga @eafitapp e entre na lista: eafit.com.br/walk/?origem=story#avise-me 👟\n\n#EAFITWalk', '[{"type":"video","url":"https://eafit.com.br/img/marketing/suspense-walk-story-14.mp4"}]')
) as v(n, key, caption, media)
where not exists (select 1 from public.marketing_autopost_queue q where q.key = v.key);
