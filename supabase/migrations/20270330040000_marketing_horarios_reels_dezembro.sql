-- Marketing: mesmo padrão por rede (Brasília, -03) no que tinha ficado de fora de 20270330010000:
--   Reels da Duda de 08 a 20/12 (12h) e Reel de 30/12 (19h): Instagram 20h00, Facebook 13h00.
--   Carrossel de verão de 22/12 (11h30): Instagram 11h30, Facebook 09h00.
-- Só mexe no que ainda está pendente, é futuro e continua no horário original. Rodar de novo não muda nada.
with posts as (
  select p.id, p.scheduled_at as antes,
         (p.scheduled_at at time zone 'America/Sao_Paulo')::date as dia,
         to_char(p.scheduled_at at time zone 'America/Sao_Paulo', 'HH24:MI') as hora,
         regexp_replace(p.media -> 0 ->> 'url', '.*/', '') as arquivo
  from public.marketing_posts p
  where p.format = 'feed' and p.scheduled_at > now()
    and p.scheduled_at >= '2026-12-08 00:00-03' and p.scheduled_at < '2026-12-31 00:00-03'
),
horarios as (
  select id, antes,
         (dia + case when arquivo = 'verao-treino-1.jpg' then time '11:30' else time '20:00' end) at time zone 'America/Sao_Paulo' as instagram,
         (dia + case when arquivo = 'verao-treino-1.jpg' then time '09:00' else time '13:00' end) at time zone 'America/Sao_Paulo' as facebook
  from posts
  where (arquivo ~ '^duda-.*\.mp4$' and hora = '12:00' and dia <= date '2026-12-20')
     or (arquivo = 'reel-ano.mp4' and hora = '19:00')
     or (arquivo = 'verao-treino-1.jpg' and hora = '11:30')
),
alvos as (
  update public.marketing_post_targets t
  set run_after = case a.platform when 'facebook' then h.facebook else h.instagram end,
      updated_at = now()
  from horarios h, public.marketing_accounts a
  where t.post_id = h.id and a.id = t.account_id
    and a.platform in ('instagram', 'facebook')
    and t.status = 'pending' and t.run_after = h.antes
)
update public.marketing_posts p
set scheduled_at = h.instagram
from horarios h
where p.id = h.id and p.scheduled_at is distinct from h.instagram;
