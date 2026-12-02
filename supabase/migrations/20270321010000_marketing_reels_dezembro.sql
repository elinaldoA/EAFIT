-- Marketing: os 5 reels de dezembro (corrida fantasma, peito ou perna, anilhas, desenho e personal) entram na
-- fila intercalados com os 5 de corrida que já esperavam. Levam requires_module = 'corrida' (mesmo os de
-- academia e personal) porque, enquanto houver reel de módulo ligado pendente, os demais não saem.
-- Ordem: fantasma, peito x perna, 5K, anilhas, amigos, desenho, mitos, personal, força, primeira prova.
insert into public.marketing_autopost_queue (position, key, format, caption, media, requires_module)
select v.position, v.key, 'reel', v.caption,
  jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/' || v.file, 'type', 'video')),
  'corrida'
from (values
  (20, 'reel-dez-fantasma-reel', 'reel-dez-fantasma.mp4',
E'Seu maior rival tem o seu nome. 👻\nNo EAFIT Run você corre de novo uma rota contra a sua corrida anterior e vê se está à frente ou atrás. A voz também avisa a cada km.\nComenta 👻 se você toparia esse duelo.\n👉 Link na bio\n\n#corrida #corridaderua #running #5k #EAFITRun'),
  (24, 'reel-dez-peito-perna-reel', 'reel-dez-peito-perna.mp4',
E'Aposto que você treina mais peito do que perna. 😅\nO EAFIT soma as séries dos últimos 7 dias por músculo e mostra qual está ficando para trás.\nMarca aquele amigo que foge do dia de perna. 🦵\n👉 Link na bio\n\n#musculacao #diadeperna #treino #academia #EAFIT'),
  (30, 'reel-dez-anilhas-reel', 'reel-dez-anilhas.mp4',
E'Ninguém foi para a academia fazer conta. 🧮\nNos exercícios com barra ou leg press, o EAFIT mostra quais anilhas colocar em cada lado.\nQuem aí já montou a barra torta? 🙋\n👉 Link na bio\n\n#musculacao #supino #treino #academia #EAFIT'),
  (100, 'reel-dez-desenho-reel', 'reel-dez-desenho.mp4',
E'Toda corrida faz um desenho. O seu parece o quê? 🗺️\nDesafio: grave sua corrida no EAFIT Run, monte o cartão, poste nos stories e marque a gente.\nNo percurso salvo, os primeiros e os últimos 200 m ficam de fora, para proteger onde você começa e termina.\n👉 Link na bio\n\n#corrida #corridaderua #running #gpsart #EAFITRun'),
  (281, 'reel-dez-personal-reel', 'reel-dez-personal.mp4',
E'Personal não deveria precisar caçar conversa para saber quem pagou. 💸\nNo EAFIT você marca as aulas, o aluno confirma no app e você acompanha as cobranças e os atrasos.\nO pagamento é feito por fora (Pix, dinheiro...) e você dá baixa no app.\nSalva e manda para aquele colega personal.\n👉 Para personais, link na bio\n\n#personaltrainer #consultoriaonline #educacaofisica #personal #EAFIT')
) as v(position, key, file, caption)
on conflict (key) do nothing;
