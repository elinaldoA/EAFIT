-- Meta de peso é dado de saúde: sem share_health o personal não grava o peso
-- alvo (nem no perfil do aluno). O valor é ignorado em vez de recusado, para as
-- telas antigas continuarem salvando os treinos por semana.
create or replace function public.trainer_set_goals(p_client uuid, p_weekly int, p_weight numeric, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;
  if p_weight is not null and not exists (
    select 1 from public.trainer_clients c
    where c.trainer_id = auth.uid() and c.client_id = p_client and c.status = 'active' and c.share_health
  ) then
    p_weight := null;
    if p_weekly is null then return; end if;
  end if;
  if p_weekly is null and p_weight is null then raise exception 'invalid_goals'; end if;
  if p_weekly is not null and p_weekly not between 1 and 7 then raise exception 'invalid_goals'; end if;
  if p_weight is not null and p_weight not between 30 and 300 then raise exception 'invalid_goals'; end if;
  if p_note is not null and length(p_note) > 300 then raise exception 'invalid_goals'; end if;

  insert into public.trainer_goals (client_id, trainer_id, weekly_goal, target_weight, note, updated_at)
  values (p_client, auth.uid(), p_weekly, p_weight, nullif(btrim(coalesce(p_note, '')), ''), now())
  on conflict (client_id) do update
    set trainer_id = excluded.trainer_id, weekly_goal = excluded.weekly_goal,
        target_weight = excluded.target_weight, note = excluded.note, updated_at = now();

  update auth.users u
  set raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb)
      || jsonb_strip_nulls(jsonb_build_object('weeklyGoal', p_weekly, 'pesoAlvo', p_weight))
  where u.id = p_client;
end;
$$;
