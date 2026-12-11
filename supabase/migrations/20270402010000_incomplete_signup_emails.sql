-- E-mail de cadastro incompleto (send-incomplete-signup-emails): todo dia às
-- 11:15 de Brasília (14:15 UTC), pede para concluir o cadastro a quem criou a
-- conta e parou antes de usar o app: e-mail nunca confirmado ('confirm') ou
-- onboarding sem terminar ('profile'). Até 3 lembretes por conta (1º, 3º e 7º
-- dia, com no mínimo 2 dias entre eles, só em contas de até 30 dias).
--
-- A tabela guarda o que já foi enviado: evita repetir o passo e faz o primeiro
-- disparo alcançar as contas que já estavam paradas. Só a Edge Function
-- (service role) lê e escreve; o apagamento da conta leva os registros junto.
--
-- Aplicar só DEPOIS de implantar a função (com --no-verify-jwt). Para conferir
-- quantas pessoas receberiam hoje, sem enviar nada:
--   select net.http_post(
--     url := 'https://btzdetvoneyhzthsmdrp.supabase.co/functions/v1/send-incomplete-signup-emails?dry=1',
--     headers := jsonb_build_object('Content-Type', 'application/json',
--       'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')));
--   select status_code, content from net._http_response order by id desc limit 1;
--
-- Pra desligar: select cron.unschedule('send-incomplete-signup-emails-daily');

create table if not exists public.incomplete_signup_emails (
  user_id uuid not null references auth.users (id) on delete cascade,
  step smallint not null check (step between 1 and 3),
  kind text not null check (kind in ('confirm', 'profile')),
  sent_on date not null default (now() at time zone 'America/Sao_Paulo')::date,
  created_at timestamptz not null default now(),
  primary key (user_id, step)
);

alter table public.incomplete_signup_emails enable row level security;
revoke all on public.incomplete_signup_emails from anon, authenticated;

select cron.schedule(
  'send-incomplete-signup-emails-daily',
  '15 14 * * *',
  $$
  select net.http_post(
    url := 'https://btzdetvoneyhzthsmdrp.supabase.co/functions/v1/send-incomplete-signup-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    )
  );
  $$
);
