-- Fecha o ramo admin_can('users') nas escritas de workout_plans.
--
-- O painel (app-admin) só LÊ essa tabela direto (UserDetail, exportação). A
-- importação de plano passa por admin_import_workout_plan (security definer,
-- 20270420010000), que roda como dono e chama create_workout_plan; o personal
-- cria plano pelas RPCs de 20261007020000_trainer_plans.sql, também definer.
-- Edge Functions usam service_role. Leitura (select) segue como está, incluindo
-- is_admin(). A escrita do dono dos dados segue intacta.
-- plan_days e plan_exercises não mudam aqui.

drop policy if exists "workout_plans_insert_m" on public.workout_plans;
drop policy if exists "workout_plans_update_m" on public.workout_plans;
drop policy if exists "workout_plans_delete_m" on public.workout_plans;

create policy "workout_plans_insert_m" on public.workout_plans for insert
  with check ((select auth.uid()) = user_id);
create policy "workout_plans_update_m" on public.workout_plans for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "workout_plans_delete_m" on public.workout_plans for delete
  using ((select auth.uid()) = user_id);
