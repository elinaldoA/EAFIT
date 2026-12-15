-- EAFIT Walk, etapa 2: caminhada ao vivo e desafios com amigos.
--
-- walks.source: como a caminhada entrou ('manual' = formulário; 'ao_vivo' = GPS e
--   contador de passos do aparelho). Nenhuma coordenada é guardada em nenhum dos dois.
-- walks.visibility: 'amigos' entra no ranking da semana dos amigos; 'privado' só conta
--   para a própria pessoa (mesma regra das corridas).
-- walk_friends_week(): ranking de passos da semana (segunda a domingo, fuso do app)
--   entre mim e os amigos que compartilham atividade, igual a run_friends_week().
--
-- A pausa da sequência usa o modo pausa que já existe na conta (user_metadata.pauses),
-- por isso não há tabela nova.

alter table public.walks
  add column if not exists source text not null default 'manual' check (source in ('manual', 'ao_vivo')),
  add column if not exists visibility text not null default 'amigos' check (visibility in ('amigos', 'privado'));

create or replace function public.walk_friends_week()
returns table (ww_name text, ww_is_me boolean, ww_steps bigint, ww_minutes bigint)
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  monday date := today - ((extract(isodow from today)::int) - 1);
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return query
    with people as (
      select uid as id
      union
      select case when f.requester_id = uid then f.addressee_id else f.requester_id end
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = uid or f.addressee_id = uid)
    )
    select public.friend_display_name(p.id), p.id = uid,
           coalesce(sum(coalesce(w.steps, round(w.distance_m / 0.75)::int)), 0)::bigint,
           (coalesce(sum(w.duration_s), 0) / 60)::bigint
    from people p
    left join public.walks w on w.user_id = p.id and w.walk_date >= monday and w.walk_date <= today
      and (p.id = uid or w.visibility = 'amigos')
    where p.id = uid
       or coalesce((select fp.share_activity from public.friend_profiles fp where fp.user_id = p.id), true)
    group by p.id
    order by 3 desc, 2 desc;
end;
$$;

revoke all on function public.walk_friends_week() from public, anon;
grant execute on function public.walk_friends_week() to authenticated;
