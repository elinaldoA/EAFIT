-- Marketing: 5 stories de divulgação do EAFIT Run, como segundo story do dia: Instagram às 11h00 e
-- Facebook às 15h00 (Brasília, -03). Rodar de novo não duplica.
do $$
declare
  r record;
  v_post uuid;
  v_media jsonb;
begin
  for r in
    select * from (values
      (date '2026-12-10', 'run-conheca'),
      (date '2026-12-17', 'run-ao-vivo'),
      (date '2026-12-23', 'run-clubes'),
      (date '2026-12-29', 'run-pausa-auto'),
      (date '2027-01-05', 'run-semana')
    ) as v(dia, nome)
  loop
    v_media := jsonb_build_array(jsonb_build_object('url', 'https://eafit.com.br/img/marketing/story-' || r.nome || '.mp4', 'type', 'video'));
    continue when exists (select 1 from public.marketing_posts where media = v_media)
      or exists (select 1 from public.marketing_content_ledger where media_hash = md5(v_media::text));

    insert into public.marketing_posts (caption, media, scheduled_at, created_by, format)
    values ('', v_media, (r.dia + time '11:00') at time zone 'America/Sao_Paulo', null, 'story')
    returning id into v_post;

    insert into public.marketing_post_targets (post_id, account_id, run_after)
    select v_post, id, (r.dia + case platform when 'facebook' then time '15:00' else time '11:00' end) at time zone 'America/Sao_Paulo'
    from public.marketing_accounts where status = 'ok' and platform in ('instagram', 'facebook');
  end loop;
end $$;
