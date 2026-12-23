-- Teste da importação de alunos (migrations 20270424030000_trainer_import_invites.sql
-- e 20270424050000_trainer_consent_proof.sql).
-- Rodar DEPOIS das duas migrations aplicadas, no SQL Editor ou psql. Tudo dentro de
-- begin ... rollback: nada fica gravado e nenhum e-mail é enviado (o envio é da Edge
-- Function). Cria personais e alunos fictícios (@exemplo.invalid) só dentro da
-- transação e esvazia a fila de convites dela. Falha = exceção com a causa.
-- Os casos de e-mail e nome espelham supabase/functions/_shared/trainerInviteCases.json
-- (o front testa os mesmos casos: paridade).
begin;

-- Login simulado do personal.
create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p::text, true);
end $$;

create function pg_temp.row_of(p_email text, p_name text default 'Aluno') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('name', p_name, 'email', p_email));
$$;

-- Uma rodada do envio, sem e-mail: reserva e conclui tudo como enviado.
create function pg_temp.run() returns int language plpgsql as $$
declare c record; n int := 0;
begin
  for c in select * from public.ops_claim_trainer_invites(100, 1000) loop
    perform public.ops_finish_trainer_invite(c.iv_id, 'sent');
    n := n + 1;
  end loop;
  return n;
end $$;

-- O que o personal enxerga de um convite, sem o que é diferente por natureza (id, dica).
create function pg_temp.seen(p_trainer uuid, p_email text) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.login(p_trainer);
  select concat_ws('|', l.iv_status, l.iv_name, l.iv_created, l.iv_sent, l.iv_expires) into v
  from public.trainer_import_list() l
  join public.trainer_invites i on i.id = l.iv_id
  where i.email_hash = public.trainer_invite_hash(p_email)
  order by l.iv_created desc limit 1;
  return v;
end $$;

do $$
declare
  a uuid := gen_random_uuid();  -- personal com nome aprovado
  b uuid := gen_random_uuid();  -- personal sem nome aprovado
  c uuid := gen_random_uuid();  -- terceiro personal
  s uuid := gen_random_uuid();  -- aluno de outro personal
  t uuid := gen_random_uuid();  -- aluno que aceita
  r jsonb;
  cl record;
  v_hash text;
  v_id uuid;
  n int;
  f text;
  -- Só as funções desta migration (há outras antigas com "trainer_invite" no nome).
  v_front text[] := array[
    'public.trainer_import_limits()', 'public.trainer_import_preview(jsonb)',
    'public.trainer_import_confirm(jsonb,text,text)', 'public.trainer_import_list(integer)',
    'public.trainer_import_cancel(uuid[])'];
  v_internal text[] := array[
    'public.trainer_invite_clean_email(text)', 'public.trainer_invite_canonical_email(text)',
    'public.trainer_invite_clean_name(text)', 'public.trainer_invite_hash(text)',
    'public.trainer_invite_display_name(uuid)', 'public.trainer_invite_banned(uuid)',
    'public.trainer_invite_blocked(uuid)', 'public.trainer_import_evaluate(uuid,jsonb,integer)',
    'public.trainer_import_guard(boolean)', 'public.trainer_import_remaining(uuid)',
    'public.trainer_invite_mark_accepted()', 'public.ops_claim_trainer_invites(integer,integer)',
    'public.ops_finish_trainer_invite(uuid,text)', 'public.ops_trainer_invite_optout(text,text,uuid)',
    'public.ops_forget_trainer_invites(uuid)', 'public.ops_purge_trainer_invites()',
    'public.trainer_invite_keep_consent_proof()'];
begin
  -- 1. Higiene (paridade com TS e front)
  assert public.trainer_invite_clean_email('  Maria@Exemplo.Invalid ') = 'maria@exemplo.invalid', 'email: minusculas e trim';
  assert public.trainer_invite_clean_email('a@b') is null, 'email: sem dominio completo';
  assert public.trainer_invite_clean_email('a..b@exemplo.invalid') is null, 'email: pontos seguidos';
  assert public.trainer_invite_clean_email('=cmd@exemplo.invalid') is null, 'email: formula';
  assert public.trainer_invite_clean_email('josé@exemplo.invalid') is null, 'email: nao ASCII';
  assert public.trainer_invite_clean_email('a b@exemplo.invalid') is null, 'email: espaco';
  assert public.trainer_invite_clean_email('') is null and public.trainer_invite_clean_email(null) is null, 'email: vazio';

  for cl in
    select * from (values
      ('  Maria   da  Silva ', 'Maria da Silva'),
      ('=HYPERLINK("http://x.com","a")', 'HYPERLINK http x com a'),
      ('-2+3', null),
      ('@joao', 'joao'),
      ('Ana.Silva', 'Ana Silva'),
      (U&'Jose\0301 D\2019A\0301vila', U&'Jos\00E9 D\2019\00C1vila'),
      (U&' -''\2019Ana-Clara\2019- ', 'Ana-Clara'),
      (E'x\ty', 'x y'),
      (U&'Ana\00A0\3000Lima', 'Ana Lima'),
      (U&'Ana\202EavliS', 'Ana avliS'),
      (U&'Ma\200Bria', 'Ma ria'),
      (U&'evil\FF0Ecom\FF0Fx', 'evil com x'),
      ('URGENTE ligue 11 99999-9999', 'URGENTE ligue'),
      ('PIX-pendente-ligue-11999999999', 'PIX-pendente-ligue'),
      (U&'\FF11\FF12 Ana \0663 \2160 \00BD', 'Ana'),
      (U&'Ana \+01F4AA Souza', 'Ana Souza'),
      ('Maria Fernanda Albuquerque de Vasconcelos Cavalcanti', 'Maria Fernanda Albuquerque de Vasconcelo'),
      ('Ana Beatriz Carvalho Figueiredo Santos - Junior', 'Ana Beatriz Carvalho Figueiredo Santos'),
      (U&'\+010400\+010400', U&'\+010400\+010400'),
      (repeat('a', 100), repeat('a', 40)),
      ('   ', null),
      (null, null)
    ) as v(i, o)
  loop
    assert public.trainer_invite_clean_name(cl.i) is not distinct from cl.o,
      format('nome %L: esperado %L, veio %L', cl.i, cl.o, public.trainer_invite_clean_name(cl.i));
  end loop;

  assert public.trainer_invite_hash('jo.ao+x@gmail.com') = public.trainer_invite_hash('joao@googlemail.com'), 'hash: canonico gmail';
  assert public.trainer_invite_hash('ana+1@exemplo.invalid') = public.trainer_invite_hash('ana@exemplo.invalid'), 'hash: sem +tag';
  assert public.trainer_invite_hash('a.na@exemplo.invalid') <> public.trainer_invite_hash('ana@exemplo.invalid'), 'hash: ponto vale fora do gmail';
  assert public.trainer_invite_hash('ana@exemplo.invalid') <> encode(sha256(convert_to('ana@exemplo.invalid', 'utf8')), 'hex'), 'hash: precisa de chave';

  -- 2. RLS ligado, sem policies, e permissões
  for f in select unnest(array['trainer_invites', 'trainer_invite_batches', 'trainer_invite_sends',
                               'trainer_invite_optouts', 'trainer_invite_reports']) loop
    assert (select relrowsecurity from pg_class where oid = ('public.' || f)::regclass), 'rls desligado: ' || f;
    assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = f), 'policy inesperada: ' || f;
    assert not has_table_privilege('authenticated', 'public.' || f, 'select,insert,update,delete'), 'acesso direto: ' || f;
    assert not has_table_privilege('anon', 'public.' || f, 'select,insert,update,delete'), 'acesso direto anon: ' || f;
  end loop;
  foreach f in array v_front || v_internal loop
    assert not has_function_privilege('anon', f, 'execute'), 'anon executa ' || f;
    assert has_function_privilege('authenticated', f, 'execute') = (f = any(v_front)),
      'permissao de authenticated errada em ' || f;
    assert (select p.proconfig::text like '%search_path%' from pg_proc p where p.oid = f::regprocedure),
      'funcao sem search_path fixo: ' || f;
  end loop;

  -- 3. Cenário (tudo some no rollback)
  delete from public.trainer_invite_sends;
  delete from public.trainer_invites;
  insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
  select v.id, v.email, now(), '{"nome":"URGENTE ligue 11 99999-9999"}'::jsonb
  from (values (a, 'personal.a@exemplo.invalid'), (b, 'personal.b@exemplo.invalid'), (c, 'personal.c@exemplo.invalid'),
               (s, 'outro.aluno@exemplo.invalid'), (t, 'aceita@exemplo.invalid')) as v(id, email);
  insert into public.trainers (user_id, code) values (a, 'ZTSTA'), (b, 'ZTSTB'), (c, 'ZTSTC');
  insert into public.trainer_requests (user_id, full_name, cref, status, decided_at)
  values (a, 'Carlos Lima', '000001-G/SP', 'aprovado', now());
  insert into public.trainer_clients (trainer_id, client_id) values (c, s);

  assert public.trainer_invite_display_name(a) = 'Carlos Lima', 'nome do personal: pedido aprovado';
  assert public.trainer_invite_display_name(b) is null, 'nome do personal: nunca o user_metadata';

  -- 4. Preview e confirmação
  perform pg_temp.login(a);
  r := public.trainer_import_preview(jsonb_build_array(
    jsonb_build_object('line', 2, 'name', 'Ana', 'email', 'ana@gmail.com'),
    jsonb_build_object('line', 3, 'name', '=1+1', 'email', 'bia@exemplo.invalid'),
    jsonb_build_object('line', 4, 'name', 'Dup', 'email', 'A.NA+2@gmail.com'),
    jsonb_build_object('line', 5, 'name', 'Ruim', 'email', 'nao-e-email'),
    jsonb_build_object('line', 6, 'name', 'Eu', 'email', 'personal.a+eu@exemplo.invalid')
  ));
  assert (r->'summary'->>'ok')::int = 2, 'preview: 2 ok';
  assert (r->'summary'->>'duplicate_in_file')::int = 1, 'preview: 1 duplicada (canonica)';
  assert (r->'summary'->>'invalid_email')::int = 2, 'preview: invalida e a do proprio personal';
  assert r->'rows'->1->'name' = 'null'::jsonb, 'preview: nome so com digitos vira vazio';
  assert (r->'limits'->>'daily')::int = 20 and r->'limits'->>'consent_version' = 'v2', 'limites';
  assert (select count(*) from public.trainer_invites) = 0, 'preview nao grava';

  begin
    perform public.trainer_import_confirm(pg_temp.row_of('x@exemplo.invalid'), 'v1', 'pt');
    assert false, 'confirm com aceite antigo deveria falhar';
  exception when others then
    assert sqlerrm = 'consent_required', 'esperado consent_required, veio ' || sqlerrm;
  end;
  begin
    perform public.trainer_import_confirm(
      (select jsonb_agg(jsonb_build_object('email', 'x' || g || '@exemplo.invalid')) from generate_series(1, 21) g), 'v2', 'pt');
    assert false, 'acima do limite diario deveria falhar';
  exception when others then
    assert sqlerrm = 'rate_limited', 'esperado rate_limited, veio ' || sqlerrm;
  end;
  begin
    perform public.trainer_import_preview((select jsonb_agg(jsonb_build_object('email', 'x' || g || '@exemplo.invalid')) from generate_series(1, 201) g));
    assert false, 'deveria recusar arquivo grande';
  exception when others then
    assert sqlerrm = 'too_many_rows', 'erro esperado too_many_rows, veio ' || sqlerrm;
  end;

  -- 5. M1: descadastrado e aluno de outro personal são indistinguíveis
  perform public.ops_trainer_invite_optout(public.trainer_invite_hash('opt@exemplo.invalid'), 'optout');
  r := public.trainer_import_preview(pg_temp.row_of('opt@exemplo.invalid'));
  assert (r->'summary'->>'ok')::int = 1, 'preview nao revela descadastro';
  r := public.trainer_import_confirm(jsonb_build_array(
    jsonb_build_object('name', 'Igual', 'email', 'normal@exemplo.invalid'),
    jsonb_build_object('name', 'Igual', 'email', 'opt@exemplo.invalid'),
    jsonb_build_object('name', 'Igual', 'email', 'outro.aluno@exemplo.invalid')
  ), 'v2', 'pt');
  assert (r->>'queued')::int = 3 and not r ? 'not_sent'
     and (select array_agg(k order by k) from jsonb_object_keys(r) k) = array['batch_id', 'queued', 'skipped'], 'confirm: resposta';
  assert pg_temp.seen(a, 'opt@exemplo.invalid') = pg_temp.seen(a, 'normal@exemplo.invalid'), 'M1: na fila';
  assert (select email from public.trainer_invites where email_hash = public.trainer_invite_hash('opt@exemplo.invalid')) is null,
    'descadastrado: e-mail nem e guardado';

  n := 0;
  for cl in select * from public.ops_claim_trainer_invites(10, 50) loop
    n := n + 1;
    assert cl.iv_suppressed = (cl.iv_email is null), 'claim: suprimido nao leva e-mail';
    assert cl.iv_suppressed = (cl.iv_hash <> public.trainer_invite_hash('normal@exemplo.invalid')), 'claim: quem e suprimido';
    assert cl.iv_trainer = a and cl.iv_trainer_name = 'Carlos Lima' and cl.iv_code = 'ZTSTA', 'claim: personal';
  end loop;
  assert n = 3, 'claim: 3 reservados, veio ' || n;
  assert (select count(*) from public.ops_claim_trainer_invites(10, 50)) = 0, 'claim: nada duas vezes';
  assert pg_temp.seen(a, 'opt@exemplo.invalid') = pg_temp.seen(a, 'normal@exemplo.invalid'), 'M1: enviando';
  for cl in select id from public.trainer_invites where status = 'sending' loop
    perform public.ops_finish_trainer_invite(cl.id, 'sent');
  end loop;
  assert pg_temp.seen(a, 'opt@exemplo.invalid') = pg_temp.seen(a, 'normal@exemplo.invalid'), 'M1: enviado';
  assert pg_temp.seen(a, 'outro.aluno@exemplo.invalid') = pg_temp.seen(a, 'normal@exemplo.invalid'), 'M1: outro personal';
  assert pg_temp.seen(a, 'normal@exemplo.invalid') like 'sent|Igual|%', 'enviado com nome';
  assert (select count(*) from public.trainer_invites where email is not null) = 0, 'enviados sem e-mail';

  -- Descadastro depois do envio não muda nada para o personal
  f := pg_temp.seen(a, 'normal@exemplo.invalid');
  perform public.ops_trainer_invite_optout(public.trainer_invite_hash('normal@exemplo.invalid'), 'optout');
  assert pg_temp.seen(a, 'normal@exemplo.invalid') = f, 'optout nao aparece na lista';
  delete from public.trainer_invite_optouts where email_hash = public.trainer_invite_hash('normal@exemplo.invalid');

  -- 6. A1: cancelar não libera reenvio, para normal e suprimido do mesmo jeito
  r := public.trainer_import_preview(pg_temp.row_of('normal@exemplo.invalid'));
  assert (r->'summary'->>'already_invited')::int = 1, 'repetir: ja convidado';
  assert public.trainer_import_cancel((select array_agg(id) from public.trainer_invites where trainer_id = a)) = 3, 'cancel';
  assert not exists (select 1 from public.trainer_invites where name is not null or email is not null), 'cancelado sem nome e e-mail';
  r := public.trainer_import_preview(jsonb_build_array(
    jsonb_build_object('email', 'normal+1@exemplo.invalid'), jsonb_build_object('email', 'opt@exemplo.invalid')));
  assert (r->'summary'->>'already_invited')::int = 2, 'A1: carencia apos cancelar, com +tag';

  -- Teto por destinatário (2 em 30 dias), silencioso
  foreach v_id in array array[b, c] loop
    perform pg_temp.login(v_id);
    r := public.trainer_import_confirm(pg_temp.row_of('normal@exemplo.invalid'), 'v2', 'pt');
    assert (r->>'queued')::int = 1, 'teto por destinatario nao aparece no confirm';
    select count(*) filter (where not x.iv_suppressed) into n from public.ops_claim_trainer_invites(10, 50) x;
    assert n = case when v_id = b then 1 else 0 end, 'A1: teto por destinatario';
    for cl in select id from public.trainer_invites where status = 'sending' loop
      perform public.ops_finish_trainer_invite(cl.id, 'sent');
    end loop;
  end loop;

  -- 7. A2: no máximo um envio quando o resultado se perde
  perform pg_temp.login(b);
  perform public.trainer_import_confirm(pg_temp.row_of('trava@exemplo.invalid'), 'v2', 'pt');
  select x.iv_id into v_id from public.ops_claim_trainer_invites(10, 50) x;
  update public.trainer_invites set claimed_at = now() - interval '20 minutes' where id = v_id;
  assert (select count(*) from public.ops_claim_trainer_invites(10, 50)) = 0, 'A2: sending vencido nao volta';
  assert (select status = 'failed' and email is null and name is null from public.trainer_invites where id = v_id), 'A2: vira falha';

  -- retry conta tentativas; release não conta
  perform public.trainer_import_confirm(pg_temp.row_of('retry@exemplo.invalid'), 'v2', 'pt');
  select x.iv_id into v_id from public.ops_claim_trainer_invites(10, 50) x;
  perform public.ops_finish_trainer_invite(v_id, 'release');
  assert (select status = 'queued' and attempts = 0 from public.trainer_invites where id = v_id), 'release';
  for i in 1..3 loop
    assert (select x.iv_id from public.ops_claim_trainer_invites(10, 50) x) = v_id, 'retry: volta a fila';
    perform public.ops_finish_trainer_invite(v_id, 'retry');
  end loop;
  assert (select status = 'failed' and email is null and name is null from public.trainer_invites where id = v_id), 'retry: 3 e desiste';

  -- Teto diário conta por tentativa
  perform public.trainer_import_confirm(pg_temp.row_of('teto@exemplo.invalid'), 'v2', 'pt');
  select count(*) into n from public.trainer_invite_sends;
  assert (select count(*) from public.ops_claim_trainer_invites(10, n)) = 0, 'teto diario';
  assert pg_temp.run() = 1, 'com folga, sai';

  -- 8. Aceite do vínculo
  perform pg_temp.login(b);
  perform public.trainer_import_confirm(pg_temp.row_of('aceita@exemplo.invalid'), 'v2', 'pt');
  perform pg_temp.run();
  insert into public.trainer_clients (trainer_id, client_id) values (b, t);
  assert pg_temp.seen(b, 'aceita@exemplo.invalid') like 'accepted|%', 'aceite';

  -- 9. M4: a denúncia vai para quem assinou o link e não é sobrescrita
  v_hash := public.trainer_invite_hash('d1@exemplo.invalid');
  assert public.ops_trainer_invite_optout(v_hash, 'unknown', a), 'denuncia registrada';
  assert not public.ops_trainer_invite_optout(v_hash, 'unknown', a), 'repetir nao registra';
  assert not public.ops_trainer_invite_optout(v_hash, 'optout', a), 'optout nao rebaixa';
  assert (select count(*) from public.trainer_invite_reports where trainer_id = a) = 1, 'uma denuncia';

  -- 10. M3: bloqueado não importa, a fila é cancelada, mas lista e cancela
  perform pg_temp.login(a);
  delete from public.trainer_invite_sends;
  perform public.trainer_import_confirm(pg_temp.row_of('fila@exemplo.invalid'), 'v2', 'pt');
  perform public.ops_trainer_invite_optout(public.trainer_invite_hash('d2@exemplo.invalid'), 'unknown', a);
  perform public.ops_trainer_invite_optout(public.trainer_invite_hash('d3@exemplo.invalid'), 'unknown', a);
  begin
    perform public.trainer_import_preview(pg_temp.row_of('x@exemplo.invalid'));
    assert false, 'bloqueado nao importa';
  exception when others then
    assert sqlerrm = 'import_blocked', 'esperado import_blocked, veio ' || sqlerrm;
  end;
  assert pg_temp.run() = 0, 'bloqueado: fila nao sai';
  assert pg_temp.seen(a, 'fila@exemplo.invalid') like 'cancelled|%', 'bloqueado: fila cancelada';
  perform public.trainer_import_cancel('{}');

  -- Banido: não entra e a fila cai
  perform pg_temp.login(b);
  perform public.trainer_import_confirm(pg_temp.row_of('ban@exemplo.invalid'), 'v2', 'pt');
  update auth.users set banned_until = now() + interval '1 day' where id = b;
  assert pg_temp.run() = 0, 'banido: fila nao sai';
  begin
    perform public.trainer_import_list();
    assert false, 'banido nao acessa';
  exception when others then
    assert sqlerrm = 'not_authorized', 'esperado not_authorized, veio ' || sqlerrm;
  end;

  -- 11. M6: retenção e exclusão da conta do aluno
  assert public.ops_forget_trainer_invites(t) = 1, 'exclusao: convites do aluno';
  -- Aceito sai no vencimento do convite, mesmo recém-atualizado
  insert into public.trainer_invites (trainer_id, email_hint, email_hash, name, status, expires_at)
  values (c, 'v***@exemplo.invalid', public.trainer_invite_hash('velho@exemplo.invalid'), 'Velho', 'accepted', now() - interval '1 minute'),
         (c, 'n***@exemplo.invalid', public.trainer_invite_hash('novo@exemplo.invalid'), 'Novo', 'accepted', now() + interval '1 day');
  -- Denúncias: três recentes bloqueiam; passados 30 dias são apagadas e liberam
  assert public.trainer_invite_blocked(a), 'bloqueado antes do purge';
  update public.trainer_invite_reports set reported_at = now() - interval '29 days';
  perform public.ops_purge_trainer_invites();
  assert public.trainer_invite_blocked(a), 'com 29 dias segue bloqueado';
  assert (select array_agg(name) from public.trainer_invites where trainer_id = c and status = 'accepted') = array['Novo'],
    'purge: aceito vencido';
  update public.trainer_invite_reports set reported_at = now() - interval '31 days';
  assert not public.trainer_invite_blocked(a), 'com 31 dias libera';
  perform public.ops_purge_trainer_invites();
  assert not exists (select 1 from public.trainer_invite_reports), 'denuncias antigas apagadas';
  assert exists (select 1 from public.trainer_invite_optouts
                 where email_hash = public.trainer_invite_hash('d1@exemplo.invalid')), 'descadastro permanece';

  -- 12. Prova do aceite: sobrevive à exclusão da conta do personal por 12 meses
  select count(*) into n from public.trainer_invite_batches where trainer_id = a;
  assert n > 0, 'ha lotes do personal';
  assert not exists (select 1 from public.trainer_invite_batches where trainer_email is not null), 'e-mail so na exclusao';
  delete from auth.users where id = a;
  assert not exists (select 1 from auth.users where id = a), 'a exclusao nao e impedida';
  assert not exists (select 1 from public.trainer_invites where trainer_id = a), 'convites saem com a conta';
  assert (select count(*) from public.trainer_invite_batches
          where trainer_id = a and trainer_email = 'personal.a@exemplo.invalid'
            and consent_version = 'v2' and consent_at is not null) = n, 'prova do aceite preservada com o e-mail';
  assert not exists (select 1 from public.trainer_invite_batches where trainer_id <> a and trainer_email is not null),
    'so os lotes da conta excluida';

  -- Passados 12 meses a limpeza apaga o lote, sem travar em convite que aponte para ele
  select id into v_id from public.trainer_invite_batches where trainer_id = b limit 1;
  insert into public.trainer_invites (trainer_id, batch_id, email_hint, email_hash)
  values (b, v_id, 'l***@exemplo.invalid', public.trainer_invite_hash('lote@exemplo.invalid'));
  update public.trainer_invite_batches set created_at = now() - interval '13 months' where trainer_id = a or id = v_id;
  perform public.ops_purge_trainer_invites();
  assert not exists (select 1 from public.trainer_invite_batches where trainer_id = a or id = v_id), 'lote vencido apagado';
  assert exists (select 1 from public.trainer_invites where batch_id is null
                 and email_hash = public.trainer_invite_hash('lote@exemplo.invalid')), 'convite fica, sem o lote';
end $$;

rollback;
