-- Teste das migrations 202705200*. Rodar DEPOIS delas aplicadas, no SQL Editor ou
-- psql. Tudo dentro de begin ... rollback: nada fica gravado. Falha = exceção.
begin;

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
end $$;

-- true se o comando falhar com a mensagem esperada
create function pg_temp.fails(p_sql text, p_msg text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlerrm like '%' || p_msg || '%';
end $$;

do $$
declare
  tr uuid := gen_random_uuid();  -- personal
  al uuid := gen_random_uuid();  -- aluno adulto
  me uuid := gen_random_uuid();  -- aluno menor
  d jsonb;
  r jsonb;
  i integer;
begin
  insert into auth.users (id, email, raw_user_meta_data) values
    (tr, tr || '@exemplo.invalid', '{"nome":"Personal"}'),
    (al, al || '@exemplo.invalid', '{"nome":"Adulto","idade":"30","peso":"80","altura":"180"}'),
    (me, me || '@exemplo.invalid', '{"nome":"Menor","idade":"15"}');
  insert into public.trainers (user_id, code) values (tr, 'PTESTE2345');

  -- push: só serviços conhecidos, no máximo 10
  perform pg_temp.login(al);
  assert pg_temp.fails(format($q$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (%L,'https://evil.example/x','a','b')$q$, al), 'push_endpoint_not_allowed'), 'push: host estranho';
  assert pg_temp.fails(format($q$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (%L,'https://fcm.googleapis.com.evil.example/x','a','b')$q$, al), 'push_endpoint_not_allowed'), 'push: sufixo';
  assert pg_temp.fails(format($q$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (%L,'https://web.push.apple.com:8443/x','a','b')$q$, al), 'push_endpoint_not_allowed'), 'push: porta';
  for i in 1..12 loop
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (al, 'https://web.push.apple.com/teste-' || al || '-' || i, 'a', 'b');
  end loop;
  assert (select count(*) from public.push_subscriptions where user_id = al) = 10, 'push: limite de 10';

  -- código errado: responde o erro e conta a tentativa
  r := public.link_trainer('NAOEXISTE');
  assert r->>'message' = 'invalid_code', 'codigo: erro';
  for i in 1..9 loop perform public.link_trainer('NAOEXISTE'); end loop;
  assert pg_temp.fails($q$select public.link_trainer('NAOEXISTE')$q$, 'too_many_attempts'), 'codigo: limite';
  delete from public.code_attempts where who = al::text;
  assert public.link_trainer('pteste2345') = to_jsonb('Personal'::text), 'codigo: vinculo';

  -- sem share_health o personal não recebe saúde, peso nem medidas
  insert into public.weight_logs (user_id, log_date, weight) values (al, current_date, 80);
  insert into public.daily_checkins (user_id, checkin_date, energy, sleep, mood) values (al, current_date, 1, 1, 1);
  insert into public.exercise_discomfort (user_id, exercise_name, log_date, severity) values (al, 'Agachamento', current_date, 'forte');
  perform pg_temp.login(tr);
  d := public.trainer_client_detail(al);
  assert d->'profile'->>'peso' is null and d->'profile'->>'altura' is null, 'saude: perfil';
  assert d->'weights' = '[]' and d->'checkins' = '[]' and d->'discomfort' = '[]', 'saude: listas';
  assert (select rs_pain_7 = 0 and rs_chk_n = 0 from public.trainer_roster() where rs_id = al), 'saude: carteira';
  assert not exists (select 1 from public.trainer_alert_candidates() where al_client = al and al_kind = 'pain'), 'saude: alerta';
  perform public.trainer_update_client(al, '{"idade":"15","peso":""}');
  assert (select raw_user_meta_data->>'idade' = '30' and raw_user_meta_data->>'peso' = '80' from auth.users where id = al), 'personal nao muda idade nem apaga peso';

  perform pg_temp.login(al);
  perform public.set_share_health(true);
  perform pg_temp.login(tr);
  d := public.trainer_client_detail(al);
  assert d->'profile'->>'peso' = '80' and jsonb_array_length(d->'discomfort') = 1, 'saude: autorizado';
  assert (select rs_pain_7 = 1 from public.trainer_roster() where rs_id = al), 'saude: dor autorizada';

  -- menor não compartilha fotos
  perform pg_temp.login(me);
  perform public.link_trainer('PTESTE2345');
  assert pg_temp.fails('select public.set_share_photos(true)', 'minor_not_allowed'), 'menor: fotos';
  perform public.set_share_photos(false);

  -- códigos novos
  assert length(public.new_invite_code(10)) = 10, 'codigo: tamanho';

  -- anon só lê as chaves públicas
  insert into public.app_settings (key, value) values ('cost_plan', '{}'), ('flags', '{}'), ('min_version', '{}') on conflict (key) do nothing;
  perform pg_temp.login(null);
  set local role anon;
  assert exists (select 1 from public.app_settings where key = 'flags'), 'settings: publica';
  assert exists (select 1 from public.app_settings where key = 'min_version'), 'settings: versao minima';
  assert not exists (select 1 from public.app_settings where key = 'cost_plan'), 'settings: privada';
  reset role;

  -- objeto novo nasce fechado
  create table public.zz_teste_privilegio (id int);
  create function public.zz_teste_privilegio_fn() returns int language sql set search_path = public as 'select 1';
  assert not has_table_privilege('anon', 'public.zz_teste_privilegio', 'select')
     and not has_table_privilege('authenticated', 'public.zz_teste_privilegio', 'select'), 'privilegio: tabela';
  assert not has_function_privilege('anon', 'public.zz_teste_privilegio_fn()', 'execute'), 'privilegio: funcao';
end $$;

rollback;
