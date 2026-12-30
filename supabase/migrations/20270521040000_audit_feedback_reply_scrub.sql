-- LGPD: o texto da resposta a um feedback ficava em admin_audit_log sem apontar
-- para a pessoa, então sobrevivia à exclusão da conta. A função admin-broadcast
-- parou de gravá-lo; aqui sai o que já estava gravado (o registro de que houve
-- o envio continua).
update public.admin_audit_log
   set details = (details - 'body') || jsonb_build_object('reply', true)
 where action = 'broadcastPush'
   and details ->> 'title' = '💬 Resposta ao seu feedback'
   and details ? 'body';
