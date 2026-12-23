-- Prova do aceite do personal (importação de alunos, 20270424030000): o lote
-- (versão e data do aceite, quantidade de linhas) passa a durar 12 meses MESMO se
-- o personal excluir a conta. Base: exercício regular de direitos (LGPD, art. 7º,
-- VI, e art. 16, I).
--
--   * Sai a chave estrangeira em cascata de trainer_invite_batches.trainer_id: o id
--     fica no lote depois que a conta some.
--   * Na exclusão da conta (e só nela), um trigger copia o e-mail para
--     trainer_email, para a prova dizer quem aceitou.
--   * Os 12 meses continuam contados da criação do lote e quem apaga é a limpeza
--     diária que já existe (ops_purge_trainer_invites).
--   * Os convites continuam sendo apagados na exclusão; o batch_id deles segue com
--     on delete set null.
--
-- deleteUserData (delete-account e admin-users) deixa de apagar os lotes. Aplicar
-- esta migration ANTES de implantar as duas funções; qualquer ordem funciona sem
-- erro, mas a prova só é preservada com as duas no ar. Idempotente.

alter table public.trainer_invite_batches add column if not exists trainer_email text;

do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.trainer_invite_batches'::regclass and contype = 'f' and confrelid = 'auth.users'::regclass
  loop
    execute format('alter table public.trainer_invite_batches drop constraint %I', c.conname);
  end loop;
end $$;

-- Continua fechada: só as funções security definer leem e escrevem.
alter table public.trainer_invite_batches enable row level security;
revoke all on public.trainer_invite_batches from anon, authenticated;

create or replace function public.trainer_invite_keep_consent_proof()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.trainer_invite_batches set trainer_email = old.email where trainer_id = old.id;
  return old;
exception when others then
  -- Nunca pode impedir a exclusão da conta. No log, só o código.
  raise warning 'trainer_invite_keep_consent_proof: %', sqlstate;
  return old;
end;
$$;
revoke execute on function public.trainer_invite_keep_consent_proof() from public, anon, authenticated;

drop trigger if exists trainer_invite_keep_consent_proof on auth.users;
create trigger trainer_invite_keep_consent_proof
  before delete on auth.users
  for each row execute function public.trainer_invite_keep_consent_proof();
