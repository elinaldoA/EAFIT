-- Correções da revisão de RLS e migrations (03/12/2026). Pode rodar mais de uma vez.

-- 1) O personal não troca mais o e-mail de login do aluno (permitia tomar a conta
--    pedindo "esqueci a senha" para um endereço controlado pelo personal).
CREATE OR REPLACE FUNCTION public.trainer_update_client(p_client uuid, p_data jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_meta jsonb := '{}'::jsonb;
  v_val text;
  v_old text;
  k text;
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;

  foreach k in array array['nome','sexo','peso','pesoAlvo','altura','idade','meta','nivel','weeklyGoal','lesoes','restricoes','emergenciaNome','emergenciaTel'] loop
    if p_data ? k and jsonb_typeof(p_data->k) <> 'null' then
      v_val := left(regexp_replace(btrim(p_data->>k), '\s+', ' ', 'g'),
                    case when k in ('lesoes', 'restricoes') then 200 else 80 end);
      if k in ('peso','pesoAlvo','altura','idade','weeklyGoal') and v_val <> '' and v_val !~ '^[0-9]+([.,][0-9]+)?$' then
        raise exception 'invalid_data';
      end if;
      if k = 'meta' and v_val not in ('', 'massa','forca','emagrecer','definicao','saude','resistencia') then
        raise exception 'invalid_data';
      end if;
      if k = 'nivel' and v_val not in ('', 'iniciante','intermediario','avancado') then
        raise exception 'invalid_data';
      end if;
      if k = 'sexo' and v_val not in ('', 'M', 'F') then
        raise exception 'invalid_data';
      end if;
      if k = 'emergenciaTel' and v_val !~ '^[0-9+() .-]{0,20}$' then
        raise exception 'invalid_data';
      end if;
      if k = 'nome' and v_val = '' then raise exception 'invalid_data'; end if;
      if k not in ('nome', 'sexo', 'lesoes', 'restricoes', 'emergenciaNome', 'emergenciaTel') then v_val := replace(v_val, ',', '.'); end if;
      v_meta := v_meta || jsonb_build_object(k, v_val);
    end if;
  end loop;

  -- O e-mail é a identidade de login: só o próprio aluno troca. Versões antigas
  -- da tela mandam o e-mail atual junto; só um e-mail diferente é recusado.
  if nullif(btrim(p_data->>'email'), '') is not null then
    select u.email::text into v_old from auth.users u where u.id = p_client;
    if lower(btrim(p_data->>'email')) is distinct from lower(v_old) then
      raise exception 'email_change_not_allowed';
    end if;
  end if;

  if v_meta <> '{}'::jsonb then
    update auth.users
      set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || v_meta, updated_at = now()
      where id = p_client;
  end if;
end;
$function$;

-- 2) Papéis do painel: "admin full access" dava escrita total a qualquer admin,
--    inclusive o de somente leitura. Produção já tinha removido quase todas fora
--    das migrations; aqui o repositório passa a reproduzir o mesmo estado.
drop policy if exists "admin full access" on public.achievements;
drop policy if exists "admin full access" on public.admin_user_notes;
drop policy if exists "admin full access" on public.engagement_rules;
drop policy if exists "admin full access" on public.exercise_discomfort;
drop policy if exists "admin full access" on public.exercise_library;
drop policy if exists "admin full access" on public.exercise_logs;
drop policy if exists "admin full access" on public.exercise_media;
drop policy if exists "admin full access" on public.exercise_sets;
drop policy if exists "admin full access" on public.landing_content;
drop policy if exists "admin full access" on public.plan_days;
drop policy if exists "admin full access" on public.plan_exercises;
drop policy if exists "admin full access" on public.profiles;
drop policy if exists "admin full access" on public.progress_photos;
drop policy if exists "admin full access" on public.push_subscriptions;
drop policy if exists "admin full access" on public.scheduled_broadcasts;
drop policy if exists "admin full access" on public.user_segments;
drop policy if exists "admin full access" on public.water_logs;
drop policy if exists "admin full access" on public.weight_logs;
drop policy if exists "admin full access" on public.workout_plans;
drop policy if exists "admin full access" on public.workout_templates;
drop policy if exists "admin full access" on public.workouts;
drop policy if exists "admin full access" on public.broadcast_templates;

drop policy if exists "admin read" on public.admin_user_notes;
drop policy if exists "admin insert" on public.admin_user_notes;
drop policy if exists "admin update" on public.admin_user_notes;
drop policy if exists "admin delete" on public.admin_user_notes;
create policy "admin read" on public.admin_user_notes for select using (public.is_admin());
create policy "admin insert" on public.admin_user_notes for insert with check (public.admin_can('users'));
create policy "admin update" on public.admin_user_notes for update using (public.admin_can('users')) with check (public.admin_can('users'));
create policy "admin delete" on public.admin_user_notes for delete using (public.admin_can('users'));

drop policy if exists "admin read" on public.engagement_rules;
drop policy if exists "admin insert" on public.engagement_rules;
drop policy if exists "admin update" on public.engagement_rules;
drop policy if exists "admin delete" on public.engagement_rules;
create policy "admin read" on public.engagement_rules for select using (public.is_admin());
create policy "admin insert" on public.engagement_rules for insert with check (public.admin_can('settings'));
create policy "admin update" on public.engagement_rules for update using (public.admin_can('settings')) with check (public.admin_can('settings'));
create policy "admin delete" on public.engagement_rules for delete using (public.admin_can('settings'));

drop policy if exists "admin read" on public.scheduled_broadcasts;
drop policy if exists "admin insert" on public.scheduled_broadcasts;
drop policy if exists "admin update" on public.scheduled_broadcasts;
drop policy if exists "admin delete" on public.scheduled_broadcasts;
create policy "admin read" on public.scheduled_broadcasts for select using (public.is_admin());
create policy "admin insert" on public.scheduled_broadcasts for insert with check (public.admin_can('notifications'));
create policy "admin update" on public.scheduled_broadcasts for update using (public.admin_can('notifications')) with check (public.admin_can('notifications'));
create policy "admin delete" on public.scheduled_broadcasts for delete using (public.admin_can('notifications'));

drop policy if exists "admin read" on public.user_segments;
drop policy if exists "admin insert" on public.user_segments;
drop policy if exists "admin update" on public.user_segments;
drop policy if exists "admin delete" on public.user_segments;
create policy "admin read" on public.user_segments for select using (public.is_admin());
create policy "admin insert" on public.user_segments for insert with check (public.admin_can('segments'));
create policy "admin update" on public.user_segments for update using (public.admin_can('segments')) with check (public.admin_can('segments'));
create policy "admin delete" on public.user_segments for delete using (public.admin_can('segments'));

drop policy if exists "admin read" on public.broadcast_templates;
drop policy if exists "admin insert" on public.broadcast_templates;
drop policy if exists "admin update" on public.broadcast_templates;
drop policy if exists "admin delete" on public.broadcast_templates;
create policy "admin read" on public.broadcast_templates for select using (public.is_admin());
create policy "admin insert" on public.broadcast_templates for insert with check (public.admin_can('notifications'));
create policy "admin update" on public.broadcast_templates for update using (public.admin_can('notifications')) with check (public.admin_can('notifications'));
create policy "admin delete" on public.broadcast_templates for delete using (public.admin_can('notifications'));

-- 3) Arquivos: mídia de exercício só com a área 'content'; fotos de progresso só
--    para quem tem a área 'users' (antes, qualquer admin).
drop policy if exists exercise_media_admin_insert on storage.objects;
create policy exercise_media_admin_insert on storage.objects for insert
  with check (bucket_id = 'exercise-media' and public.admin_can('content'));
drop policy if exists exercise_media_admin_update on storage.objects;
create policy exercise_media_admin_update on storage.objects for update
  using (bucket_id = 'exercise-media' and public.admin_can('content'));
drop policy if exists exercise_media_admin_delete on storage.objects;
create policy exercise_media_admin_delete on storage.objects for delete
  using (bucket_id = 'exercise-media' and public.admin_can('content'));
drop policy if exists progress_photos_admin_select on storage.objects;
create policy progress_photos_admin_select on storage.objects for select
  using (bucket_id = 'progress-photos' and public.admin_can('users'));

-- 4) Fotos de corrida: o app envia JPEG de até 5 MB.
update storage.buckets set file_size_limit = 5242880, allowed_mime_types = array['image/jpeg']
where id = 'run-photos';

-- 5) Bucket de avatares, que só existia em produção.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "Users can upload own avatar" on storage.objects;
create policy "Users can upload own avatar" on storage.objects for insert
  with check (bucket_id = 'avatars' and (select auth.uid())::text = (storage.foldername(name))[1]);
drop policy if exists "Users can update own avatar" on storage.objects;
create policy "Users can update own avatar" on storage.objects for update
  using (bucket_id = 'avatars' and (select auth.uid())::text = (storage.foldername(name))[1]);

-- 6) Funções do editor da fila de marketing que faltavam em produção.
create or replace function public.marketing_autopost_update(p_id uuid, p_caption text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.marketing_autopost_queue;
begin
  if not public.admin_can('marketing') then raise exception 'not_authorized'; end if;
  select * into v_item from public.marketing_autopost_queue where id = p_id and posted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  if v_item.format = 'story' then raise exception 'story_has_no_caption'; end if;
  if char_length(coalesce(p_caption, '')) > 5000 then raise exception 'caption_too_long'; end if;
  update public.marketing_autopost_queue set caption = coalesce(p_caption, ''), skipped_at = null where id = p_id;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'marketingAutopostEdit', jsonb_build_object('key', v_item.key, 'action', 'caption'));
end;
$$;
revoke execute on function public.marketing_autopost_update(uuid, text) from public, anon;
grant execute on function public.marketing_autopost_update(uuid, text) to authenticated;

create or replace function public.marketing_autopost_remove(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.marketing_autopost_queue;
begin
  if not public.admin_can('marketing') then raise exception 'not_authorized'; end if;
  select * into v_item from public.marketing_autopost_queue where id = p_id and posted_at is null for update;
  if not found then raise exception 'not_found'; end if;
  delete from public.marketing_autopost_queue where id = p_id;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'marketingAutopostEdit', jsonb_build_object('key', v_item.key, 'action', 'remove'));
end;
$$;
revoke execute on function public.marketing_autopost_remove(uuid) from public, anon;
grant execute on function public.marketing_autopost_remove(uuid) to authenticated;

create or replace function public.marketing_autopost_restore(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.marketing_autopost_queue;
begin
  if not public.admin_can('marketing') then raise exception 'not_authorized'; end if;
  select * into v_item from public.marketing_autopost_queue where id = p_id and posted_at is null and skipped_at is not null for update;
  if not found then raise exception 'not_found'; end if;
  update public.marketing_autopost_queue
  set skipped_at = null,
      position = (select coalesce(max(position), 0) + 1 from public.marketing_autopost_queue)
  where id = p_id;
  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), null, 'marketingAutopostEdit', jsonb_build_object('key', v_item.key, 'action', 'restore'));
end;
$$;
revoke execute on function public.marketing_autopost_restore(uuid) from public, anon;
grant execute on function public.marketing_autopost_restore(uuid) to authenticated;

-- 7) Versão antiga da lista de usuários, que sobrou em produção.
drop function if exists public.admin_list_users_page(text, text, integer, integer);

-- 8) Desempenho: auth.uid() avaliado uma vez por consulta e índices das FKs.
alter policy progress_photos_own_select on storage.objects using (bucket_id = 'progress-photos' and (select auth.uid())::text = (storage.foldername(name))[1]);
alter policy progress_photos_own_insert on storage.objects with check (bucket_id = 'progress-photos' and (select auth.uid())::text = (storage.foldername(name))[1]);
alter policy progress_photos_own_delete on storage.objects using (bucket_id = 'progress-photos' and (select auth.uid())::text = (storage.foldername(name))[1]);
alter policy run_photos_own_insert on storage.objects with check (bucket_id = 'run-photos' and (select auth.uid())::text = (storage.foldername(name))[1]);
alter policy run_photos_own_delete on storage.objects using (bucket_id = 'run-photos' and (select auth.uid())::text = (storage.foldername(name))[1]);
alter policy segments_own on public.segments using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy run_photos_own on public.run_photos
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.runs r where r.id = run_photos.run_id and r.user_id = (select auth.uid())));
alter policy segment_efforts_own on public.segment_efforts
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.runs r where r.id = segment_efforts.run_id and r.user_id = (select auth.uid()))
    and exists (select 1 from public.segments s where s.id = segment_efforts.segment_id
      and (s.user_id = (select auth.uid()) or (s.visibility = 'amigos' and public.run_segment_is_friend(s.user_id)))));

create index if not exists marketing_ad_accounts_connected_by_idx on public.marketing_ad_accounts (connected_by);
create index if not exists run_waitlist_user_id_idx on public.run_waitlist (user_id);
create index if not exists run_photos_user_id_idx on public.run_photos (user_id);
create index if not exists segment_efforts_run_id_idx on public.segment_efforts (run_id);
