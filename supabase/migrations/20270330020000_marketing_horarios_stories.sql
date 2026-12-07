-- Marketing: stories agendados de Natal, Ano Novo e verão (12/12/2026 a 07/01/2027) saem de 18h
-- para a manhã (Brasília, -03): Instagram às 09h00, Facebook às 12h00.
-- Nas métricas da conta, os stories do Instagram alcançam bem mais entre 7h e 12h do que à tarde
-- (ver 20270306060000). Para o Facebook não há medição própria: 12h é referência de mercado.
--
-- Só mexe no que ainda está pendente, é futuro e continua às 18h. Rodar de novo não muda nada.
-- scheduled_at (o horário mostrado no painel) acompanha o do Instagram.
with horarios as (
  select p.id,
         p.scheduled_at as antes,
         ((p.scheduled_at at time zone 'America/Sao_Paulo')::date + time '09:00') at time zone 'America/Sao_Paulo' as instagram,
         ((p.scheduled_at at time zone 'America/Sao_Paulo')::date + time '12:00') at time zone 'America/Sao_Paulo' as facebook
  from public.marketing_posts p
  where p.format = 'story'
    and p.scheduled_at >= '2026-12-12 00:00-03' and p.scheduled_at < '2027-01-08 00:00-03'
    and (p.scheduled_at at time zone 'America/Sao_Paulo')::time = time '18:00'
    -- as 9h do mesmo dia ainda não passaram
    and ((p.scheduled_at at time zone 'America/Sao_Paulo')::date + time '09:00') at time zone 'America/Sao_Paulo' > now()
    and p.media -> 0 ->> 'url' ~ '/img/marketing/story-(natal|verao|ano)-'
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
where p.id = h.id;
