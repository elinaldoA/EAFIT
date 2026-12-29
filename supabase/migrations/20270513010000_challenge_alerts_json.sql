-- Avisos de desafios sem o corte de 1.000 linhas. As funções *_challenge_alerts_collect()
-- marcam todo mundo como avisado na mesma chamada, mas a API só devolve 1.000 linhas
-- por resposta: o excedente se perdia, sem sino e sem push. Aqui o resultado sai num
-- único valor (jsonb). Não dá para paginar, porque a segunda chamada já não acha nada.
create or replace function public.challenge_alerts_collect(p_sport text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  result jsonb;
begin
  if p_sport = 'run' then
    select jsonb_agg(jsonb_build_object('user', a.rca_user, 'kind', a.rca_kind, 'challenge', a.rca_challenge, 'title', a.rca_title, 'rank', a.rca_rank))
      into result from public.run_challenge_alerts_collect() a;
  elsif p_sport = 'walk' then
    select jsonb_agg(jsonb_build_object('user', a.wca_user, 'kind', a.wca_kind, 'challenge', a.wca_challenge, 'title', a.wca_title, 'rank', a.wca_rank))
      into result from public.walk_challenge_alerts_collect() a;
  elsif p_sport = 'ride' then
    select jsonb_agg(jsonb_build_object('user', a.bca_user, 'kind', a.bca_kind, 'challenge', a.bca_challenge, 'title', a.bca_title, 'rank', a.bca_rank))
      into result from public.ride_challenge_alerts_collect() a;
  else
    raise exception 'esporte invalido: %', p_sport;
  end if;
  return coalesce(result, '[]'::jsonb);
end;
$$;

revoke all on function public.challenge_alerts_collect(text) from public, anon, authenticated;
grant execute on function public.challenge_alerts_collect(text) to service_role;
