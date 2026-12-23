-- Fim do insert direto na auditoria do painel.
--
-- A 20270420010000_admin_audit_via_rpc.sql criou as RPCs admin_* que gravam a ação
-- e o admin_audit_log na mesma transação, e o painel novo passou a usar só elas.
-- Esta migration remove a policy que ainda deixava o navegador inserir direto no
-- log. Já foi aplicada em produção à mão em 2026-12-23; o arquivo existe para que
-- um banco novo (supabase db push) fique igual à produção.
--
-- A auditoria continua sendo escrita pelas RPCs (security definer) e pelas Edge
-- Functions (service_role), que não passam por policy. A leitura ("admin reads
-- audit log") não muda. Idempotente.

drop policy if exists "admin writes own audit entries" on public.admin_audit_log;
