-- Pré-cadastro do EAFIT Walk: quem quer ser avisado quando o módulo de
-- caminhada abrir. Mesmo desenho do run_waitlist (20270304020000), sem objetivo
-- nem nível:
--   * site (eafit.com.br/walk/) e redes: visitante sem conta insere o e-mail;
--   * app: join_walk_waitlist() usa o e-mail da conta;
--   * admin lê; quem tem a área 'users' marca como avisado e apaga.
-- O limite por IP é o mesmo do pré-cadastro do Run (função e registro
-- compartilhados, 20270326010000).

create table if not exists public.walk_waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    check (length(email) <= 160 and email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  name text check (name is null or length(btrim(name)) between 2 and 80),
  source text not null default 'direto' check (source ~ '^[a-z0-9_-]{1,40}$'),
  lang text not null default 'pt' check (lang in ('pt', 'en')),
  user_id uuid references auth.users (id) on delete set null,
  notified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists walk_waitlist_created_idx on public.walk_waitlist (created_at desc);
create index if not exists walk_waitlist_user_id_idx on public.walk_waitlist (user_id);

alter table public.walk_waitlist enable row level security;

drop policy if exists "anyone can join walk waitlist" on public.walk_waitlist;
create policy "anyone can join walk waitlist" on public.walk_waitlist
  for insert to anon, authenticated
  with check (user_id is null and notified_at is null);

drop policy if exists "admin reads walk waitlist" on public.walk_waitlist;
create policy "admin reads walk waitlist" on public.walk_waitlist
  for select to authenticated using ((select public.is_admin()));

drop policy if exists "admin updates walk waitlist" on public.walk_waitlist;
create policy "admin updates walk waitlist" on public.walk_waitlist
  for update to authenticated
  using ((select public.admin_can('users'))) with check ((select public.admin_can('users')));

drop policy if exists "admin deletes walk waitlist" on public.walk_waitlist;
create policy "admin deletes walk waitlist" on public.walk_waitlist
  for delete to authenticated using ((select public.admin_can('users')));

revoke all on public.walk_waitlist from anon, authenticated;
grant insert (email, name, source, lang) on public.walk_waitlist to anon, authenticated;
grant select, delete on public.walk_waitlist to authenticated;
grant update (notified_at) on public.walk_waitlist to authenticated;

drop trigger if exists walk_waitlist_daily_cap on public.walk_waitlist;
create trigger walk_waitlist_daily_cap
  before insert on public.walk_waitlist
  for each row execute function public.enforce_daily_insert_cap(1000);

drop trigger if exists walk_waitlist_by_ip on public.walk_waitlist;
create trigger walk_waitlist_by_ip
  before insert on public.walk_waitlist
  for each row execute function public.run_waitlist_by_ip();

create or replace function public.join_walk_waitlist(p_source text default 'app')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_source text := lower(regexp_replace(coalesce(p_source, ''), '[^a-zA-Z0-9_-]', '', 'g'));
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;

  select lower(email) into v_email from auth.users where id = v_uid;
  if v_email is null or v_email = '' then raise exception 'no_email'; end if;

  if v_source = '' then v_source := 'app'; end if;

  insert into public.walk_waitlist (email, source, user_id)
  values (v_email, left(v_source, 40), v_uid)
  on conflict (email) do update set user_id = excluded.user_id;
end;
$$;

revoke execute on function public.join_walk_waitlist(text) from public, anon;
grant execute on function public.join_walk_waitlist(text) to authenticated;

create or replace function public.in_walk_waitlist()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.walk_waitlist w
    where w.user_id = auth.uid()
       or w.email = (select lower(u.email) from auth.users u where u.id = auth.uid())
  );
$$;

revoke execute on function public.in_walk_waitlist() from public, anon;
grant execute on function public.in_walk_waitlist() to authenticated;
