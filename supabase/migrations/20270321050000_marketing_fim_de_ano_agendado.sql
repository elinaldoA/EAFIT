-- Marketing: pacote de Natal, Ano Novo e verão com dia e hora marcados (fora da fila do autopost),
-- no Instagram e no Facebook. Horários em Brasília (-03). Rodar de novo não duplica.
do $$
declare
  r record;
  v_post uuid;
  v_media jsonb;
begin
  for r in
    select * from (values
      ('2026-12-12 18:00-03', 'story', 'story-natal-curto.mp4', ''),
      ('2026-12-18 18:00-03', 'story', 'story-natal-viagem.mp4', ''),
      ('2026-12-21 18:00-03', 'story', 'story-verao-agua.mp4', ''),
      ('2026-12-22 11:30-03', 'feed', 'verao-treino', E'Verão chegando e o treino continua ☀️\nSalve estes cuidados e mande para quem treina com você.\nTem alguma condição de saúde? Procure orientação profissional.\nComece agora. Link na bio 👇\n\n#verao #treino #corrida #hidratacao #EAFIT'),
      ('2026-12-23 18:00-03', 'story', 'story-natal-plano.mp4', ''),
      ('2026-12-24 18:00-03', 'story', 'story-natal-mensagem.mp4', ''),
      ('2026-12-28 18:00-03', 'story', 'story-verao-horario.mp4', ''),
      ('2026-12-29 18:00-03', 'story', 'story-ano-meta.mp4', ''),
      ('2026-12-30 19:00-03', 'feed', 'reel-ano.mp4', E'O que você construiu em dezembro? 🎆\nMuito ou pouco, foi seu. Veja treinos, séries e a sua maior sequência na retrospectiva do mês.\nComenta aqui o que você quer repetir em janeiro.\n👉 Link na bio\n\n#retrospectiva #treino #academia #anonovo #EAFIT'),
      ('2026-12-31 18:00-03', 'story', 'story-ano-feliz.mp4', ''),
      ('2027-01-04 18:00-03', 'story', 'story-verao-sinais.mp4', ''),
      ('2027-01-07 18:00-03', 'story', 'story-verao-clima.mp4', '')
    ) as v(quando, formato, arquivo, legenda)
  loop
    if r.arquivo = 'verao-treino' then
      select jsonb_agg(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/verao-treino-' || i || '.jpg', 'type', 'image') order by i)
      into v_media from generate_series(1, 6) i;
    else
      v_media := jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/' || r.arquivo, 'type', 'video'));
    end if;

    continue when exists (select 1 from public.marketing_posts where media = v_media);

    insert into public.marketing_posts (caption, media, scheduled_at, created_by, format)
    values (r.legenda, v_media, r.quando::timestamptz, null, r.formato)
    returning id into v_post;

    insert into public.marketing_post_targets (post_id, account_id, run_after)
    select v_post, id, r.quando::timestamptz
    from public.marketing_accounts where status = 'ok' and platform in ('instagram', 'facebook');
  end loop;
end $$;
