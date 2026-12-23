-- Auditoria do painel só por RPC: o navegador deixa de inserir em admin_audit_log.
-- ESTA migration só CRIA as funções (compatível com o painel antigo e o novo). Os
-- drops de policy e revokes ficam em supabase/pending/admin_direct_writes_lockdown.sql,
-- que só vai depois que o painel novo estiver publicado.
--
-- Até aqui nove pontos do painel (configurações, mídia de exercícios, promover/
-- remover admin, campanhas, materiais, correção de treino, exportações e
-- importação de plano) gravavam o dado e depois o log num segundo insert, pela
-- policy "admin writes own audit entries". Falha no segundo passo virava só um
-- console.error e a ação ficava sem registro. Agora cada função muda e audita na
-- MESMA transação, com a área que a policy da tabela já exigia, e a policy cai.
-- Eventos só de leitura/exportação passam por admin_log_event (lista fechada).
--
-- Dentro de função security definer as triggers que olham current_user não agem,
-- então as exigências delas (código do autenticador, último superadmin) são
-- repetidas aqui.

-- ---------------------------------------------------------------------------
-- Eventos de leitura/exportação
-- ---------------------------------------------------------------------------
create or replace function public.admin_log_event(p_action text, p_target uuid, p_details jsonb default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('exportUserData', 'exportWorkoutPlan') then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if p_details is not null and (jsonb_typeof(p_details) <> 'object' or length(p_details::text) > 2000) then
    raise exception 'invalid_details' using errcode = '22023';
  end if;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_target, p_action, p_details);
end;
$$;

revoke execute on function public.admin_log_event(text, uuid, jsonb) from public, anon;
grant execute on function public.admin_log_event(text, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Configurações do app (área settings)
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before jsonb;
begin
  if not public.admin_can('settings') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_key is null or p_key !~ '^[a-z0-9_]{1,60}$' then raise exception 'invalid_key' using errcode = '22023'; end if;
  if p_value is null or length(p_value::text) > 100000 then raise exception 'invalid_value' using errcode = '22023'; end if;

  select s.value into v_before from public.app_settings s where s.key = p_key;

  -- Ligar manutenção ou novo endereço bloqueia todo mundo: pede o código recente
  -- (mesma regra da trigger guard_app_settings_sensitive).
  if p_key in ('maintenance', 'moved')
     and coalesce(p_value ->> 'enabled', 'false') = 'true'
     and coalesce(v_before ->> 'enabled', 'false') <> 'true' then
    perform public.require_recent_mfa();
  end if;

  insert into public.app_settings (key, value, updated_at, updated_by)
  values (p_key, p_value, now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'updateAppSettings',
          jsonb_build_object('key', p_key, 'value', p_value, 'before', v_before));
end;
$$;

revoke execute on function public.admin_save_setting(text, jsonb) from public, anon;
grant execute on function public.admin_save_setting(text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Mídia de exercícios (área content)
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_exercise_media(p_nome text, p_storage_path text, p_media_type text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev text;
begin
  if not public.admin_can('content') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if btrim(coalesce(p_nome, '')) = '' or btrim(coalesce(p_storage_path, '')) = '' then
    raise exception 'invalid_media' using errcode = '22023';
  end if;

  select m.storage_path into v_prev from public.exercise_media m where m.nome = p_nome;

  insert into public.exercise_media (nome, storage_path, media_type, updated_at, updated_by)
  values (p_nome, p_storage_path, p_media_type, now(), auth.uid())
  on conflict (nome) do update
    set storage_path = excluded.storage_path, media_type = excluded.media_type,
        updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null,
          case when v_prev is null then 'exerciseMediaUpload' else 'exerciseMediaReplace' end,
          jsonb_build_object('nome', p_nome, 'path', p_storage_path, 'before', v_prev));
end;
$$;

revoke execute on function public.admin_save_exercise_media(text, text, text) from public, anon;
grant execute on function public.admin_save_exercise_media(text, text, text) to authenticated;

create or replace function public.admin_remove_exercise_media(p_nome text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
begin
  if not public.admin_can('content') then raise exception 'not_authorized' using errcode = '42501'; end if;
  delete from public.exercise_media m where m.nome = p_nome returning m.storage_path into v_path;
  if not found then raise exception 'media_not_found' using errcode = 'P0002'; end if;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'exerciseMediaRemove', jsonb_build_object('nome', p_nome, 'path', v_path));
  return v_path;
end;
$$;

revoke execute on function public.admin_remove_exercise_media(text) from public, anon;
grant execute on function public.admin_remove_exercise_media(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Material de divulgação (área content)
-- ---------------------------------------------------------------------------
create or replace function public.admin_add_promo_material(
  p_title text, p_description text, p_storage_path text, p_file_name text, p_mime_type text,
  p_size_bytes bigint, p_audience text, p_caption text, p_campaign_id uuid, p_source_media_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not (public.admin_can('content') or public.admin_can('marketing')) then raise exception 'not_authorized' using errcode = '42501'; end if;

  insert into public.promo_materials
    (title, description, storage_path, file_name, mime_type, size_bytes, created_by, audience, caption, campaign_id, source_media_id)
  values
    (btrim(p_title), coalesce(p_description, ''), p_storage_path, left(p_file_name, 120), p_mime_type, p_size_bytes,
     auth.uid(), coalesce(p_audience, 'todos'), left(coalesce(p_caption, ''), 1000), p_campaign_id, p_source_media_id)
  returning id into v_id;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'promoMaterialUpload',
          jsonb_strip_nulls(jsonb_build_object(
            'title', btrim(p_title), 'path', p_storage_path, 'audience', coalesce(p_audience, 'todos'),
            'campaignId', p_campaign_id)));
  return v_id;
end;
$$;

revoke execute on function public.admin_add_promo_material(text, text, text, text, text, bigint, text, text, uuid, uuid) from public, anon;
grant execute on function public.admin_add_promo_material(text, text, text, text, text, bigint, text, text, uuid, uuid) to authenticated;

create or replace function public.admin_remove_promo_material(p_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_path text;
begin
  if not (public.admin_can('content') or public.admin_can('marketing')) then raise exception 'not_authorized' using errcode = '42501'; end if;
  delete from public.promo_materials m where m.id = p_id returning m.title, m.storage_path into v_title, v_path;
  if not found then raise exception 'material_not_found' using errcode = 'P0002'; end if;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'promoMaterialRemove', jsonb_build_object('title', v_title, 'path', v_path));
  return v_path;
end;
$$;

revoke execute on function public.admin_remove_promo_material(uuid) from public, anon;
grant execute on function public.admin_remove_promo_material(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Campanhas de parceiros (área content)
-- p_fields: title, slug, description, caption, goal, audiences[], starts_on, ends_on.
-- p_publish: true publica, false volta a rascunho, null mantém.
-- ---------------------------------------------------------------------------
create or replace function public.admin_save_partner_campaign(p_id uuid, p_fields jsonb, p_publish boolean default null)
returns public.partner_campaigns
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.partner_campaigns;
  v_aud text[];
begin
  if not public.admin_can('content') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then raise exception 'invalid_fields' using errcode = '22023'; end if;

  select coalesce(array_agg(a), '{}') into v_aud from jsonb_array_elements_text(coalesce(p_fields -> 'audiences', '[]'::jsonb)) a;

  if p_id is null then
    insert into public.partner_campaigns
      (title, slug, description, caption, goal, audiences, starts_on, ends_on, published_at, created_by)
    values
      (p_fields ->> 'title', p_fields ->> 'slug', coalesce(p_fields ->> 'description', ''),
       coalesce(p_fields ->> 'caption', ''), coalesce(p_fields ->> 'goal', ''), v_aud,
       (p_fields ->> 'starts_on')::date, nullif(p_fields ->> 'ends_on', '')::date,
       case when p_publish is true then now() else null end, auth.uid())
    returning * into v_row;
  else
    update public.partner_campaigns c set
      title = p_fields ->> 'title', slug = p_fields ->> 'slug',
      description = coalesce(p_fields ->> 'description', ''), caption = coalesce(p_fields ->> 'caption', ''),
      goal = coalesce(p_fields ->> 'goal', ''), audiences = v_aud,
      starts_on = (p_fields ->> 'starts_on')::date, ends_on = nullif(p_fields ->> 'ends_on', '')::date,
      published_at = case when p_publish is true then now() when p_publish is false then null else c.published_at end
    where c.id = p_id
    returning * into v_row;
    if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
  end if;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null,
          case when p_id is null then 'partnerCampaignCreate' else 'partnerCampaignUpdate' end,
          jsonb_build_object('slug', v_row.slug, 'title', v_row.title, 'published', v_row.published_at is not null));
  return v_row;
end;
$$;

revoke execute on function public.admin_save_partner_campaign(uuid, jsonb, boolean) from public, anon;
grant execute on function public.admin_save_partner_campaign(uuid, jsonb, boolean) to authenticated;

-- Apaga a campanha (os materiais saem em cascata) e devolve os arquivos para o
-- navegador remover do storage.
create or replace function public.admin_delete_partner_campaign(p_id uuid)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slug text;
  v_title text;
  v_paths text[];
begin
  if not public.admin_can('content') then raise exception 'not_authorized' using errcode = '42501'; end if;
  select coalesce(array_agg(m.storage_path), '{}') into v_paths from public.promo_materials m where m.campaign_id = p_id;
  delete from public.partner_campaigns c where c.id = p_id returning c.slug, c.title into v_slug, v_title;
  if not found then raise exception 'campaign_not_found' using errcode = 'P0002'; end if;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'partnerCampaignDelete', jsonb_build_object('slug', v_slug, 'title', v_title));
  return v_paths;
end;
$$;

revoke execute on function public.admin_delete_partner_campaign(uuid) from public, anon;
grant execute on function public.admin_delete_partner_campaign(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Promover/remover admin (área admins, código recente, trava do último superadmin)
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_is_admin(p_target uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_was boolean;
  v_role text;
begin
  if not public.admin_can('admins') then raise exception 'not_authorized' using errcode = '42501'; end if;
  perform public.require_recent_mfa();
  if p_on is null then raise exception 'invalid_value' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtext('eafit_superadmins'));

  select coalesce(p.is_admin, false), p.admin_role into v_was, v_role
  from public.profiles p where p.id = p_target for update;
  if not found then raise exception 'user_not_found' using errcode = 'P0002'; end if;

  if v_was = p_on then return; end if;

  if not p_on and v_role = 'superadmin'
     and not exists (
       select 1 from public.profiles p
       where p.id <> p_target and p.is_admin and p.admin_role = 'superadmin'
     ) then
    raise exception 'last_superadmin: precisa existir ao menos um superadmin' using errcode = '42501';
  end if;

  update public.profiles set is_admin = p_on where id = p_target;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_target, case when p_on then 'promoteAdmin' else 'demoteAdmin' end,
          jsonb_build_object('role', v_role));
end;
$$;

revoke execute on function public.admin_set_is_admin(uuid, boolean) from public, anon;
grant execute on function public.admin_set_is_admin(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Personal trainer: a função admin_set_trainer já confere área e código; esta
-- só junta a auditoria na mesma transação.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_trainer_audited(p_user uuid, p_on boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if not public.admin_can('users') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_on is null then raise exception 'invalid_value' using errcode = '22023'; end if;
  v_code := public.admin_set_trainer(p_user, p_on);
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_user, case when p_on then 'promoteTrainer' else 'demoteTrainer' end, null);
  return v_code;
end;
$$;

revoke execute on function public.admin_set_trainer_audited(uuid, boolean) from public, anon;
grant execute on function public.admin_set_trainer_audited(uuid, boolean) to authenticated;

-- admin_set_trainer: p_on nulo cairia no ramo "remover" sem pedir o código recente.
do $$
declare
  v_def text := pg_get_functiondef('public.admin_set_trainer(uuid,boolean)'::regprocedure);
  v_new text;
begin
  if position('invalid_value' in v_def) > 0 then
    return; -- rodada repetida
  end if;
  v_new := replace(
    v_def,
    'if not public.admin_can(''users'') then raise exception ''not_authorized''; end if;',
    'if not public.admin_can(''users'') then raise exception ''not_authorized''; end if;'
      || E'\n  if p_on is null then raise exception ''invalid_value'' using errcode = ''22023''; end if;'
  );
  if v_new = v_def then
    raise exception 'não achei a checagem de área em admin_set_trainer';
  end if;
  execute v_new;
end $$;

-- ---------------------------------------------------------------------------
-- Suporte no histórico de treino (área users)
-- ---------------------------------------------------------------------------
create or replace function public.admin_fix_workout_set(p_set uuid, p_fields jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_set public.exercise_sets;
  v_user uuid;
  v_carga numeric;
  v_reps numeric;
begin
  if not public.admin_can('users') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object' or not (p_fields ? 'carga' or p_fields ? 'reps') then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('carga', 'reps')) then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  v_carga := nullif(p_fields ->> 'carga', '')::numeric;
  v_reps := nullif(p_fields ->> 'reps', '')::numeric;
  if coalesce(v_carga, 0) < 0 or coalesce(v_carga, 0) > 2000 or coalesce(v_reps, 0) < 0 or coalesce(v_reps, 0) > 2000 then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  select s.* into v_set from public.exercise_sets s where s.id = p_set for update;
  if not found then raise exception 'set_not_found' using errcode = 'P0002'; end if;
  select w.user_id into v_user from public.workouts w where w.id = v_set.workout_id;

  update public.exercise_sets s set
    carga = case when p_fields ? 'carga' then v_carga else s.carga end,
    reps = case when p_fields ? 'reps' then v_reps else s.reps end,
    updated_at = now()
  where s.id = p_set;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), v_user, 'fixWorkoutSet',
          jsonb_build_object('exercise', v_set.exercise_name, 'set', v_set.set_number,
                             'from', jsonb_build_object('carga', v_set.carga, 'reps', v_set.reps),
                             'to', coalesce(case when p_fields ? 'carga' then jsonb_build_object('carga', v_carga) end, '{}'::jsonb)
                                   || coalesce(case when p_fields ? 'reps' then jsonb_build_object('reps', v_reps) end, '{}'::jsonb)));
end;
$$;

revoke execute on function public.admin_fix_workout_set(uuid, jsonb) from public, anon;
grant execute on function public.admin_fix_workout_set(uuid, jsonb) to authenticated;

create or replace function public.admin_delete_workout(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w public.workouts;
begin
  if not public.admin_can('users') then raise exception 'not_authorized' using errcode = '42501'; end if;
  delete from public.workouts w where w.id = p_id returning w.* into v_w;
  if not found then raise exception 'workout_not_found' using errcode = 'P0002'; end if;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), v_w.user_id, 'deleteWorkout',
          jsonb_build_object('workout_date', v_w.workout_date, 'day', v_w.day_of_week));
end;
$$;

revoke execute on function public.admin_delete_workout(uuid) from public, anon;
grant execute on function public.admin_delete_workout(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Importar plano de treino para um aluno (área users): cria e audita juntos.
-- ---------------------------------------------------------------------------
create or replace function public.admin_import_workout_plan(
  p_user_id uuid, p_name text, p_days jsonb, p_activate boolean,
  p_start_date date, p_duration_weeks int, p_summary jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.admin_can('users') then raise exception 'not_authorized' using errcode = '42501'; end if;
  if p_name is null or length(btrim(p_name)) not between 1 and 80 then raise exception 'invalid_name' using errcode = '22023'; end if;
  if p_summary is not null and (jsonb_typeof(p_summary) <> 'object' or length(p_summary::text) > 2000) then
    raise exception 'invalid_details' using errcode = '22023';
  end if;

  perform public.create_workout_plan(p_user_id, p_name, p_days, p_activate, p_start_date, p_duration_weeks);

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_user_id, 'importWorkoutPlan',
          coalesce(p_summary, '{}'::jsonb) || jsonb_build_object('name', p_name, 'activated', p_activate));
end;
$$;

revoke execute on function public.admin_import_workout_plan(uuid, text, jsonb, boolean, date, int, jsonb) from public, anon;
grant execute on function public.admin_import_workout_plan(uuid, text, jsonb, boolean, date, int, jsonb) to authenticated;
