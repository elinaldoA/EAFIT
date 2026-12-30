-- Objetos NOVOS criados pelo papel postgres (migrations e SQL Editor) deixam de
-- nascer abertos para anon e authenticated. Não mexe em nada que já existe
-- (create or replace mantém as permissões atuais). Pode rodar mais de uma vez.
--
-- A partir daqui, toda migration precisa conceder o que for usado, por exemplo:
--   grant select, insert, update, delete on public.tabela to authenticated;
--   grant usage on sequence public.tabela_id_seq to authenticated; -- serial antigo
--   grant execute on function public.fn(args) to authenticated;
-- Isso vale também para função usada dentro de policy, e para drop + create
-- (que perde as permissões). Gatilhos disparam sem grant. service_role continua
-- recebendo tudo.
--
-- O execute para PUBLIC é padrão global do Postgres: só sai sem "in schema".
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
-- Os padrões do papel supabase_admin (objetos criados pela própria plataforma)
-- não podem ser alterados pelo postgres e ficam como estão.
