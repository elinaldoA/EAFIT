-- Teste da importação de alunos (migration 20270424010000_trainer_import_invites.sql).
-- Rodar DEPOIS da migration aplicada, no SQL Editor ou psql. Tudo dentro de
-- begin ... rollback: nada fica gravado e nenhum e-mail é enviado (o envio é da Edge
-- Function). Usa o primeiro personal existente só para simular o login; os
-- e-mails de teste são fictícios (@exemplo.invalid). Falha = exceção com a causa.
-- Os casos de e-mail e nome espelham supabase/functions/_shared/trainerInviteCases.json
-- (o front deve testar os mesmos casos: paridade).
begin;

do $$
declare
  uid uuid;
  r jsonb;
  v_hash text;
  n int;
  v_claimed int;
begin
  -- 1. Higiene de e-mail e nome (paridade com o front)
  assert public.trainer_invite_clean_email('  Maria@Exemplo.Invalid ') = 'maria@exemplo.invalid', 'email: minusculas e trim';
  assert public.trainer_invite_clean_email('a@b') is null, 'email: sem dominio completo';
  assert public.trainer_invite_clean_email('a..b@exemplo.invalid') is null, 'email: pontos seguidos';
  assert public.trainer_invite_clean_email('=cmd@exemplo.invalid') is null, 'email: formula';
  assert public.trainer_invite_clean_email('josé@exemplo.invalid') is null, 'email: nao ASCII';
  assert public.trainer_invite_clean_email('a b@exemplo.invalid') is null, 'email: espaco';
  assert public.trainer_invite_clean_email('') is null and public.trainer_invite_clean_email(null) is null, 'email: vazio';
  assert public.trainer_invite_clean_name('  Maria   da  Silva ') = 'Maria da Silva', 'nome: espacos';
  assert public.trainer_invite_clean_name('=HYPERLINK("http://x.com","a")') = 'HYPERLINKhttpx com,a', 'nome: formula e link';
  assert public.trainer_invite_clean_name('-2+3') = '23', 'nome: formula com sinais';
  assert public.trainer_invite_clean_name('@joao') = 'joao', 'nome: arroba';
  assert public.trainer_invite_clean_name('Ana.Silva') = 'Ana Silva', 'nome: ponto vira espaco';
  assert public.trainer_invite_clean_name('José Ângelo O''Brien') = 'José Ângelo O''Brien', 'nome: acentos e apostrofo';
  assert public.trainer_invite_clean_name(E'x\ty') = 'x y', 'nome: tab';
  assert public.trainer_invite_clean_name(repeat('a', 100)) = repeat('a', 60), 'nome: limite 60';
  assert public.trainer_invite_clean_name('   ') is null and public.trainer_invite_clean_name(null) is null, 'nome: vazio';

  -- 2. RLS ligado e sem policies nas tabelas novas
  assert not exists (
    select 1 from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relname in ('trainer_invites', 'trainer_invite_batches', 'trainer_invite_optouts')
      and not c.relrowsecurity), 'rls desligado';
  assert not exists (select 1 from pg_policies where schemaname = 'public'
    and tablename in ('trainer_invites', 'trainer_invite_batches', 'trainer_invite_optouts')), 'policy inesperada';

  -- 3. Fluxo como personal (login simulado)
  select t.user_id into uid from public.trainers t
    join auth.users u on u.id = t.user_id and u.email_confirmed_at is not null limit 1;
  assert uid is not null, 'sem personal para simular';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
  delete from public.trainer_invites where trainer_id = uid;  -- só dentro desta transação

  r := public.trainer_import_preview(jsonb_build_array(
    jsonb_build_object('line', 2, 'name', 'Ana', 'email', 'ana@exemplo.invalid'),
    jsonb_build_object('line', 3, 'name', '=1+1', 'email', 'bia@exemplo.invalid'),
    jsonb_build_object('line', 4, 'name', 'Dup', 'email', 'ANA@exemplo.invalid'),
    jsonb_build_object('line', 5, 'name', 'Ruim', 'email', 'nao-e-email')
  ));
  assert (r->'summary'->>'ok')::int = 2, 'preview: 2 ok';
  assert (r->'summary'->>'duplicate_in_file')::int = 1, 'preview: 1 duplicada';
  assert (r->'summary'->>'invalid_email')::int = 1, 'preview: 1 invalida';
  assert r->'rows'->1->>'name' = '11', 'preview: nome da formula limpo';
  assert (select count(*) from public.trainer_invites where trainer_id = uid) = 0, 'preview nao grava';

  begin
    perform public.trainer_import_confirm('[{"email":"ana@exemplo.invalid"}]'::jsonb, 'v0', 'pt');
    assert false, 'confirm sem aceite deveria falhar';
  exception when others then
    assert sqlerrm = 'consent_required', 'confirm: erro esperado consent_required, veio ' || sqlerrm;
  end;

  r := public.trainer_import_confirm(jsonb_build_array(
    jsonb_build_object('name', 'Ana', 'email', 'ana@exemplo.invalid'),
    jsonb_build_object('name', 'Bia', 'email', 'bia@exemplo.invalid'),
    jsonb_build_object('name', 'Opt', 'email', 'opt@exemplo.invalid')
  ), 'v1', 'pt');
  assert (r->>'queued')::int = 3, 'confirm: 3 enfileirados';

  r := public.trainer_import_preview(jsonb_build_array(jsonb_build_object('email', 'ana@exemplo.invalid')));
  assert (r->'summary'->>'already_invited')::int = 1, 'repetir: ja convidado';

  -- Descadastro: o convite não sai e o endereço fica bloqueado
  v_hash := public.trainer_invite_hash('opt@exemplo.invalid');
  perform public.ops_trainer_invite_optout(v_hash, 'optout');
  assert (select status from public.trainer_invites where trainer_id = uid and email_hash = v_hash) = 'opted_out', 'optout: status';
  assert (select email from public.trainer_invites where trainer_id = uid and email_hash = v_hash) is null, 'optout: e-mail apagado';

  -- Fila: só os dois válidos, respeitando o teto diário; nada é enviado aqui
  select count(*) into v_claimed from public.ops_claim_trainer_invites(10, 150) c where c.iv_email like '%@exemplo.invalid';
  assert v_claimed = 2, 'claim: 2 reservados, veio ' || v_claimed;
  select count(*) into n from public.ops_claim_trainer_invites(10, 150) c where c.iv_email like '%@exemplo.invalid';
  assert n = 0, 'claim: nada reservado duas vezes';
  perform public.ops_finish_trainer_invites(
    (select array_agg(id) from public.trainer_invites where trainer_id = uid and status = 'sending'), '{}');
  assert (select count(*) from public.trainer_invites where trainer_id = uid and status = 'sent' and email is null) = 2, 'finish: enviados sem e-mail';

  -- Cancelar e listar
  assert public.trainer_import_cancel((select array_agg(id) from public.trainer_invites where trainer_id = uid and status = 'sent')) = 2, 'cancel';
  assert (select count(*) from public.trainer_import_list()) = 3, 'list';

  -- Acima do arquivo máximo
  begin
    perform public.trainer_import_preview((select jsonb_agg(jsonb_build_object('email', 'x' || g || '@exemplo.invalid')) from generate_series(1, 201) g));
    assert false, 'deveria recusar arquivo grande';
  exception when others then
    assert sqlerrm = 'too_many_rows', 'erro esperado too_many_rows, veio ' || sqlerrm;
  end;
end $$;

rollback;
