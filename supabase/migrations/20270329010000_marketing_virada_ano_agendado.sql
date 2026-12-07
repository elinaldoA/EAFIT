-- Marketing: Reels (com a Duda) e carrosséis de 21/12/2026 a 02/01/2027, no Instagram e no Facebook.
-- Carrosséis às 11h30 e Reels às 19h (Brasília, -03). O carrossel de 22/12 e o Reel de 30/12 já
-- estão em 20270321050000. Rodar de novo não duplica.
do $$
declare
  r record;
  v_post uuid;
  v_media jsonb;
begin
  for r in
    select * from (values
      ('2026-12-21 11:30-03', 'carrossel', 'feed-treino-20-min', E'Treino em 20 minutos\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-21 19:00-03', 'reel', 'reel-duda-treino-curto.mp4', E'Só tem 20 minutos?\nAqueça de verdade · Priorize os exercícios grandes · Deixe os extras para depois.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-22 19:00-03', 'reel', 'reel-duda-calor-agua.mp4', E'Esperando a sede para beber água?\nBeba antes do treino · Goles durante · Continue depois.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-23 11:30-03', 'carrossel', 'feed-ceia', E'Ceia sem culpa\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-23 19:00-03', 'reel', 'reel-duda-ceia-sem-culpa.mp4', E'Culpa antes mesmo da ceia?\nComa o que você gosta · Sem pular refeições antes · No outro dia, rotina normal.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-24 11:30-03', 'carrossel', 'feed-natal-pausa', E'Feliz Natal\nDa equipe EAFIT, um ótimo Natal. 🎄\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-24 19:00-03', 'reel', 'reel-duda-vespera.mp4', E'Hoje o plano é estar junto\nUma caminhada em família · Brincar com as crianças · Ou só descansar.\nFeliz Natal! 🎄\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-25 11:30-03', 'carrossel', 'feed-natal-gentileza', E'Seja gentil com você\nDa equipe EAFIT, um ótimo Natal. 🎄\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-25 19:00-03', 'reel', 'reel-duda-natal-descanso.mp4', E'Descansar faz parte do treino\nDurma sem pressa · Esteja com quem você gosta · O treino espera.\nBoas festas! 🎄\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-26 11:30-03', 'carrossel', 'feed-voltar-rotina', E'Como voltar depois das festas\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-26 19:00-03', 'reel', 'reel-duda-volta-sem-pressa.mp4', E'Voltou da ceia querendo treinar dobrado?\nMesma carga de sempre · Sem série extra por culpa · Água e sono em dia.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-27 11:30-03', 'carrossel', 'feed-correr-calor', E'Corrida no calor\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-27 19:00-03', 'reel', 'reel-duda-corrida-no-calor.mp4', E'Correr no sol do meio-dia?\nManhã cedo ou fim da tarde · Ritmo mais leve · Boné, protetor e água.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-28 11:30-03', 'carrossel', 'feed-medir-evolucao', E'4 sinais de evolução\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-28 19:00-03', 'reel', 'reel-duda-sem-balanca.mp4', E'A balança é a única medida?\nA carga que subiu · As semanas que você treinou · Como a roupa veste.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-29 11:30-03', 'carrossel', 'feed-metas-2027', E'Metas que duram\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-29 19:00-03', 'reel', 'reel-duda-meta-pequena.mp4', E'Meta de treinar todo dia?\n3 treinos por semana · Dias marcados · Revisão no fim do mês.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-30 11:30-03', 'carrossel', 'feed-retrospectiva', E'Antes de virar o ano\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-31 11:30-03', 'carrossel', 'feed-feliz-2027', E'Feliz 2027\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2026-12-31 19:00-03', 'reel', 'reel-duda-ultimo-do-ano.mp4', E'Último treino do ano?\nUma corrida leve · Um treino curto · Ou um alongamento.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2027-01-01 11:30-03', 'carrossel', 'feed-primeiro-treino', E'Primeiro treino do ano\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2027-01-01 19:00-03', 'reel', 'reel-duda-comece-leve.mp4', E'Primeiro dia: com tudo?\nMenos carga do que você aguenta · Aprenda o movimento · Suba aos poucos.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2027-01-02 11:30-03', 'carrossel', 'feed-detox-mito', E'Detox pós-festas?\nSalve este post e mande para quem treina com você.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT'),
      ('2027-01-02 19:00-03', 'reel', 'reel-duda-primeiros-5k.mp4', E'Quer correr 5 km em 2027?\nAlterne trote e caminhada · 3 vezes por semana · Aumente devagar.\n👉 Link na bio\n\n#treino #academia #corrida #saude #EAFIT')
    ) as v(quando, tipo, arquivo, legenda)
  loop
    if r.tipo = 'carrossel' then
      select jsonb_agg(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/' || r.arquivo || '-' || i || '.jpg', 'type', 'image') order by i)
      into v_media from generate_series(1, 6) i;
    else
      v_media := jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/' || r.arquivo, 'type', 'video'));
    end if;

    continue when exists (select 1 from public.marketing_posts where media = v_media);

    insert into public.marketing_posts (caption, media, scheduled_at, created_by, format)
    values (r.legenda, v_media, r.quando::timestamptz, null, 'feed')
    returning id into v_post;

    insert into public.marketing_post_targets (post_id, account_id, run_after)
    select v_post, id, r.quando::timestamptz
    from public.marketing_accounts where status = 'ok' and platform in ('instagram', 'facebook');
  end loop;
end $$;
