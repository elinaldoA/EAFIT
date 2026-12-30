-- Painel: liberar módulo beta pede a área Configurações (a tela é de
-- configurações), e a leitura direta de treinos, aparelhos com push, mensagens
-- de contato, registro de e-mails e trocas de exercício pede a área Usuários
-- (superadmin, suporte ou área extra). O dono continua lendo o que é seu; as
-- RPCs do painel (security definer) não mudam. Pode rodar mais de uma vez.

CREATE OR REPLACE FUNCTION public.admin_set_module_beta(p_user uuid, p_module text, p_on boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  current_list jsonb;
  next_list jsonb;
begin
  if not public.admin_can('settings') then raise exception 'not_authorized'; end if;
  if p_module not in ('corrida', 'caminhada', 'ciclismo') then raise exception 'invalid_module'; end if;

  select coalesce(u.raw_app_meta_data->'beta_modules', '[]'::jsonb) into current_list
  from auth.users u where u.id = p_user;
  if not found then raise exception 'not_found'; end if;
  if jsonb_typeof(current_list) <> 'array' then current_list := '[]'::jsonb; end if;

  select coalesce(jsonb_agg(distinct s.v), '[]'::jsonb) into next_list
  from (
    select x.v from jsonb_array_elements_text(current_list) x(v) where x.v <> p_module
    union
    select p_module where p_on
  ) s;

  update auth.users
  set raw_app_meta_data = jsonb_set(coalesce(raw_app_meta_data, '{}'::jsonb), '{beta_modules}', next_list)
  where id = p_user;

  insert into public.admin_audit_log (admin_id, target_user_id, action, details)
  values (auth.uid(), p_user, case when p_on then 'module_beta_on' else 'module_beta_off' end,
          jsonb_build_object('module', p_module));
end;
$function$;

-- "to authenticated": admin_can não é executável por anon.
alter policy workouts_select_m on public.workouts to authenticated
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy exercise_sets_select_m on public.exercise_sets to authenticated
  using ((select public.admin_can('users')) or exists (
    select 1 from public.workouts w where w.id = exercise_sets.workout_id and w.user_id = (select auth.uid())));

alter policy exercise_logs_select_m on public.exercise_logs to authenticated
  using ((select public.admin_can('users')) or exists (
    select 1 from public.workouts w where w.id = exercise_logs.workout_id and w.user_id = (select auth.uid())));

alter policy push_subscriptions_select_m on public.push_subscriptions to authenticated
  using ((select auth.uid()) = user_id or (select public.admin_can('users')));

alter policy "admin reads contact messages" on public.contact_messages
  using ((select public.admin_can('users')));

alter policy "admin reads email log" on public.email_log to authenticated
  using ((select public.admin_can('users')));

alter policy "admin reads exercise swaps" on public.exercise_swaps to authenticated
  using ((select public.admin_can('users')));
