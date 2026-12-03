-- Marketing: postou, apagou. Post publicado sai do painel (e a mídia dele sai do
-- armazenamento) sozinho; nas redes ele continua. Fica só uma marca mínima, sem texto
-- nem arquivo, para a fila não repetir conteúdo e para a origem dos cadastros.
--   * 1 hora depois quando saiu em todas as redes; 48 horas quando alguma falhou
--     (tempo para tentar de novo).
--   * Post com envio pendente ou em andamento não é tocado; cancelado sem publicação também não.

create table if not exists public.marketing_content_ledger (
  id bigint generated always as identity primary key,
  short_id text not null,
  media_hash text not null,
  caption_hash text,
  published_at timestamptz not null default now()
);
create index if not exists marketing_content_ledger_media_idx on public.marketing_content_ledger (media_hash);
create index if not exists marketing_content_ledger_caption_idx on public.marketing_content_ledger (caption_hash);
alter table public.marketing_content_ledger enable row level security;
revoke all on public.marketing_content_ledger from anon, authenticated;

-- Apaga os posts publicados e devolve as URLs de mídia que ficaram sem uso,
-- para a Edge Function remover os arquivos (o SQL não apaga do Storage).
create or replace function public.marketing_purge_published()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ids uuid[];
  v_urls text[];
begin
  select array_agg(post_id) into v_ids from (
    select post_id from public.marketing_post_targets
    group by post_id
    having bool_or(status = 'published')
      and not bool_or(status in ('pending', 'processing'))
      and not bool_or(coalesce(locked_until > now(), false))
      and max(updated_at) < now() - case when bool_or(status = 'failed') then interval '48 hours' else interval '1 hour' end
  ) prontos;

  -- Linha da fila que já saiu: fica 3 dias porque o rodízio de temas a consulta.
  delete from public.marketing_autopost_queue
  where posted_at < now() - interval '3 days' and (post_id is null or post_id = any(coalesce(v_ids, '{}')));

  if v_ids is null then
    return jsonb_build_object('removed', 0, 'unused', '[]'::jsonb);
  end if;

  insert into public.marketing_content_ledger (short_id, media_hash, caption_hash, published_at)
  select left(p.id::text, 8), md5(p.media::text),
         case when btrim(p.caption) <> '' then md5(btrim(p.caption)) end,
         coalesce((select max(t.published_at) from public.marketing_post_targets t where t.post_id = p.id), p.created_at)
  from public.marketing_posts p where p.id = any(v_ids);

  select array_agg(distinct m ->> 'url') into v_urls
  from public.marketing_posts p, jsonb_array_elements(p.media) m
  where p.id = any(v_ids);

  delete from public.marketing_posts where id = any(v_ids);

  return jsonb_build_object(
    'removed', cardinality(v_ids),
    'unused', coalesce((
      select jsonb_agg(u) from unnest(v_urls) u
      where not exists (select 1 from public.marketing_posts p, jsonb_array_elements(p.media) m where m ->> 'url' = u)
        and not exists (
          select 1 from public.marketing_autopost_queue q, jsonb_array_elements(q.media) m
          where q.posted_at is null and m ->> 'url' = u)
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.marketing_purge_published() from public, anon, authenticated;
grant execute on function public.marketing_purge_published() to service_role;

CREATE OR REPLACE FUNCTION public.marketing_autopost_run(p_format text, p_slot text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_item public.marketing_autopost_queue;
  v_accounts uuid[];
  v_post uuid;
  v_season text := public.marketing_active_season();
  v_focus text := (select focus_module from public.marketing_autopost_settings where id);
  v_pass int := 0; -- 0 = com o foco; 1 = reserva (faixa sem item da campanha: sai o conteúdo normal)
begin
  if not coalesce((select enabled from public.marketing_autopost_settings where id), false) then return null; end if;

  select array_agg(id) into v_accounts from public.marketing_accounts
  where status = 'ok' and platform in ('instagram', 'facebook');
  if coalesce(cardinality(v_accounts), 0) = 0 then return null; end if;

  loop
    -- Item da temporada no ar primeiro; item de outra temporada espera. Item que depende de um
    -- módulo só sai com o módulo ligado; item "Em breve" some quando o módulo liga.
    select * into v_item from public.marketing_autopost_queue
    where posted_at is null and skipped_at is null and format = p_format and slot is not distinct from p_slot
      and (season is null or season = v_season)
      and (requires_module is null or public.marketing_module_on(requires_module))
      -- Foco total: com focus_module definido, só sai conteúdo daquela campanha (lançamento e "Em breve"),
      -- esteja o módulo ligado ou não, e as faixas que esgotam ficam em silêncio até o foco ser desligado.
      and (v_focus is null or v_pass = 1 or requires_module = v_focus or hide_when_module = v_focus)
      and (hide_when_module is null or not public.marketing_module_on(hide_when_module))
      -- Foco na campanha: enquanto houver item de módulo ligado pendente neste formato, só ele sai
      -- (os demais, inclusive os stories de bom dia, treino, café e água, esperam). Esgotou o formato,
      -- o conteúdo normal volta sozinho.
      and (season is not null or requires_module is not null or not exists (
        select 1 from public.marketing_autopost_queue c
        where c.requires_module is not null and public.marketing_module_on(c.requires_module)
          and c.posted_at is null and c.skipped_at is null and c.format = p_format
          and (c.season is null or c.season = v_season)
      ))
    -- Tema que saiu em qualquer formato nos últimos 3 dias vai para o fim da vez
    -- (feed "treino" ontem não vira story "treino" hoje); só sai se não houver outro.
    order by exists (
        select 1 from public.marketing_autopost_queue q
        where q.posted_at > now() - interval '3 days'
          and public.marketing_autopost_theme(q.key) = public.marketing_autopost_theme(marketing_autopost_queue.key)
      ),
      (season is not null) desc, position
    limit 1
    for update skip locked;
    if not found then
      -- Reserva: a faixa esgotou a campanha em foco; refaz a busca sem o foco (só o que nunca saiu nem foi pulado).
      if v_focus is not null and v_pass = 0 then v_pass := 1; continue; end if;
      return null;
    end if;

    -- Repetido: mesma mídia, ou mesma legenda (não vazia) de um post que não foi cancelado,
    -- ou a marca de um post já publicado e apagado do painel (marketing_content_ledger).
    if exists (
      select 1 from public.marketing_content_ledger l
      where l.media_hash = md5(v_item.media::text)
         or (btrim(v_item.caption) <> '' and l.caption_hash = md5(btrim(v_item.caption)))
    ) or exists (
      select 1 from public.marketing_posts p
      where p.id is distinct from v_item.post_id
        and (
          p.media = v_item.media
          or (btrim(v_item.caption) <> '' and btrim(p.caption) = btrim(v_item.caption))
        )
        and not exists (
          select 1 from public.marketing_post_targets t
          where t.post_id = p.id
          having bool_and(t.status = 'canceled')
        )
    ) then
      update public.marketing_autopost_queue set skipped_at = now() where id = v_item.id;
      insert into public.admin_audit_log (admin_id, target_user_id, action, details)
      values (null, null, 'marketingAutopostSkip', jsonb_build_object('key', v_item.key, 'format', v_item.format, 'reason', 'repetido'));
      continue;
    end if;
    exit;
  end loop;

  -- TikTok fora do autopost até o app ser auditado (ver o cabeçalho desta migration).

  -- Reel é post de feed com vídeo.
  insert into public.marketing_posts (caption, media, scheduled_at, created_by, format)
  values (v_item.caption, v_item.media, null, null, case when v_item.format = 'story' then 'story' else 'feed' end)
  returning id into v_post;

  insert into public.marketing_post_targets (post_id, account_id, run_after)
  select v_post, a, now() from unnest(v_accounts) a;

  update public.marketing_autopost_queue set post_id = v_post, posted_at = now() where id = v_item.id;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (null, null, 'marketingAutopost', jsonb_build_object(
    'post', v_post, 'key', v_item.key, 'format', v_item.format, 'slot', v_item.slot, 'season', v_item.season, 'accounts', cardinality(v_accounts)
  ));
  return v_post;
end;
$function$;
revoke execute on function public.marketing_autopost_run(text, text) from public, anon, authenticated;

select cron.schedule('marketing-cleanup', '20 * * * *', $cron$
  select net.http_post(
    url := 'https://btzdetvoneyhzthsmdrp.supabase.co/functions/v1/marketing',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{"job": "cleanup"}'::jsonb
  )
$cron$);
