-- Push do personal e da resposta do aluno uma vez só. A Edge Function
-- trainer-push passa a montar o texto a partir do que está gravado e marca o
-- registro antes de enviar; reply-push faz o mesmo com a resposta. As tabelas
-- seguem com RLS e sem policy: só o service role enxerga estas colunas.
--
-- Aplicar ANTES de publicar trainer-push, reply-push e send-trainer-scheduled.

alter table public.trainer_messages add column if not exists pushed_at timestamptz;

alter table public.trainer_appointments add column if not exists pushed_at timestamptz;
alter table public.trainer_appointments add column if not exists cancel_pushed_at timestamptz;
alter table public.trainer_appointments add column if not exists response_pushed_status text;
alter table public.trainer_appointments add column if not exists response_pushed_at timestamptz;

alter table public.trainer_charges add column if not exists pushed_at timestamptz;
