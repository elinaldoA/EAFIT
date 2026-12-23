-- Fecha o ramo admin_can('users') nas escritas de workouts e exercise_sets.
--
-- O painel (app-admin) só LÊ essas tabelas direto (UserDetail, exportação). As
-- escritas dele passam por RPC security definer, que grava a auditoria na mesma
-- transação: admin_fix_workout_set (carga e reps) e admin_delete_workout
-- (20270420010000). Essas funções rodam como dono e não dependem de policy; o
-- delete em cascata de exercise_sets também não passa por policy.
-- Leitura (select) segue como está, incluindo is_admin(). workout_plans fica
-- como está de propósito (a importação e outros fluxos ainda usam o ramo admin).
-- A escrita do dono dos dados segue intacta.

-- workouts
drop policy if exists "workouts_insert_m" on public.workouts;
drop policy if exists "workouts_update_m" on public.workouts;
drop policy if exists "workouts_delete_m" on public.workouts;

create policy "workouts_insert_m" on public.workouts for insert
  with check ((select auth.uid()) = user_id);
create policy "workouts_update_m" on public.workouts for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "workouts_delete_m" on public.workouts for delete
  using ((select auth.uid()) = user_id);

-- exercise_sets
drop policy if exists "exercise_sets_insert_m" on public.exercise_sets;
drop policy if exists "exercise_sets_update_m" on public.exercise_sets;
-- Só o admin apagava série direto; o dono apaga pelo treino (cascata).
drop policy if exists "exercise_sets_delete_m" on public.exercise_sets;

create policy "exercise_sets_insert_m" on public.exercise_sets for insert
  with check (exists (
    select 1 from public.workouts w
    where w.id = exercise_sets.workout_id and w.user_id = (select auth.uid())));
create policy "exercise_sets_update_m" on public.exercise_sets for update
  using (exists (
    select 1 from public.workouts w
    where w.id = exercise_sets.workout_id and w.user_id = (select auth.uid())))
  with check (exists (
    select 1 from public.workouts w
    where w.id = exercise_sets.workout_id and w.user_id = (select auth.uid())));
