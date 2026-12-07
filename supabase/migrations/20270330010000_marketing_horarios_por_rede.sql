-- Marketing: horários por rede nos carrosséis e Reels agendados de 21/12/2026 a 02/01/2027
-- (Brasília, -03). Antes, as duas redes saíam juntas: carrossel 11h30 e Reel 19h.
--
--              Instagram        Facebook
--   carrossel  11h30            09h00
--   Reel       20h00            13h00
--   Reel 24/12 e 31/12: 17h00 no Instagram (à noite o público está na ceia).
--
-- Só mexe no que ainda está pendente, é futuro e continua no horário original: o que foi
-- remarcado no painel fica como está. Rodar de novo não muda nada.
-- scheduled_at (o horário mostrado no painel) acompanha o do Instagram.
with agendados as (
  select p.id,
         p.scheduled_at as antes,
         (p.scheduled_at at time zone 'America/Sao_Paulo')::date as dia,
         p.media -> 0 ->> 'type' = 'video' as reel
  from public.marketing_posts p
  where p.scheduled_at >= '2026-12-21 00:00-03' and p.scheduled_at < '2027-01-03 00:00-03'
    and p.scheduled_at > now()
    and p.format = 'feed'
    and (p.scheduled_at at time zone 'America/Sao_Paulo')::time
        = case when p.media -> 0 ->> 'type' = 'video' then time '19:00' else time '11:30' end
    and p.media -> 0 ->> 'url' ~ '/img/marketing/(reel-duda-|feed-)'
),
horarios as (
  select id, antes,
         (dia + case
            when not reel then time '11:30'
            when to_char(dia, 'MM-DD') in ('12-24', '12-31') then time '17:00'
            else time '20:00'
          end) at time zone 'America/Sao_Paulo' as instagram,
         (dia + case when reel then time '13:00' else time '09:00' end) at time zone 'America/Sao_Paulo' as facebook
  from agendados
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
