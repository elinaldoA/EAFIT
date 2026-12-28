-- Avisos sociais do EAFIT Run: comentário e curtida na corrida de um amigo.
--
--  * cada comentário e a primeira curtida de cada pessoa em cada corrida geram um
--    evento (tirar e dar a curtida de novo não avisa outra vez);
--  * o evento grava o aviso no sino (kind 'run_comment' ou 'run_kudos', com os
--    dados em `data` para o app traduzir);
--  * o push sai pela edge function run-social-push, que o app chama depois de
--    comentar ou curtir e que envia os eventos recentes do próprio chamador.

create table if not exists public.run_social_events (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('comment', 'kudos')),
  run_id uuid not null references public.runs(id) on delete cascade,
  comment_id bigint references public.run_comments(id) on delete cascade,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  pushed_at timestamptz
);
create unique index if not exists run_social_events_kudos_idx
  on public.run_social_events (run_id, from_user) where kind = 'kudos';
create index if not exists run_social_events_from_idx on public.run_social_events (from_user, created_at desc);
create index if not exists run_social_events_to_idx on public.run_social_events (to_user);
create index if not exists run_social_events_comment_idx on public.run_social_events (comment_id);

-- Sem policies: o app não lê nem escreve direto.
alter table public.run_social_events enable row level security;
revoke all on public.run_social_events from anon, authenticated;

create or replace function public.run_social_notify()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  r public.runs;
  who text;
  run_title text;
  txt text;
  event_id bigint;
  v_comment bigint;
begin
  select * into r from public.runs where id = new.run_id;
  if not found or r.user_id = new.user_id then return null; end if;

  if tg_table_name = 'run_comments' then
    v_comment := new.id;
    txt := new.body;
  end if;

  insert into public.run_social_events (kind, run_id, comment_id, from_user, to_user)
  values (case when v_comment is null then 'kudos' else 'comment' end, new.run_id, v_comment, new.user_id, r.user_id)
  on conflict do nothing
  returning id into event_id;
  if event_id is null then return null; end if;

  who := coalesce(nullif(public.friend_display_name(new.user_id), ''), 'Um amigo');
  run_title := coalesce(nullif(btrim(r.title), ''), '');

  insert into public.user_notifications (user_id, kind, title, body, data)
  values (
    r.user_id,
    case when v_comment is null then 'run_kudos' else 'run_comment' end,
    case when v_comment is null then '👏 ' || who || ' aplaudiu sua corrida' else '💬 ' || who || ' comentou na sua corrida' end,
    case when v_comment is null then coalesce(nullif(run_title, ''), 'Corrida')
         else left(coalesce(nullif(run_title, ''), 'Corrida') || ': ' || txt, 300) end,
    jsonb_build_object('name', who, 'run', run_title, 'comment', left(txt, 300))
  );
  return null;
end;
$$;
revoke all on function public.run_social_notify() from public, anon, authenticated;

drop trigger if exists run_comments_notify on public.run_comments;
create trigger run_comments_notify after insert on public.run_comments
  for each row execute function public.run_social_notify();
drop trigger if exists run_kudos_notify on public.run_kudos;
create trigger run_kudos_notify after insert on public.run_kudos
  for each row execute function public.run_social_notify();

-- add_run_comment gravava o aviso no sino por conta própria: agora é o gatilho.
-- Só esse trecho sai; o resto da função continua como está no banco.
do $$
declare
  def text := pg_get_functiondef('public.add_run_comment(uuid, text)'::regprocedure);
  novo text;
begin
  novo := regexp_replace(def, '\s*if r\.user_id <> uid then\s+insert into public\.user_notifications.*?end if;', '');
  if novo <> def then execute novo; end if;
  if position('user_notifications' in novo) > 0 then
    raise exception 'add_run_comment ainda grava o aviso: revise a migration';
  end if;
end;
$$;
