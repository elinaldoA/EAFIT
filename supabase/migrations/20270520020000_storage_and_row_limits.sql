-- Limites anti-lotação. Os tetos ficam muito acima do uso real (maiores valores
-- em produção: 5 corridas, 128 treinos, 1 foto) e não atrapalham a fila offline,
-- a importação de GPX nem a restauração de backup, que gravam registros antigos
-- de uma vez: por isso o teto diário é pela data da atividade, não pela hora do
-- envio. Reenvio (upsert) do mesmo registro não conta. service_role e SQL direto
-- ficam de fora. Pode rodar mais de uma vez.

-- Fotos de evolução: o arquivo vai para o Storage; image_data é só o legado.
create or replace function public.progress_photos_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then return new; end if;
  if new.image_data is not null and (tg_op = 'INSERT' or new.image_data is distinct from old.image_data) then
    raise exception 'image_data_not_allowed' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
    return new;
  end if;
  new.created_at := now();
  if (select count(*) from public.progress_photos p where p.user_id = new.user_id and p.created_at > now() - interval '1 day') >= 50 then
    raise exception 'progress_photos_daily_max' using errcode = '23514';
  end if;
  if (select count(*) from public.progress_photos p where p.user_id = new.user_id) >= 1000 then
    raise exception 'progress_photos_max' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists progress_photos_limit on public.progress_photos;
create trigger progress_photos_limit
  before insert or update on public.progress_photos
  for each row execute function public.progress_photos_limit();

-- Atividades. Argumentos: coluna da data, colunas que identificam o reenvio,
-- teto por data e teto total.
create or replace function public.activity_rows_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date_col text := tg_argv[0];
  v_key_col text := tg_argv[1];
  v_day_max integer := tg_argv[2]::integer;
  v_total_max integer := tg_argv[3]::integer;
  v_row jsonb := to_jsonb(new);
  v_found boolean;
  v_n integer;
begin
  if auth.uid() is null then return new; end if;

  execute format('select exists (select 1 from public.%I where user_id = $1 and %I::text = $2)', tg_table_name, v_key_col)
    into v_found using new.user_id, v_row ->> v_key_col;
  if v_found then return new; end if;

  execute format('select count(*) from public.%I where user_id = $1 and %I = $2::date', tg_table_name, v_date_col)
    into v_n using new.user_id, v_row ->> v_date_col;
  if v_n >= v_day_max then
    raise exception 'activity_daily_max' using errcode = '23514';
  end if;

  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into v_n using new.user_id;
  if v_n >= v_total_max then
    raise exception 'activity_max' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists runs_rows_limit on public.runs;
create trigger runs_rows_limit before insert on public.runs
  for each row execute function public.activity_rows_limit('run_date', 'client_id', '50', '20000');

drop trigger if exists walks_rows_limit on public.walks;
create trigger walks_rows_limit before insert on public.walks
  for each row execute function public.activity_rows_limit('walk_date', 'client_id', '50', '20000');

drop trigger if exists rides_rows_limit on public.rides;
create trigger rides_rows_limit before insert on public.rides
  for each row execute function public.activity_rows_limit('ride_date', 'client_id', '50', '20000');

-- workouts já é um por dia (workouts_user_date_uidx): vale o teto total.
drop trigger if exists workouts_rows_limit on public.workouts;
create trigger workouts_rows_limit before insert on public.workouts
  for each row execute function public.activity_rows_limit('workout_date', 'workout_date', '2', '8000');

revoke execute on function public.progress_photos_limit() from public, anon, authenticated;
revoke execute on function public.activity_rows_limit() from public, anon, authenticated;

-- Arquivos por pasta (a pasta é o id da conta). security definer: uma policy de
-- storage.objects não pode consultar a própria tabela (recursão).
create or replace function public.storage_folder_has_room(p_bucket text, p_max integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select count(*) < p_max
  from (
    select 1 from storage.objects o
    where o.bucket_id = p_bucket
      and o.name collate "C" >= auth.uid()::text || '/'
      and o.name collate "C" < auth.uid()::text || '0'
    limit p_max
  ) x;
$$;

revoke execute on function public.storage_folder_has_room(text, integer) from public, anon;
grant execute on function public.storage_folder_has_room(text, integer) to authenticated, service_role;

alter policy progress_photos_own_insert on storage.objects to authenticated
  with check (bucket_id = 'progress-photos' and (select auth.uid())::text = (storage.foldername(name))[1]
    and public.storage_folder_has_room('progress-photos', 1000));

alter policy run_photos_own_insert on storage.objects
  with check (bucket_id = 'run-photos' and (select auth.uid())::text = (storage.foldername(name))[1]
    and public.storage_folder_has_room('run-photos', 4000));

-- o app não envia avatar para o Storage (fica em profiles.avatar_data)
alter policy "Users can upload own avatar" on storage.objects to authenticated
  with check (bucket_id = 'avatars' and (select auth.uid())::text = (storage.foldername(name))[1]
    and public.storage_folder_has_room('avatars', 10));
