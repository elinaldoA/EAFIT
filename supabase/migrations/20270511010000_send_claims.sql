-- Reserva de envio: uma linha por (envio, pessoa), gravada ANTES de o e-mail ou
-- o push sair. A chave primária impede que a mesma rotina, rodando de novo ou
-- duas vezes ao mesmo tempo, mande outra vez (ver functions/_shared/sendOnce.ts).
-- Só a service role grava e lê.
create table if not exists public.send_claims (
  key text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (key, user_id)
);
create index if not exists send_claims_user_idx on public.send_claims (user_id);
create index if not exists send_claims_created_idx on public.send_claims (created_at);

alter table public.send_claims enable row level security;
revoke all on public.send_claims from anon, authenticated;

select cron.schedule(
  'purge-send-claims-daily',
  '40 5 * * *',
  $$ delete from public.send_claims where created_at < now() - interval '90 days'; $$
);
