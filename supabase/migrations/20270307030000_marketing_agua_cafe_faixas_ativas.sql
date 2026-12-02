-- Marketing: os stories de café e água estavam presos na fila. As faixas 'cafe' e 'agua' perderam o horário em
-- 20270201020000_marketing_menos_publicacoes (menos publicações por dia) e os itens pendentes ficaram sem sair.
-- Em vez de voltar com esses horários, eles entram nas faixas que já rodam e estavam vazias:
--   café -> bom dia (07:30 seg a sex, 08:00 sáb e dom)
--   água -> hora do treino (11:30)
update public.marketing_autopost_queue set slot = 'bomdia'
where slot = 'cafe' and posted_at is null and skipped_at is null;

update public.marketing_autopost_queue set slot = 'treino'
where slot = 'agua' and posted_at is null and skipped_at is null;
