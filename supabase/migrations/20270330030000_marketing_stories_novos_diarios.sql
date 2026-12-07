-- Marketing: sai da fila o que é story antigo e entram os stories novos (telas atuais, tema claro),
-- um por dia com data marcada, de 08/12/2026 a 02/01/2027, no Instagram às 09h00 e no Facebook às
-- 12h00 (Brasília, -03). Os de Natal, Ano Novo e verão já estão agendados (20270321050000), o que
-- completa um por dia até 02/01, mais 04/01 e 07/01. Rodar de novo não duplica.

-- Stories pendentes da fila automática (os já publicados ficam, o rodízio de temas os consulta).
delete from public.marketing_autopost_queue where format = 'story' and posted_at is null;

do $$
declare
  r record;
  v_post uuid;
  v_media jsonb;
  v_instagram timestamptz;
begin
  for r in
    select * from (values
      (date '2026-12-08', 'mito-dor'),
      (date '2026-12-09', 'corrida'),
      (date '2026-12-10', 'musculo-descanso'),
      (date '2026-12-11', 'run-clima'),
      (date '2026-12-13', 'mito-peso'),
      (date '2026-12-14', 'proteina'),
      (date '2026-12-15', 'correr-devagar'),
      (date '2026-12-16', 'carga'),
      (date '2026-12-17', 'musculos'),
      (date '2026-12-19', 'recordes'),
      (date '2026-12-20', 'run-desafios'),
      (date '2026-12-22', 'mito-suor'),
      (date '2026-12-25', 'depois-da-ceia'),
      (date '2026-12-26', 'aquecimento'),
      (date '2026-12-27', 'anotar-comida'),
      (date '2026-12-30', 'pouco-tempo'),
      (date '2027-01-01', 'primeiro-treino'),
      (date '2027-01-02', 'mito-detox')
    ) as v(dia, nome)
  loop
    v_media := jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/story-' || r.nome || '.mp4', 'type', 'video'));
    v_instagram := (r.dia + time '09:00') at time zone 'America/Sao_Paulo';

    -- Data que já passou, ou story que já foi agendado ou publicado.
    continue when v_instagram <= now()
      or exists (select 1 from public.marketing_posts where media = v_media)
      or exists (select 1 from public.marketing_content_ledger where media_hash = md5(v_media::text));

    insert into public.marketing_posts (caption, media, scheduled_at, created_by, format)
    values ('', v_media, v_instagram, null, 'story')
    returning id into v_post;

    insert into public.marketing_post_targets (post_id, account_id, run_after)
    select v_post, id,
           case platform when 'facebook' then (r.dia + time '12:00') at time zone 'America/Sao_Paulo' else v_instagram end
    from public.marketing_accounts where status = 'ok' and platform in ('instagram', 'facebook');
  end loop;
end $$;
