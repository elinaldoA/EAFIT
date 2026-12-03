-- Auditoria do painel (03/12/2026): parte das escritas conferia só is_admin(), que
-- vale para QUALQUER papel, inclusive "Só leitura" (o padrão de quem vira admin).
-- Agora cada escrita pede a área do papel (admin_can), como o resto do painel.
-- Leitura continua igual: todo admin vê.

-- 1. Dados do aluno: o próprio dono ou quem tem a área "users".
do $$
declare
  t text;
  mine constant text := '((select auth.uid()) = user_id)';
  allowed constant text := '(public.admin_can(''users'') or ((select auth.uid()) = user_id))';
begin
  foreach t in array array['nutrition_entries', 'nutrition_foods', 'nutrition_plans', 'protein_logs'] loop
    execute format('alter policy %I on public.%I with check (%s)', t || '_insert_m', t, allowed);
    execute format('alter policy %I on public.%I using (%s) with check (%s)', t || '_update_m', t, allowed, allowed);
    execute format('alter policy %I on public.%I using (%s)', t || '_delete_m', t, allowed);
  end loop;
end $$;

-- 2. Filas de atendimento.
alter policy "feedback_update_m" on public.feedback
  using (public.admin_can('users')) with check (public.admin_can('users'));
alter policy "feedback_delete_m" on public.feedback using (public.admin_can('users'));
alter policy "admin updates contact messages" on public.contact_messages
  using (public.admin_can('users')) with check (public.admin_can('users'));
alter policy "admin deletes contact messages" on public.contact_messages using (public.admin_can('users'));
alter policy "admin updates run waitlist" on public.run_waitlist
  using (public.admin_can('users')) with check (public.admin_can('users'));
alter policy "admin deletes run waitlist" on public.run_waitlist using (public.admin_can('users'));

-- 3. Funções que gravam. O corpo atual é mantido; só a conferência muda.
do $$
declare
  r record;
  v_def text;
  v_new text;
begin
  for r in
    select * from (values
      ('public.admin_create_ambassador(text,text,text,text)',      'users'),
      ('public.admin_update_ambassador(uuid,text,text,boolean,text)', 'users'),
      ('public.admin_create_official_challenge(text,date,date)',   'content')
    ) as t(fn, area)
  loop
    v_def := pg_get_functiondef(r.fn::regprocedure);
    if position(format('admin_can(%L)', r.area) in v_def) > 0 then
      continue; -- rodada repetida
    end if;
    v_new := replace(
      v_def,
      'if not public.is_admin() then raise exception ''not_authorized''; end if;',
      format('if not public.admin_can(%L) then raise exception ''not_authorized''; end if;', r.area)
    );
    if v_new = v_def then
      raise exception 'não achei a checagem is_admin() em %', r.fn;
    end if;
    execute v_new;
  end loop;
end $$;

-- 4. Apagar o perfil de um admin tira o acesso dele: só superadmin, com o
-- código recente, e nunca o próprio perfil. Vale para a API; a exclusão de
-- conta pelas Edge Functions (service_role) tem a própria trava.
create or replace function public.guard_profiles_admin_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user not in ('authenticated', 'anon') or not coalesce(old.is_admin, false) then
    return old;
  end if;
  if old.id = auth.uid() or not public.admin_can('admins') then
    raise exception 'not_authorized: só outro superadmin apaga o perfil de um admin' using errcode = '42501';
  end if;
  perform public.require_recent_mfa();
  return old;
end;
$$;

drop trigger if exists guard_profiles_admin_delete on public.profiles;
create trigger guard_profiles_admin_delete
  before delete on public.profiles
  for each row execute function public.guard_profiles_admin_delete();

-- 5. Pré-cadastro do Run: além do teto diário, um limite por IP, para uma só
-- origem não esgotar o teto e barrar quem é de verdade. Folgado porque
-- academia e operadora de celular dividem o mesmo IP.
create table if not exists public.run_waitlist_rate_log (
  ip         inet        not null,
  created_at timestamptz not null default now()
);
create index if not exists run_waitlist_rate_log_ip_idx on public.run_waitlist_rate_log (ip, created_at);
alter table public.run_waitlist_rate_log enable row level security;
revoke all on public.run_waitlist_rate_log from anon, authenticated;

create or replace function public.run_waitlist_by_ip()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ip inet := public.request_ip();
  v_hour integer;
  v_day integer;
begin
  delete from public.run_waitlist_rate_log where created_at < now() - interval '1 day';
  if v_ip is null then
    return new;
  end if;

  select count(*) filter (where created_at > now() - interval '1 hour'), count(*)
  into v_hour, v_day
  from public.run_waitlist_rate_log
  where ip = v_ip;

  if v_hour >= 10 or v_day >= 30 then
    raise exception 'waitlist_rate_limited' using errcode = '54000';
  end if;

  insert into public.run_waitlist_rate_log (ip) values (v_ip);
  return new;
end;
$$;

revoke all on function public.run_waitlist_by_ip() from public, anon, authenticated;

drop trigger if exists run_waitlist_by_ip on public.run_waitlist;
create trigger run_waitlist_by_ip
  before insert on public.run_waitlist
  for each row execute function public.run_waitlist_by_ip();
