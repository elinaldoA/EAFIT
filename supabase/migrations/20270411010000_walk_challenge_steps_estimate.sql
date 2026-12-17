-- Desafio de passos: caminhada sem passos contados (sensor parado com a tela apagada)
-- estima pela distância, como o app, o ranking dos amigos e os avisos já fazem.
create or replace function public.walk_challenge_value(p_metric text, p_user uuid, p_start date, p_end date)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select case p_metric
           when 'steps' then coalesce(sum(coalesce(w.steps, round(w.distance_m / 0.75))), 0)::numeric
           when 'km' then coalesce(sum(w.distance_m), 0) / 1000.0
           else count(w.id)::numeric
         end
  from public.walks w
  where w.user_id = p_user and w.walk_date between p_start and p_end;
$$;
