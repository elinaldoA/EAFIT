-- EAFIT Run: acompanhar a corrida ao vivo por um link, sem conta.
--   * a pessoa liga durante a corrida; o app manda a posição a cada ~20 s;
--   * quem tem o link (código aleatório de 122 bits) lê só pela função get_live_share;
--   * ao encerrar, posição e trajeto são apagados na hora; o link mostra o fim por 2 h;
--   * sem sinal há 24 h, a linha vence e é apagada;
--   * uma transmissão por pessoa: começar outra apaga a anterior.

create table if not exists public.live_shares (
  token text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null default '',
  lat double precision,
  lon double precision,
  -- Último lugar de onde a pessoa saiu de verdade (> 25 m), para saber se está parada.
  anchor_lat double precision,
  anchor_lon double precision,
  trail jsonb not null default '[]'::jsonb,
  meters double precision not null default 0,
  elapsed_ms bigint not null default 0,
  paused boolean not null default false,
  moved_at timestamptz,
  seen_at timestamptz,
  finished_at timestamptz,
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists live_shares_expires_idx on public.live_shares (expires_at);

-- Sem policies: ninguém lê nem escreve direto; só pelas funções abaixo.
alter table public.live_shares enable row level security;

create or replace function public.start_live_share()
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  v_name text;
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  if uid is null then raise exception 'not_authenticated'; end if;

  delete from public.live_shares where user_id = uid or expires_at < now();

  -- Só o primeiro nome (ou o apelido) aparece para quem abre o link.
  select split_part(trim(coalesce(
           nullif(trim(u.raw_user_meta_data->>'apelido'), ''),
           u.raw_user_meta_data->>'nome', '')), ' ', 1)
    into v_name from auth.users u where u.id = uid;

  insert into public.live_shares (token, user_id, name)
  values (v_token, uid, left(coalesce(v_name, ''), 40));
  return v_token;
end;
$$;

-- false: o link não existe mais (encerrado, vencido ou de outra pessoa).
create or replace function public.update_live_share(
  p_token text,
  p_lat double precision,
  p_lon double precision,
  p_meters double precision,
  p_elapsed_ms bigint,
  p_paused boolean
)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  s public.live_shares%rowtype;
  v_has boolean := p_lat is not null and p_lon is not null
    and p_lat between -90 and 90 and p_lon between -180 and 180;
  v_moved boolean := false;
  v_trail jsonb;
begin
  select * into s from public.live_shares
  where token = p_token and user_id = auth.uid() and finished_at is null and expires_at > now()
  for update;
  if not found then return false; end if;

  v_trail := s.trail;
  if v_has then
    -- Distância aproximada em metros (basta para dezenas de metros).
    v_moved := s.anchor_lat is null or sqrt(
      power((p_lat - s.anchor_lat) * 111320, 2) +
      power((p_lon - s.anchor_lon) * 111320 * cos(radians(p_lat)), 2)) > 25;
    if v_moved then
      v_trail := v_trail || jsonb_build_array(jsonb_build_array(round(p_lat::numeric, 5), round(p_lon::numeric, 5)));
      -- Trajeto longo: fica com um ponto sim, um não (sempre com o último).
      if jsonb_array_length(v_trail) > 600 then
        select jsonb_agg(e order by i) into v_trail
        from jsonb_array_elements(v_trail) with ordinality as x(e, i)
        where i % 2 = 0 or i = 1;
      end if;
    end if;
  end if;

  update public.live_shares set
    lat = case when v_has then p_lat else lat end,
    lon = case when v_has then p_lon else lon end,
    anchor_lat = case when v_moved then p_lat else anchor_lat end,
    anchor_lon = case when v_moved then p_lon else anchor_lon end,
    -- Voltar de uma pausa recomeça a contar o tempo parado.
    moved_at = case when v_moved or (s.paused and not coalesce(p_paused, false)) then now() else moved_at end,
    trail = v_trail,
    meters = greatest(coalesce(p_meters, 0), 0),
    elapsed_ms = greatest(coalesce(p_elapsed_ms, 0), 0),
    paused = coalesce(p_paused, false),
    seen_at = now(),
    expires_at = now() + interval '24 hours'
  where token = p_token;
  return true;
end;
$$;

create or replace function public.finish_live_share(p_token text)
returns void
language sql
security definer
set search_path = public, auth
as $$
  update public.live_shares set
    finished_at = now(), lat = null, lon = null, anchor_lat = null, anchor_lon = null,
    trail = '[]'::jsonb, expires_at = now() + interval '2 hours'
  where token = p_token and user_id = auth.uid() and finished_at is null;
$$;

-- Leitura pública por código. As idades vêm em segundos, pelo relógio do servidor.
create or replace function public.get_live_share(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'name', name,
    'lat', lat,
    'lon', lon,
    'trail', trail,
    'meters', meters,
    'elapsedMs', elapsed_ms,
    'paused', paused,
    'finished', finished_at is not null,
    'seenS', floor(extract(epoch from now() - seen_at)),
    'stillS', floor(extract(epoch from now() - moved_at))
  )
  from public.live_shares
  where token = p_token and expires_at > now();
$$;

revoke execute on function public.start_live_share() from public, anon;
revoke execute on function public.update_live_share(text, double precision, double precision, double precision, bigint, boolean) from public, anon;
revoke execute on function public.finish_live_share(text) from public, anon;
revoke execute on function public.get_live_share(text) from public;
grant execute on function public.start_live_share() to authenticated;
grant execute on function public.update_live_share(text, double precision, double precision, double precision, bigint, boolean) to authenticated;
grant execute on function public.finish_live_share(text) to authenticated;
grant execute on function public.get_live_share(text) to anon, authenticated;

-- Apaga as vencidas de hora em hora (onde há pg_cron).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('purge-live-shares-hourly', '17 * * * *',
      'delete from public.live_shares where expires_at < now();');
  end if;
end;
$$;
