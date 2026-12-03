-- Tira a menção a cartão de crédito do texto da landing guardado no banco (FAQ).
-- Idempotente: rodar de novo não muda nada.
update public.landing_content
set content = replace(content::text,
    'começar a usar agora, sem cartão de crédito.', 'começar a usar agora.')::jsonb,
  updated_at = now()
where content::text like '%sem cartão de crédito%';
