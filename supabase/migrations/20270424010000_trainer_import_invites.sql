-- Importação de alunos por planilha (Q6, Modo Personal): o personal sobe uma lista
-- (nome, e-mail) e o EAFIT gera CONVITES pendentes. Nenhuma conta é criada e nenhum
-- vínculo nasce aqui: o aluno recebe um e-mail com o link do personal
-- (?personal=CODIGO), cria a conta ou entra e autoriza o vínculo no app, como no
-- convite por link já existente (link_trainer_invite). Quem não aceita nada recebe
-- nada além do e-mail, e o convite some em 30 dias.
--
-- Papéis (LGPD): o personal é o controlador da lista que importa; o EAFIT é
-- operador do envio. O aceite do personal (aviso de responsabilidade) fica
-- registrado em trainer_invite_batches. Dados guardados: nome e e-mail só até o
-- envio (o e-mail é apagado ao enviar; fica o hash sha256 para duplicidade e
-- descadastro). Nada de saúde, telefone ou observação entra.
--
-- Segurança:
--   * Tabelas com RLS ligado e SEM policies: só as funções security definer
--     (search_path fixo) leem e escrevem; o front nunca toca nas tabelas.
--   * Só personal aprovado (linha em trainers), com e-mail confirmado e sem
--     denúncias recentes ("não conheço") importa.
--   * Limites: 200 linhas por arquivo, 100 convites novos por 24 h, 300 abertos.
--   * O envio é feito por send-trainer-invites (cron + service role), nunca pelo
--     navegador: o e-mail sai do banco, não de dado enviado no momento do envio.
--   * Lista de bloqueio global (trainer_invite_optouts, só hash): quem pediu para
--     não receber convites não recebe de nenhum personal.
--
-- Aplicar DEPOIS de implantar as Edge Functions send-trainer-invites (cron, com
-- --no-verify-jwt) e trainer-invite-optout (público, com --no-verify-jwt).
-- Pra desligar o envio: select cron.unschedule('send-trainer-invites');
-- Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.trainer_invite_batches (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references auth.users(id) on delete cascade,
  consent_version text not null,
  consent_at timestamptz not null default now(),
  rows_received int not null default 0,
  rows_queued int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists trainer_invite_batches_trainer_idx on public.trainer_invite_batches (trainer_id, created_at);
alter table public.trainer_invite_batches enable row level security;
revoke all on public.trainer_invite_batches from anon, authenticated;

create table if not exists public.trainer_invites (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid references public.trainer_invite_batches(id) on delete set null,
  -- Apagado ao enviar, cancelar, recusar ou expirar.
  email text,
  -- Dica para a lista do personal ("m***@gmail.com"), sem expor o endereço inteiro depois do envio.
  email_hint text not null,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  name text,
  lang text not null default 'pt' check (lang in ('pt', 'en')),
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'accepted', 'opted_out', 'cancelled', 'skipped', 'failed', 'expired')),
  attempts smallint not null default 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Um convite aberto por personal e e-mail.
create unique index if not exists trainer_invites_one_open
  on public.trainer_invites (trainer_id, email_hash) where status in ('queued', 'sending', 'sent');
create index if not exists trainer_invites_trainer_idx on public.trainer_invites (trainer_id, created_at desc);
create index if not exists trainer_invites_queue_idx on public.trainer_invites (created_at) where status in ('queued', 'sending');
create index if not exists trainer_invites_hash_idx on public.trainer_invites (email_hash);
alter table public.trainer_invites enable row level security;
revoke all on public.trainer_invites from anon, authenticated;

-- Quem pediu para não receber convites (só hash; mantida para sempre: é o que
-- garante o descadastro). source 'unknown' = "não conheço esse personal"; conta
-- como denúncia contra trainer_id.
create table if not exists public.trainer_invite_optouts (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  source text not null default 'optout' check (source in ('optout', 'unknown')),
  trainer_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists trainer_invite_optouts_reports_idx on public.trainer_invite_optouts (trainer_id, created_at) where source = 'unknown';
alter table public.trainer_invite_optouts enable row level security;
revoke all on public.trainer_invite_optouts from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Regras de linha (a lógica espelhada no front: ver fixture e testes de paridade)
-- ---------------------------------------------------------------------------
-- Limites e versão do aviso, num lugar só.
create or replace function public.trainer_import_config()
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'max_rows', 200,           -- linhas por arquivo
    'daily', 100,              -- convites novos por personal em 24 h
    'open_max', 300,           -- convites abertos ao mesmo tempo
    'expires_days', 30,
    'report_block', 3,         -- "não conheço" em 30 dias que bloqueia a importação
    'consent_version', 'v1'
  );
$$;

-- E-mail em minúsculas e sem espaços nas pontas; null se inválido (só ASCII).
create or replace function public.trainer_invite_clean_email(p_email text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when e ~ '^[a-z0-9_]([a-z0-9._%+-]{0,62}[a-z0-9_])?@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$'
         and length(e) <= 254 and e not like '%..%'
    then e end
  from (select lower(btrim(coalesce(p_email, ''))) as e) q;
$$;

-- Nome seguro: sem controle, aspas, símbolos de fórmula de planilha (= + - @),
-- barras, dois-pontos, ponto (evita endereço/link no nome), no máximo 60
-- caracteres. Vazio vira null.
create or replace function public.trainer_invite_clean_name(p_name text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(btrim(left(regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(left(coalesce(p_name, ''), 200), '[[:cntrl:]]|\.', ' ', 'g'),
        '[<>"`\\{}|=@;:/\[\]()$%&*#!?~^+]', '', 'g'),
      '\s+', ' ', 'g'),
    '^[-'' ]+', ''), 60)), '');
$$;

create or replace function public.trainer_invite_hash(p_clean_email text)
returns text
language sql
immutable
set search_path = public
as $$
  select encode(sha256(convert_to(p_clean_email, 'utf8')), 'hex');
$$;

-- Primeiro nome de exibição do personal para o e-mail de convite.
create or replace function public.trainer_invite_display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public, auth
as $$
  select coalesce(public.trainer_invite_clean_name(
           coalesce(nullif(btrim(u.raw_user_meta_data->>'nome'), ''), nullif(btrim(u.raw_user_meta_data->>'apelido'), ''))),
         'Seu personal')
  from auth.users u where u.id = p_user;
$$;

-- ---------------------------------------------------------------------------
-- 3. Avaliação das linhas (interna: preview e confirmação usam a mesma)
-- ---------------------------------------------------------------------------
create or replace function public.trainer_import_evaluate(p_trainer uuid, p_rows jsonb, p_remaining int)
returns table (ev_line int, ev_name text, ev_email text, ev_hash text, ev_status text, ev_unavailable boolean)
language sql
stable
security definer
set search_path = public, auth
as $$
  with raw as (
    select x.ord::int as ord,
           case when (x.e->>'line') ~ '^\d{1,7}$' then (x.e->>'line')::int else x.ord::int end as line,
           public.trainer_invite_clean_name(x.e->>'name') as name,
           public.trainer_invite_clean_email(left(coalesce(x.e->>'email', ''), 320)) as email
    from jsonb_array_elements(p_rows) with ordinality as x(e, ord)
  ),
  base as (
    select r.*,
           case when r.email is null then null else public.trainer_invite_hash(r.email) end as hash,
           case when r.email is null then 0 else row_number() over (partition by r.email order by r.ord) end as dup_n
    from raw r
  ),
  st as (
    select b.*,
      case
        when b.email is null
          or b.email = (select lower(u.email) from auth.users u where u.id = p_trainer) then 'invalid_email'
        when b.dup_n > 1 then 'duplicate_in_file'
        when exists (select 1 from public.trainer_clients c join auth.users u on u.id = c.client_id
                     where c.trainer_id = p_trainer and c.status = 'active' and u.email = b.email) then 'already_client'
        when exists (select 1 from public.trainer_invites i
                     where i.trainer_id = p_trainer and i.email_hash = b.hash
                       and i.status in ('queued', 'sending', 'sent') and i.expires_at > now()) then 'already_invited'
        else 'ok'
      end as status,
      -- Descadastrado ou já com outro personal: nunca aparece por linha (evita
      -- que o personal use a importação para descobrir quem tem conta ou
      -- quem se descadastrou); a confirmação só soma "não enviados".
      (b.hash is not null and (
         exists (select 1 from public.trainer_invite_optouts o where o.email_hash = b.hash)
         or exists (select 1 from public.trainer_clients c join auth.users u on u.id = c.client_id
                    where c.status = 'active' and c.trainer_id <> p_trainer and u.email = b.email)
       )) as unavailable
    from base b
  ),
  num as (
    select s.*, case when s.status = 'ok' then row_number() over (partition by (s.status = 'ok') order by s.ord) end as ok_n
    from st s
  )
  select n.line, n.name, n.email, n.hash,
         case when n.status = 'ok' and n.ok_n > greatest(p_remaining, 0) then 'over_limit' else n.status end,
         coalesce(n.unavailable, false)
  from num n
  order by n.ord;
$$;

-- Porta de entrada comum: personal aprovado, e-mail confirmado, sem denúncias.
create or replace function public.trainer_import_guard()
returns uuid
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
  cfg jsonb := public.trainer_import_config();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.trainers t where t.user_id = uid) then raise exception 'not_authorized'; end if;
  if not exists (select 1 from auth.users u where u.id = uid and u.email_confirmed_at is not null) then
    raise exception 'email_not_confirmed';
  end if;
  if (select count(*) from public.trainer_invite_optouts o
      where o.trainer_id = uid and o.source = 'unknown' and o.created_at > now() - interval '30 days')
     >= (cfg->>'report_block')::int then
    raise exception 'import_blocked';
  end if;
  return uid;
end;
$$;

-- Quantos convites o personal ainda pode criar agora.
create or replace function public.trainer_import_remaining(p_trainer uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, least(
    (public.trainer_import_config()->>'daily')::int
      - (select count(*) from public.trainer_invites i where i.trainer_id = p_trainer and i.created_at > now() - interval '24 hours'),
    (public.trainer_import_config()->>'open_max')::int
      - (select count(*) from public.trainer_invites i
         where i.trainer_id = p_trainer and i.status in ('queued', 'sending', 'sent') and i.expires_at > now())
  ))::int;
$$;

-- ---------------------------------------------------------------------------
-- 4. RPCs do personal
-- ---------------------------------------------------------------------------
-- Limites e saldo (a tela mostra "você ainda pode convidar N hoje").
create or replace function public.trainer_import_limits()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := public.trainer_import_guard();
begin
  return public.trainer_import_config() || jsonb_build_object('remaining', public.trainer_import_remaining(uid));
end;
$$;

-- Pré-visualização: não grava nada. p_rows = [{"line":2,"name":"...","email":"..."}].
create or replace function public.trainer_import_preview(p_rows jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := public.trainer_import_guard();
  cfg jsonb := public.trainer_import_config();
  v_remaining int := public.trainer_import_remaining(uid);
  v_rows jsonb;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'empty'; end if;
  if jsonb_array_length(p_rows) > (cfg->>'max_rows')::int then raise exception 'too_many_rows'; end if;

  select coalesce(jsonb_agg(jsonb_build_object('line', e.ev_line, 'name', e.ev_name, 'email', e.ev_email, 'status', e.ev_status)), '[]'::jsonb)
    into v_rows
  from public.trainer_import_evaluate(uid, p_rows, v_remaining) e;

  return jsonb_build_object(
    'limits', cfg || jsonb_build_object('remaining', v_remaining),
    'summary', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                from (select r->>'status' as status, count(*) as n from jsonb_array_elements(v_rows) r group by 1) s),
    'rows', v_rows
  );
end;
$$;

-- Confirmação: grava o aceite do personal e enfileira os convites válidos. O envio
-- é feito depois por send-trainer-invites. Tudo ou nada: acima do saldo, recusa.
create or replace function public.trainer_import_confirm(p_rows jsonb, p_consent_version text, p_lang text default 'pt')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := public.trainer_import_guard();
  cfg jsonb := public.trainer_import_config();
  v_remaining int;
  v_eval jsonb;
  v_batch uuid;
  v_queued int;
  v_ok int;
  v_policy int;
begin
  perform pg_advisory_xact_lock(hashtextextended('trainer_import:' || uid::text, 0));

  if p_consent_version is distinct from cfg->>'consent_version' then raise exception 'consent_required'; end if;
  if p_lang not in ('pt', 'en') then raise exception 'invalid_lang'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'empty'; end if;
  if jsonb_array_length(p_rows) > (cfg->>'max_rows')::int then raise exception 'too_many_rows'; end if;

  -- Convites antigos já vencidos saem do caminho (libera a trava de duplicidade).
  update public.trainer_invites
     set status = 'expired', email = null, updated_at = now()
   where trainer_id = uid and status in ('queued', 'sending', 'sent') and expires_at <= now();

  v_remaining := public.trainer_import_remaining(uid);
  select coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) into v_eval
  from public.trainer_import_evaluate(uid, p_rows, v_remaining) e;

  if exists (select 1 from jsonb_to_recordset(v_eval) as r(ev_status text) where r.ev_status = 'over_limit') then
    raise exception 'rate_limited';
  end if;

  insert into public.trainer_invite_batches (trainer_id, consent_version, rows_received)
  values (uid, p_consent_version, jsonb_array_length(p_rows))
  returning id into v_batch;

  insert into public.trainer_invites (trainer_id, batch_id, email, email_hint, email_hash, name, lang)
  select uid, v_batch, r.ev_email,
         left(split_part(r.ev_email, '@', 1), 1) || '***@' || split_part(r.ev_email, '@', 2),
         r.ev_hash, r.ev_name, p_lang
  from jsonb_to_recordset(v_eval) as r(ev_line int, ev_name text, ev_email text, ev_hash text, ev_status text, ev_unavailable boolean)
  where r.ev_status = 'ok' and not r.ev_unavailable
  on conflict do nothing;
  get diagnostics v_queued = row_count;

  select count(*) filter (where r.ev_status = 'ok'),
         count(*) filter (where r.ev_status = 'ok' and r.ev_unavailable)
    into v_ok, v_policy
  from jsonb_to_recordset(v_eval) as r(ev_status text, ev_unavailable boolean);

  update public.trainer_invite_batches set rows_queued = v_queued where id = v_batch;

  return jsonb_build_object(
    'batch_id', v_batch,
    'queued', v_queued,
    -- não enviados por regra de privacidade/duplicidade, sem dizer qual
    'not_sent', v_policy + greatest(0, (v_ok - v_policy) - v_queued),
    'skipped', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                from (select r.ev_status as status, count(*) as n
                      from jsonb_to_recordset(v_eval) as r(ev_status text)
                      where r.ev_status <> 'ok' group by 1) s)
  );
end;
$$;

-- Convites do personal (mais recentes primeiro), sem e-mail inteiro.
create or replace function public.trainer_import_list(p_limit int default 300)
returns table (iv_id uuid, iv_name text, iv_hint text, iv_status text, iv_created timestamptz, iv_sent timestamptz, iv_expires timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := public.trainer_import_guard();
begin
  return query
    select i.id, i.name, i.email_hint,
           case when i.status in ('queued', 'sending', 'sent') and i.expires_at <= now() then 'expired' else i.status end,
           i.created_at, i.sent_at, i.expires_at
    from public.trainer_invites i
    where i.trainer_id = uid
    order by i.created_at desc
    limit least(greatest(coalesce(p_limit, 300), 1), 500);
end;
$$;

-- Cancela convites ainda abertos do próprio personal (e apaga o e-mail guardado).
create or replace function public.trainer_import_cancel(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := public.trainer_import_guard();
  n int;
begin
  update public.trainer_invites
     set status = 'cancelled', email = null, updated_at = now()
   where trainer_id = uid and id = any(coalesce(p_ids, '{}')) and status in ('queued', 'sending', 'sent');
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Aceite: quando o aluno autoriza o vínculo, o convite vira 'accepted'
-- ---------------------------------------------------------------------------
create or replace function public.trainer_invite_mark_accepted()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_hash text;
begin
  if new.status <> 'active' then return new; end if;
  select public.trainer_invite_hash(lower(u.email)) into v_hash from auth.users u where u.id = new.client_id and u.email is not null;
  if v_hash is not null then
    update public.trainer_invites
       set status = 'accepted', email = null, updated_at = now()
     where trainer_id = new.trainer_id and email_hash = v_hash and status in ('queued', 'sending', 'sent');
  end if;
  return new;
exception when others then
  -- O aceite de convite nunca pode impedir o vínculo.
  return new;
end;
$$;
revoke execute on function public.trainer_invite_mark_accepted() from public, anon, authenticated;

drop trigger if exists trainer_invite_mark_accepted on public.trainer_clients;
create trigger trainer_invite_mark_accepted
  after insert or update of status on public.trainer_clients
  for each row execute function public.trainer_invite_mark_accepted();

-- ---------------------------------------------------------------------------
-- 6. Funções do servidor (service role): fila de envio, descadastro, retenção
-- ---------------------------------------------------------------------------
-- Reserva até p_limit convites para enviar agora, respeitando o teto diário de
-- envios (p_daily_cap). Antes, limpa o que não deve sair: vencido, personal
-- removido, descadastrado ou aluno já vinculado a um personal.
create or replace function public.ops_claim_trainer_invites(p_limit int, p_daily_cap int)
returns table (iv_id uuid, iv_email text, iv_name text, iv_lang text, iv_hash text, iv_trainer_name text, iv_code text)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_room int;
begin
  update public.trainer_invites set status = 'queued', claimed_at = null
   where status = 'sending' and claimed_at < now() - interval '15 minutes';

  update public.trainer_invites set status = 'expired', email = null, updated_at = now()
   where status in ('queued', 'sending', 'sent') and expires_at <= now();

  update public.trainer_invites i set status = 'cancelled', email = null, updated_at = now()
   where i.status = 'queued' and not exists (select 1 from public.trainers t where t.user_id = i.trainer_id);

  update public.trainer_invites i set status = 'skipped', email = null, updated_at = now()
   where i.status = 'queued'
     and (exists (select 1 from public.trainer_invite_optouts o where o.email_hash = i.email_hash)
          or exists (select 1 from public.trainer_clients c join auth.users u on u.id = c.client_id
                     where c.status = 'active' and u.email = i.email));

  select greatest(0, least(coalesce(p_limit, 0), coalesce(p_daily_cap, 0)
           - (select count(*) from public.trainer_invites s
              where s.sent_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
                 or s.status = 'sending')))
    into v_room;

  return query
    with picked as (
      select i.id from public.trainer_invites i
      where i.status = 'queued' and i.email is not null
      order by i.created_at
      limit v_room
      for update skip locked
    ), upd as (
      update public.trainer_invites i
         set status = 'sending', claimed_at = now(), attempts = i.attempts + 1, updated_at = now()
        from picked p where i.id = p.id
      returning i.id, i.trainer_id, i.email, i.name, i.lang, i.email_hash
    )
    select u.id, u.email, u.name, u.lang, u.email_hash,
           public.trainer_invite_display_name(u.trainer_id), t.code
    from upd u join public.trainers t on t.user_id = u.trainer_id;
end;
$$;

create or replace function public.ops_finish_trainer_invites(p_sent uuid[], p_failed uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.trainer_invites
     set status = 'sent', sent_at = now(), email = null, claimed_at = null, updated_at = now()
   where id = any(coalesce(p_sent, '{}')) and status = 'sending';

  -- Falhou: tenta de novo no próximo ciclo, até 3 vezes.
  update public.trainer_invites
     set status = case when attempts >= 3 then 'failed' else 'queued' end,
         email = case when attempts >= 3 then null else email end,
         claimed_at = null, updated_at = now()
   where id = any(coalesce(p_failed, '{}')) and status = 'sending';
end;
$$;

-- Descadastro (link do e-mail, sem login). reason 'unknown' = "não conheço":
-- conta como denúncia contra o personal do convite mais recente.
create or replace function public.ops_trainer_invite_optout(p_hash text, p_reason text default 'optout')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source text := case when p_reason = 'unknown' then 'unknown' else 'optout' end;
  v_trainer uuid;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_hash'; end if;

  select i.trainer_id into v_trainer from public.trainer_invites i
   where i.email_hash = p_hash order by i.created_at desc limit 1;

  insert into public.trainer_invite_optouts (email_hash, source, trainer_id)
  values (p_hash, v_source, case when v_source = 'unknown' then v_trainer end)
  on conflict (email_hash) do update
    set source = case when excluded.source = 'unknown' then 'unknown' else public.trainer_invite_optouts.source end,
        trainer_id = coalesce(excluded.trainer_id, public.trainer_invite_optouts.trainer_id);

  update public.trainer_invites
     set status = 'opted_out', email = null, updated_at = now()
   where email_hash = p_hash and status in ('queued', 'sending', 'sent');
end;
$$;

-- Retenção (LGPD): convite não aceito some ao vencer (30 dias); os demais
-- estados somem 30 dias depois da última mudança; os lotes (só contagem e aceite
-- do personal) ficam 12 meses. A lista de descadastro não é apagada.
create or replace function public.ops_purge_trainer_invites()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
  m integer;
begin
  delete from public.trainer_invites
   where (status in ('queued', 'sending', 'sent', 'expired') and expires_at < now())
      or (status in ('accepted', 'opted_out', 'cancelled', 'skipped', 'failed') and updated_at < now() - interval '30 days');
  get diagnostics n = row_count;
  delete from public.trainer_invite_batches where created_at < now() - interval '12 months';
  get diagnostics m = row_count;
  return n + m;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.trainer_import_config() from public, anon;
revoke execute on function public.trainer_invite_clean_email(text) from public, anon, authenticated;
revoke execute on function public.trainer_invite_clean_name(text) from public, anon, authenticated;
revoke execute on function public.trainer_invite_hash(text) from public, anon, authenticated;
revoke execute on function public.trainer_invite_display_name(uuid) from public, anon, authenticated;
revoke execute on function public.trainer_import_evaluate(uuid, jsonb, int) from public, anon, authenticated;
revoke execute on function public.trainer_import_guard() from public, anon, authenticated;
revoke execute on function public.trainer_import_remaining(uuid) from public, anon, authenticated;

revoke execute on function public.trainer_import_limits() from public, anon;
revoke execute on function public.trainer_import_preview(jsonb) from public, anon;
revoke execute on function public.trainer_import_confirm(jsonb, text, text) from public, anon;
revoke execute on function public.trainer_import_list(int) from public, anon;
revoke execute on function public.trainer_import_cancel(uuid[]) from public, anon;
grant execute on function public.trainer_import_limits() to authenticated;
grant execute on function public.trainer_import_preview(jsonb) to authenticated;
grant execute on function public.trainer_import_confirm(jsonb, text, text) to authenticated;
grant execute on function public.trainer_import_list(int) to authenticated;
grant execute on function public.trainer_import_cancel(uuid[]) to authenticated;

revoke execute on function public.ops_claim_trainer_invites(int, int) from public, anon, authenticated;
revoke execute on function public.ops_finish_trainer_invites(uuid[], uuid[]) from public, anon, authenticated;
revoke execute on function public.ops_trainer_invite_optout(text, text) from public, anon, authenticated;
revoke execute on function public.ops_purge_trainer_invites() from public, anon, authenticated;
grant execute on function public.ops_claim_trainer_invites(int, int) to service_role;
grant execute on function public.ops_finish_trainer_invites(uuid[], uuid[]) to service_role;
grant execute on function public.ops_trainer_invite_optout(text, text) to service_role;
grant execute on function public.ops_purge_trainer_invites() to service_role;

-- ---------------------------------------------------------------------------
-- 8. Agendamentos
-- ---------------------------------------------------------------------------
-- Envio a cada 10 min (a função só envia entre 8h e 20h de Brasília).
select cron.schedule(
  'send-trainer-invites',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://btzdetvoneyhzthsmdrp.supabase.co/functions/v1/send-trainer-invites',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    )
  );
  $$
);

-- Retenção: todo dia às 05:50 UTC.
-- Pra desligar: select cron.unschedule('purge-trainer-invites-daily');
select cron.schedule('purge-trainer-invites-daily', '50 5 * * *', $$ select public.ops_purge_trainer_invites(); $$);
