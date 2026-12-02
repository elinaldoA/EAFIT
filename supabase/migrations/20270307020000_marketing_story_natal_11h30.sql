-- Marketing: o story de Natal sai na faixa das 11:30 (treino), no lugar da faixa das 12:30.
update public.marketing_autopost_queue set slot = 'treino' where key = 'temporada-story' and posted_at is null;
