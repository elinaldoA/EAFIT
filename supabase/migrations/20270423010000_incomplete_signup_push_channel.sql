-- Cadastro incompleto (Q5): o lembrete passa a ter push como complemento do
-- e-mail (send-incomplete-signup-emails). A tabela incomplete_signup_emails
-- (migration 20270402010000) ganha o canal que de fato entregou cada passo, para
-- auditoria e para medir se o push ajuda. Idempotente; sem mudança de RLS (já
-- ativada, sem acesso para anon/authenticated: só a Edge Function, via service
-- role, lê e escreve). Linhas antigas ficam como e-mail, que era o único canal.
--
-- Aplicar DEPOIS de implantar a função nova (a função grava as duas colunas).
-- O agendamento do cron não muda (send-incomplete-signup-emails-daily).

alter table public.incomplete_signup_emails
  add column if not exists email_sent boolean not null default true,
  add column if not exists push_sent boolean not null default false;

alter table public.incomplete_signup_emails enable row level security;
revoke all on public.incomplete_signup_emails from anon, authenticated;

comment on column public.incomplete_signup_emails.email_sent is 'o passo saiu por e-mail';
comment on column public.incomplete_signup_emails.push_sent is 'o passo saiu por push (complemento, só kind profile, passos 1 e 2)';
