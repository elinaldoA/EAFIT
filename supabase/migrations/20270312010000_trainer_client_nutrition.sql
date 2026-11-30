-- Alimentação do aluno vista pelo personal.
--
-- O que alguém come é mais sensível que treino ou peso, então, como nas fotos,
-- o compartilhamento é uma autorização À PARTE, desligada por padrão: só o
-- aluno liga e desliga, em Perfil → Meu personal. Vale só para o vínculo atual:
-- ao encerrar e vincular de novo (ou trocar de personal) volta a ficar desligada.
--
-- O personal não ganha policy nas tabelas do aluno: lê só o que a função
-- trainer_client_nutrition devolve (security definer), e ela confere antes o
-- vínculo ativo e a autorização.

alter table public.trainer_clients
  add column if not exists share_nutrition boolean not null default false;

-- Reativar um vínculo (ou criar um novo) sempre começa sem compartilhar nada.
create or replace function public.trainer_clients_reset_share()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'active' and old.status is distinct from 'active' then
    new.share_photos := false;
    new.share_nutrition := false;
  end if;
  return new;
end;
$$;

create or replace function public.set_share_nutrition(p_share boolean)
returns void
language sql
security definer
set search_path = public
as $$
  update public.trainer_clients c set share_nutrition = coalesce(p_share, false)
  where c.client_id = auth.uid() and c.status = 'active';
$$;

create or replace function public.my_share_nutrition()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select c.share_nutrition from public.trainer_clients c
                   where c.client_id = auth.uid() and c.status = 'active'), false);
$$;

-- Personal: alimentação dos últimos 14 dias de um aluno dele. Sem autorização,
-- devolve só { shared: false } (a ficha explica o motivo).
--   profile: dados do corpo que entram no cálculo das metas + metas próprias e
--            restrições alimentares;
--   days:    totais por dia (protein_logs);
--   entries: alimentos registrados nos últimos 3 dias.
create or replace function public.trainer_client_nutrition(p_client uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_shared boolean;
begin
  if not public.is_trainer_of(p_client) then raise exception 'not_authorized'; end if;

  select c.share_nutrition into v_shared
  from public.trainer_clients c
  where c.trainer_id = auth.uid() and c.client_id = p_client and c.status = 'active';

  if not coalesce(v_shared, false) then
    return jsonb_build_object('shared', false);
  end if;

  return jsonb_build_object(
    'shared', true,
    'profile', (
      select jsonb_build_object(
        'sexo', u.raw_user_meta_data->>'sexo',
        'idade', u.raw_user_meta_data->>'idade',
        'peso', u.raw_user_meta_data->>'peso',
        'altura', u.raw_user_meta_data->>'altura',
        'meta', u.raw_user_meta_data->>'meta',
        'weeklyGoal', u.raw_user_meta_data->>'weeklyGoal',
        'nutritionGoalOverride', u.raw_user_meta_data->'nutritionGoalOverride',
        'dietRestrictions', u.raw_user_meta_data->'dietRestrictions'
      )
      from auth.users u where u.id = p_client
    ),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('d', p.log_date, 'kcal', p.kcal, 'protein', p.amount_g,
                                          'carbs', p.carbs_g, 'fat', p.fat_g) order by p.log_date)
      from public.protein_logs p where p.user_id = p_client and p.log_date > today - 14
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('d', e.log_date, 'meal', e.meal, 'name', e.name, 'kcal', e.kcal,
                                          'protein', e.protein_g) order by e.log_date desc, e.created_at)
      from public.nutrition_entries e where e.user_id = p_client and e.log_date > today - 3
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.set_share_nutrition(boolean) from public, anon;
revoke all on function public.my_share_nutrition() from public, anon;
revoke all on function public.trainer_client_nutrition(uuid) from public, anon;
grant execute on function public.set_share_nutrition(boolean) to authenticated;
grant execute on function public.my_share_nutrition() to authenticated;
grant execute on function public.trainer_client_nutrition(uuid) to authenticated;
