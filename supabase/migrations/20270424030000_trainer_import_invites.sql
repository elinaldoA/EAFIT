-- Importação de alunos por planilha (Q6, Modo Personal): o personal sobe uma lista
-- (nome, e-mail) e o EAFIT gera CONVITES pendentes. Nenhuma conta é criada e nenhum
-- vínculo nasce aqui: o aluno recebe um e-mail com o link do personal
-- (?personal=CODIGO), cria a conta ou entra e autoriza o vínculo no app, como no
-- convite por link já existente (link_trainer_invite). Quem não aceita nada recebe
-- nada além do e-mail, e o convite vence em 30 dias.
--
-- Papéis (LGPD): o personal é o controlador da lista que importa; o EAFIT é
-- controlador conjunto do que decide por conta própria (texto e envio do e-mail em
-- nome do EAFIT, lista de descadastro, denúncias e bloqueio). Base do envio:
-- legítimo interesse (art. 7º, IX). O aceite do personal (v2) fica registrado em
-- trainer_invite_batches. Nada de saúde, telefone ou observação entra.
--
-- Retenção:
--   * E-mail do aluno: apagado ao enviar, cancelar, falhar, vencer, aceitar ou
--     descadastrar. Fica o HMAC dele (segredo no Vault) e a dica "m***@dominio".
--   * Nome do aluno: guardado até o convite vencer (30 dias) em tudo que aparece
--     como enviado, inclusive o que não saiu (descadastrado etc.); apagado em
--     cancelado, falhou e venceu.
--   * Linha do convite: pendente, enviado, aceito ou vencido sai no vencimento (30
--     dias da criação); cancelado e falhou, 30 dias depois da última mudança.
--   * Registro de tentativas (só HMAC) e denúncias: apagados depois de 30 dias.
--     Lotes (contagem e aceite): 12 meses.
--   * Lista de descadastro (só HMAC): permanente.
--
-- Privacidade do convite "suprimido" (descadastrado, aluno de outro personal,
-- repetido ou acima do teto por destinatário): o personal NÃO pode distinguir de
-- um convite normal. Por isso não há status próprio: a linha passa pela mesma fila,
-- consome o mesmo saldo e vira 'sent' como as outras; só o e-mail não sai.
--
-- Segurança:
--   * Tabelas com RLS ligado e SEM policies: só as funções security definer
--     (search_path fixo) leem e escrevem; o front nunca toca nas tabelas.
--   * Só personal aprovado (linha em trainers), com e-mail confirmado e não banido
--     importa; três "não conheço" em 30 dias bloqueiam a importação.
--   * Limites: 200 linhas por arquivo, 20 convites novos por personal em 24 h, 300
--     abertos, 2 e-mails por destinatário em 30 dias e 50 envios por dia no total
--     (INVITE_DAILY_SEND_CAP em _shared/trainerInvites.ts).
--   * No máximo um envio por convite quando o resultado é desconhecido.
--   * O envio é feito por send-trainer-invites (cron + service role), nunca pelo
--     navegador: o e-mail sai do banco, não de dado enviado no momento do envio.
--
-- ORDEM SEGURA DE DEPLOY (Actions > Supabase, campo "functions", que NUNCA pode
-- ficar vazio nesta implantação: vazio implanta todas):
--   0. Criar o segredo INVITE_OPTOUT_SECRET nas Edge Functions (valor aleatório
--      longo). Sem ele nada é enviado.
--   1. Implantar SÓ trainer-invite-optout.
--   2. Aplicar esta migration.
--   3. Implantar delete-account e admin-users (usam trainer_invites e
--      ops_forget_trainer_invites: antes da migration a exclusão de conta quebra).
--   4. Publicar o front (tela de importação e de descadastro) e a política de
--      privacidade e os termos atualizados.
--   5. Por último, implantar send-trainer-invites, que libera o envio. Até lá o
--      cron recebe 404 e os convites só esperam na fila.
--
-- O segredo do HMAC (Vault, 'trainer_invite_pepper') é criado aqui. NUNCA trocar:
-- a lista de descadastro deixaria de valer.
-- Pra desligar o envio: select cron.unschedule('send-trainer-invites');
-- Idempotente.

create extension if not exists pgcrypto with schema extensions;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'trainer_invite_pepper',
                           'Chave do HMAC dos e-mails de convite de personal (nunca trocar)')
where not exists (select 1 from vault.secrets where name = 'trainer_invite_pepper');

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
  email text,
  -- Dica para a lista do personal ("m***@gmail.com"), sem expor o endereço inteiro depois do envio.
  email_hint text not null,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  name text,
  lang text not null default 'pt' check (lang in ('pt', 'en')),
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'accepted', 'cancelled', 'failed', 'expired')),
  -- Interno: o e-mail não sai. Nunca vai para o personal.
  suppressed boolean not null default false,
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

-- Uma linha por convite que entrou em envio. Sobrevive a cancelamento, limpeza e
-- exclusão de conta: é o que sustenta a carência por (personal, e-mail), o teto
-- por destinatário e o teto diário. delivered = e-mail saiu (ou pode ter saído).
create table if not exists public.trainer_invite_sends (
  invite_id uuid primary key,
  trainer_id uuid references auth.users(id) on delete set null,
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  delivered boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists trainer_invite_sends_hash_idx on public.trainer_invite_sends (email_hash, created_at);
create index if not exists trainer_invite_sends_day_idx on public.trainer_invite_sends (created_at);
alter table public.trainer_invite_sends enable row level security;
revoke all on public.trainer_invite_sends from anon, authenticated;

-- Quem pediu para não receber convites (só HMAC; mantida para sempre: é o que
-- garante o descadastro). source 'unknown' = "não conheço esse personal".
create table if not exists public.trainer_invite_optouts (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  source text not null default 'optout' check (source in ('optout', 'unknown')),
  created_at timestamptz not null default now()
);
alter table public.trainer_invite_optouts enable row level security;
revoke all on public.trainer_invite_optouts from anon, authenticated;

-- Denúncias ("não conheço"), uma por (e-mail, personal) e nunca sobrescrita.
create table if not exists public.trainer_invite_reports (
  id uuid primary key default gen_random_uuid(),
  email_hash text not null check (email_hash ~ '^[0-9a-f]{64}$'),
  trainer_id uuid references auth.users(id) on delete set null,
  reported_at timestamptz not null default now(),
  unique (email_hash, trainer_id)
);
create index if not exists trainer_invite_reports_trainer_idx on public.trainer_invite_reports (trainer_id, reported_at);
alter table public.trainer_invite_reports enable row level security;
revoke all on public.trainer_invite_reports from anon, authenticated;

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
    'daily', 20,               -- convites novos por personal em 24 h
    'open_max', 300,           -- convites abertos ao mesmo tempo
    'expires_days', 30,
    'cooldown_days', 30,       -- mesmo personal e e-mail: não repetir
    'recipient_max', 2,        -- e-mails por destinatário em 30 dias, somando todos
    'report_block', 3,         -- "não conheço" em 30 dias que bloqueia a importação
    'fail_pause', 5,           -- falhas em 24 h que pausam a fila do personal
    'consent_version', 'v2'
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

-- Forma canônica, só para comparar e calcular o HMAC (o envio usa o endereço
-- informado): sem "+etiqueta"; no Gmail, também sem pontos.
create or replace function public.trainer_invite_canonical_email(p_email text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when d in ('gmail.com', 'googlemail.com') then replace(l, '.', '') || '@gmail.com'
    else l || '@' || d
  end
  from (
    select split_part(split_part(lower(p_email), '@', 1), '+', 1) as l, split_part(lower(p_email), '@', 2) as d
    where p_email is not null
  ) q;
$$;

-- Nome seguro (mesma regra em sanitizeInviteName e no front): primeiros 200
-- caracteres, NFC, tudo que não for letra, marca de acento, espaço, apóstrofo ou
-- hífen vira espaço, espaços colapsados, pontas aparadas, corte em 40 e apara de
-- novo. Sem dígitos. Vazio vira null. As faixas são \p{L} e \p{M} do Unicode 17
-- (o regex do Postgres não tem \p{..}).
create or replace function public.trainer_invite_clean_name(p_name text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(btrim(left(btrim(regexp_replace(regexp_replace(
    normalize(left(coalesce(p_name, ''), 200), NFC),
    '[^'
    '\u0041-\u005A\u0061-\u007A\u00AA\u00B5\u00BA\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02C1\u02C6-\u02D1\u02E0-\u02E4'
    '\u02EC\u02EE\u0300-\u0374\u0376-\u0377\u037A-\u037D\u037F\u0386\u0388-\u038A\u038C\u038E-\u03A1\u03A3-\u03F5'
    '\u03F7-\u0481\u0483-\u052F\u0531-\u0556\u0559\u0560-\u0588\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7'
    '\u05D0-\u05EA\u05EF-\u05F2\u0610-\u061A\u0620-\u065F\u066E-\u06D3\u06D5-\u06DC\u06DF-\u06E8\u06EA-\u06EF'
    '\u06FA-\u06FC\u06FF\u0710-\u074A\u074D-\u07B1\u07CA-\u07F5\u07FA\u07FD\u0800-\u082D\u0840-\u085B\u0860-\u086A'
    '\u0870-\u0887\u0889-\u088F\u0897-\u08E1\u08E3-\u0963\u0971-\u0983\u0985-\u098C\u098F-\u0990\u0993-\u09A8'
    '\u09AA-\u09B0\u09B2\u09B6-\u09B9\u09BC-\u09C4\u09C7-\u09C8\u09CB-\u09CE\u09D7\u09DC-\u09DD\u09DF-\u09E3'
    '\u09F0-\u09F1\u09FC\u09FE\u0A01-\u0A03\u0A05-\u0A0A\u0A0F-\u0A10\u0A13-\u0A28\u0A2A-\u0A30\u0A32-\u0A33'
    '\u0A35-\u0A36\u0A38-\u0A39\u0A3C\u0A3E-\u0A42\u0A47-\u0A48\u0A4B-\u0A4D\u0A51\u0A59-\u0A5C\u0A5E\u0A70-\u0A75'
    '\u0A81-\u0A83\u0A85-\u0A8D\u0A8F-\u0A91\u0A93-\u0AA8\u0AAA-\u0AB0\u0AB2-\u0AB3\u0AB5-\u0AB9\u0ABC-\u0AC5'
    '\u0AC7-\u0AC9\u0ACB-\u0ACD\u0AD0\u0AE0-\u0AE3\u0AF9-\u0AFF\u0B01-\u0B03\u0B05-\u0B0C\u0B0F-\u0B10\u0B13-\u0B28'
    '\u0B2A-\u0B30\u0B32-\u0B33\u0B35-\u0B39\u0B3C-\u0B44\u0B47-\u0B48\u0B4B-\u0B4D\u0B55-\u0B57\u0B5C-\u0B5D'
    '\u0B5F-\u0B63\u0B71\u0B82-\u0B83\u0B85-\u0B8A\u0B8E-\u0B90\u0B92-\u0B95\u0B99-\u0B9A\u0B9C\u0B9E-\u0B9F'
    '\u0BA3-\u0BA4\u0BA8-\u0BAA\u0BAE-\u0BB9\u0BBE-\u0BC2\u0BC6-\u0BC8\u0BCA-\u0BCD\u0BD0\u0BD7\u0C00-\u0C0C'
    '\u0C0E-\u0C10\u0C12-\u0C28\u0C2A-\u0C39\u0C3C-\u0C44\u0C46-\u0C48\u0C4A-\u0C4D\u0C55-\u0C56\u0C58-\u0C5A'
    '\u0C5C-\u0C5D\u0C60-\u0C63\u0C80-\u0C83\u0C85-\u0C8C\u0C8E-\u0C90\u0C92-\u0CA8\u0CAA-\u0CB3\u0CB5-\u0CB9'
    '\u0CBC-\u0CC4\u0CC6-\u0CC8\u0CCA-\u0CCD\u0CD5-\u0CD6\u0CDC-\u0CDE\u0CE0-\u0CE3\u0CF1-\u0CF3\u0D00-\u0D0C'
    '\u0D0E-\u0D10\u0D12-\u0D44\u0D46-\u0D48\u0D4A-\u0D4E\u0D54-\u0D57\u0D5F-\u0D63\u0D7A-\u0D7F\u0D81-\u0D83'
    '\u0D85-\u0D96\u0D9A-\u0DB1\u0DB3-\u0DBB\u0DBD\u0DC0-\u0DC6\u0DCA\u0DCF-\u0DD4\u0DD6\u0DD8-\u0DDF\u0DF2-\u0DF3'
    '\u0E01-\u0E3A\u0E40-\u0E4E\u0E81-\u0E82\u0E84\u0E86-\u0E8A\u0E8C-\u0EA3\u0EA5\u0EA7-\u0EBD\u0EC0-\u0EC4\u0EC6'
    '\u0EC8-\u0ECE\u0EDC-\u0EDF\u0F00\u0F18-\u0F19\u0F35\u0F37\u0F39\u0F3E-\u0F47\u0F49-\u0F6C\u0F71-\u0F84'
    '\u0F86-\u0F97\u0F99-\u0FBC\u0FC6\u1000-\u103F\u1050-\u108F\u109A-\u109D\u10A0-\u10C5\u10C7\u10CD\u10D0-\u10FA'
    '\u10FC-\u1248\u124A-\u124D\u1250-\u1256\u1258\u125A-\u125D\u1260-\u1288\u128A-\u128D\u1290-\u12B0\u12B2-\u12B5'
    '\u12B8-\u12BE\u12C0\u12C2-\u12C5\u12C8-\u12D6\u12D8-\u1310\u1312-\u1315\u1318-\u135A\u135D-\u135F\u1380-\u138F'
    '\u13A0-\u13F5\u13F8-\u13FD\u1401-\u166C\u166F-\u167F\u1681-\u169A\u16A0-\u16EA\u16F1-\u16F8\u1700-\u1715'
    '\u171F-\u1734\u1740-\u1753\u1760-\u176C\u176E-\u1770\u1772-\u1773\u1780-\u17D3\u17D7\u17DC-\u17DD\u180B-\u180D'
    '\u180F\u1820-\u1878\u1880-\u18AA\u18B0-\u18F5\u1900-\u191E\u1920-\u192B\u1930-\u193B\u1950-\u196D\u1970-\u1974'
    '\u1980-\u19AB\u19B0-\u19C9\u1A00-\u1A1B\u1A20-\u1A5E\u1A60-\u1A7C\u1A7F\u1AA7\u1AB0-\u1ADD\u1AE0-\u1AEB'
    '\u1B00-\u1B4C\u1B6B-\u1B73\u1B80-\u1BAF\u1BBA-\u1BF3\u1C00-\u1C37\u1C4D-\u1C4F\u1C5A-\u1C7D\u1C80-\u1C8A'
    '\u1C90-\u1CBA\u1CBD-\u1CBF\u1CD0-\u1CD2\u1CD4-\u1CFA\u1D00-\u1F15\u1F18-\u1F1D\u1F20-\u1F45\u1F48-\u1F4D'
    '\u1F50-\u1F57\u1F59\u1F5B\u1F5D\u1F5F-\u1F7D\u1F80-\u1FB4\u1FB6-\u1FBC\u1FBE\u1FC2-\u1FC4\u1FC6-\u1FCC'
    '\u1FD0-\u1FD3\u1FD6-\u1FDB\u1FE0-\u1FEC\u1FF2-\u1FF4\u1FF6-\u1FFC\u2071\u207F\u2090-\u209C\u20D0-\u20F0\u2102'
    '\u2107\u210A-\u2113\u2115\u2119-\u211D\u2124\u2126\u2128\u212A-\u212D\u212F-\u2139\u213C-\u213F\u2145-\u2149'
    '\u214E\u2183-\u2184\u2C00-\u2CE4\u2CEB-\u2CF3\u2D00-\u2D25\u2D27\u2D2D\u2D30-\u2D67\u2D6F\u2D7F-\u2D96'
    '\u2DA0-\u2DA6\u2DA8-\u2DAE\u2DB0-\u2DB6\u2DB8-\u2DBE\u2DC0-\u2DC6\u2DC8-\u2DCE\u2DD0-\u2DD6\u2DD8-\u2DDE'
    '\u2DE0-\u2DFF\u2E2F\u3005-\u3006\u302A-\u302F\u3031-\u3035\u303B-\u303C\u3041-\u3096\u3099-\u309A\u309D-\u309F'
    '\u30A1-\u30FA\u30FC-\u30FF\u3105-\u312F\u3131-\u318E\u31A0-\u31BF\u31F0-\u31FF\u3400-\u4DBF\u4E00-\uA48C'
    '\uA4D0-\uA4FD\uA500-\uA60C\uA610-\uA61F\uA62A-\uA62B\uA640-\uA672\uA674-\uA67D\uA67F-\uA6E5\uA6F0-\uA6F1'
    '\uA717-\uA71F\uA722-\uA788\uA78B-\uA7DC\uA7F1-\uA827\uA82C\uA840-\uA873\uA880-\uA8C5\uA8E0-\uA8F7\uA8FB'
    '\uA8FD-\uA8FF\uA90A-\uA92D\uA930-\uA953\uA960-\uA97C\uA980-\uA9C0\uA9CF\uA9E0-\uA9EF\uA9FA-\uA9FE\uAA00-\uAA36'
    '\uAA40-\uAA4D\uAA60-\uAA76\uAA7A-\uAAC2\uAADB-\uAADD\uAAE0-\uAAEF\uAAF2-\uAAF6\uAB01-\uAB06\uAB09-\uAB0E'
    '\uAB11-\uAB16\uAB20-\uAB26\uAB28-\uAB2E\uAB30-\uAB5A\uAB5C-\uAB69\uAB70-\uABEA\uABEC-\uABED\uAC00-\uD7A3'
    '\uD7B0-\uD7C6\uD7CB-\uD7FB\uF900-\uFA6D\uFA70-\uFAD9\uFB00-\uFB06\uFB13-\uFB17\uFB1D-\uFB28\uFB2A-\uFB36'
    '\uFB38-\uFB3C\uFB3E\uFB40-\uFB41\uFB43-\uFB44\uFB46-\uFBB1\uFBD3-\uFD3D\uFD50-\uFD8F\uFD92-\uFDC7\uFDF0-\uFDFB'
    '\uFE00-\uFE0F\uFE20-\uFE2F\uFE70-\uFE74\uFE76-\uFEFC\uFF21-\uFF3A\uFF41-\uFF5A\uFF66-\uFFBE\uFFC2-\uFFC7'
    '\uFFCA-\uFFCF\uFFD2-\uFFD7\uFFDA-\uFFDC\U00010000-\U0001000B\U0001000D-\U00010026\U00010028-\U0001003A'
    '\U0001003C-\U0001003D\U0001003F-\U0001004D\U00010050-\U0001005D\U00010080-\U000100FA\U000101FD'
    '\U00010280-\U0001029C\U000102A0-\U000102D0\U000102E0\U00010300-\U0001031F\U0001032D-\U00010340'
    '\U00010342-\U00010349\U00010350-\U0001037A\U00010380-\U0001039D\U000103A0-\U000103C3\U000103C8-\U000103CF'
    '\U00010400-\U0001049D\U000104B0-\U000104D3\U000104D8-\U000104FB\U00010500-\U00010527\U00010530-\U00010563'
    '\U00010570-\U0001057A\U0001057C-\U0001058A\U0001058C-\U00010592\U00010594-\U00010595\U00010597-\U000105A1'
    '\U000105A3-\U000105B1\U000105B3-\U000105B9\U000105BB-\U000105BC\U000105C0-\U000105F3\U00010600-\U00010736'
    '\U00010740-\U00010755\U00010760-\U00010767\U00010780-\U00010785\U00010787-\U000107B0\U000107B2-\U000107BA'
    '\U00010800-\U00010805\U00010808\U0001080A-\U00010835\U00010837-\U00010838\U0001083C\U0001083F-\U00010855'
    '\U00010860-\U00010876\U00010880-\U0001089E\U000108E0-\U000108F2\U000108F4-\U000108F5\U00010900-\U00010915'
    '\U00010920-\U00010939\U00010940-\U00010959\U00010980-\U000109B7\U000109BE-\U000109BF\U00010A00-\U00010A03'
    '\U00010A05-\U00010A06\U00010A0C-\U00010A13\U00010A15-\U00010A17\U00010A19-\U00010A35\U00010A38-\U00010A3A'
    '\U00010A3F\U00010A60-\U00010A7C\U00010A80-\U00010A9C\U00010AC0-\U00010AC7\U00010AC9-\U00010AE6'
    '\U00010B00-\U00010B35\U00010B40-\U00010B55\U00010B60-\U00010B72\U00010B80-\U00010B91\U00010C00-\U00010C48'
    '\U00010C80-\U00010CB2\U00010CC0-\U00010CF2\U00010D00-\U00010D27\U00010D4A-\U00010D65\U00010D69-\U00010D6D'
    '\U00010D6F-\U00010D85\U00010E80-\U00010EA9\U00010EAB-\U00010EAC\U00010EB0-\U00010EB1\U00010EC2-\U00010EC7'
    '\U00010EFA-\U00010F1C\U00010F27\U00010F30-\U00010F50\U00010F70-\U00010F85\U00010FB0-\U00010FC4'
    '\U00010FE0-\U00010FF6\U00011000-\U00011046\U00011070-\U00011075\U0001107F-\U000110BA\U000110C2'
    '\U000110D0-\U000110E8\U00011100-\U00011134\U00011144-\U00011147\U00011150-\U00011173\U00011176'
    '\U00011180-\U000111C4\U000111C9-\U000111CC\U000111CE-\U000111CF\U000111DA\U000111DC\U00011200-\U00011211'
    '\U00011213-\U00011237\U0001123E-\U00011241\U00011280-\U00011286\U00011288\U0001128A-\U0001128D'
    '\U0001128F-\U0001129D\U0001129F-\U000112A8\U000112B0-\U000112EA\U00011300-\U00011303\U00011305-\U0001130C'
    '\U0001130F-\U00011310\U00011313-\U00011328\U0001132A-\U00011330\U00011332-\U00011333\U00011335-\U00011339'
    '\U0001133B-\U00011344\U00011347-\U00011348\U0001134B-\U0001134D\U00011350\U00011357\U0001135D-\U00011363'
    '\U00011366-\U0001136C\U00011370-\U00011374\U00011380-\U00011389\U0001138B\U0001138E\U00011390-\U000113B5'
    '\U000113B7-\U000113C0\U000113C2\U000113C5\U000113C7-\U000113CA\U000113CC-\U000113D3\U000113E1-\U000113E2'
    '\U00011400-\U0001144A\U0001145E-\U00011461\U00011480-\U000114C5\U000114C7\U00011580-\U000115B5'
    '\U000115B8-\U000115C0\U000115D8-\U000115DD\U00011600-\U00011640\U00011644\U00011680-\U000116B8'
    '\U00011700-\U0001171A\U0001171D-\U0001172B\U00011740-\U00011746\U00011800-\U0001183A\U000118A0-\U000118DF'
    '\U000118FF-\U00011906\U00011909\U0001190C-\U00011913\U00011915-\U00011916\U00011918-\U00011935'
    '\U00011937-\U00011938\U0001193B-\U00011943\U000119A0-\U000119A7\U000119AA-\U000119D7\U000119DA-\U000119E1'
    '\U000119E3-\U000119E4\U00011A00-\U00011A3E\U00011A47\U00011A50-\U00011A99\U00011A9D\U00011AB0-\U00011AF8'
    '\U00011B60-\U00011B67\U00011BC0-\U00011BE0\U00011C00-\U00011C08\U00011C0A-\U00011C36\U00011C38-\U00011C40'
    '\U00011C72-\U00011C8F\U00011C92-\U00011CA7\U00011CA9-\U00011CB6\U00011D00-\U00011D06\U00011D08-\U00011D09'
    '\U00011D0B-\U00011D36\U00011D3A\U00011D3C-\U00011D3D\U00011D3F-\U00011D47\U00011D60-\U00011D65'
    '\U00011D67-\U00011D68\U00011D6A-\U00011D8E\U00011D90-\U00011D91\U00011D93-\U00011D98\U00011DB0-\U00011DDB'
    '\U00011EE0-\U00011EF6\U00011F00-\U00011F10\U00011F12-\U00011F3A\U00011F3E-\U00011F42\U00011F5A\U00011FB0'
    '\U00012000-\U00012399\U00012480-\U00012543\U00012F90-\U00012FF0\U00013000-\U0001342F\U00013440-\U00013455'
    '\U00013460-\U000143FA\U00014400-\U00014646\U00016100-\U0001612F\U00016800-\U00016A38\U00016A40-\U00016A5E'
    '\U00016A70-\U00016ABE\U00016AD0-\U00016AED\U00016AF0-\U00016AF4\U00016B00-\U00016B36\U00016B40-\U00016B43'
    '\U00016B63-\U00016B77\U00016B7D-\U00016B8F\U00016D40-\U00016D6C\U00016E40-\U00016E7F\U00016EA0-\U00016EB8'
    '\U00016EBB-\U00016ED3\U00016F00-\U00016F4A\U00016F4F-\U00016F87\U00016F8F-\U00016F9F\U00016FE0-\U00016FE1'
    '\U00016FE3-\U00016FE4\U00016FF0-\U00016FF3\U00017000-\U00018CD5\U00018CFF-\U00018D1E\U00018D80-\U00018DF2'
    '\U0001AFF0-\U0001AFF3\U0001AFF5-\U0001AFFB\U0001AFFD-\U0001AFFE\U0001B000-\U0001B122\U0001B132'
    '\U0001B150-\U0001B152\U0001B155\U0001B164-\U0001B167\U0001B170-\U0001B2FB\U0001BC00-\U0001BC6A'
    '\U0001BC70-\U0001BC7C\U0001BC80-\U0001BC88\U0001BC90-\U0001BC99\U0001BC9D-\U0001BC9E\U0001CF00-\U0001CF2D'
    '\U0001CF30-\U0001CF46\U0001D165-\U0001D169\U0001D16D-\U0001D172\U0001D17B-\U0001D182\U0001D185-\U0001D18B'
    '\U0001D1AA-\U0001D1AD\U0001D242-\U0001D244\U0001D400-\U0001D454\U0001D456-\U0001D49C\U0001D49E-\U0001D49F'
    '\U0001D4A2\U0001D4A5-\U0001D4A6\U0001D4A9-\U0001D4AC\U0001D4AE-\U0001D4B9\U0001D4BB\U0001D4BD-\U0001D4C3'
    '\U0001D4C5-\U0001D505\U0001D507-\U0001D50A\U0001D50D-\U0001D514\U0001D516-\U0001D51C\U0001D51E-\U0001D539'
    '\U0001D53B-\U0001D53E\U0001D540-\U0001D544\U0001D546\U0001D54A-\U0001D550\U0001D552-\U0001D6A5'
    '\U0001D6A8-\U0001D6C0\U0001D6C2-\U0001D6DA\U0001D6DC-\U0001D6FA\U0001D6FC-\U0001D714\U0001D716-\U0001D734'
    '\U0001D736-\U0001D74E\U0001D750-\U0001D76E\U0001D770-\U0001D788\U0001D78A-\U0001D7A8\U0001D7AA-\U0001D7C2'
    '\U0001D7C4-\U0001D7CB\U0001DA00-\U0001DA36\U0001DA3B-\U0001DA6C\U0001DA75\U0001DA84\U0001DA9B-\U0001DA9F'
    '\U0001DAA1-\U0001DAAF\U0001DF00-\U0001DF1E\U0001DF25-\U0001DF2A\U0001E000-\U0001E006\U0001E008-\U0001E018'
    '\U0001E01B-\U0001E021\U0001E023-\U0001E024\U0001E026-\U0001E02A\U0001E030-\U0001E06D\U0001E08F'
    '\U0001E100-\U0001E12C\U0001E130-\U0001E13D\U0001E14E\U0001E290-\U0001E2AE\U0001E2C0-\U0001E2EF'
    '\U0001E4D0-\U0001E4EF\U0001E5D0-\U0001E5F0\U0001E6C0-\U0001E6DE\U0001E6E0-\U0001E6F5\U0001E6FE-\U0001E6FF'
    '\U0001E7E0-\U0001E7E6\U0001E7E8-\U0001E7EB\U0001E7ED-\U0001E7EE\U0001E7F0-\U0001E7FE\U0001E800-\U0001E8C4'
    '\U0001E8D0-\U0001E8D6\U0001E900-\U0001E94B\U0001EE00-\U0001EE03\U0001EE05-\U0001EE1F\U0001EE21-\U0001EE22'
    '\U0001EE24\U0001EE27\U0001EE29-\U0001EE32\U0001EE34-\U0001EE37\U0001EE39\U0001EE3B\U0001EE42\U0001EE47'
    '\U0001EE49\U0001EE4B\U0001EE4D-\U0001EE4F\U0001EE51-\U0001EE52\U0001EE54\U0001EE57\U0001EE59\U0001EE5B'
    '\U0001EE5D\U0001EE5F\U0001EE61-\U0001EE62\U0001EE64\U0001EE67-\U0001EE6A\U0001EE6C-\U0001EE72'
    '\U0001EE74-\U0001EE77\U0001EE79-\U0001EE7C\U0001EE7E\U0001EE80-\U0001EE89\U0001EE8B-\U0001EE9B'
    '\U0001EEA1-\U0001EEA3\U0001EEA5-\U0001EEA9\U0001EEAB-\U0001EEBB\U00020000-\U0002A6DF\U0002A700-\U0002B81D'
    '\U0002B820-\U0002CEAD\U0002CEB0-\U0002EBE0\U0002EBF0-\U0002EE5D\U0002F800-\U0002FA1D\U00030000-\U0003134A'
    '\U00031350-\U00033479\U000E0100-\U000E01EF'
    ' ''’-]', ' ', 'g'),
    ' +', ' ', 'g'), ' ''’-'), 40), ' ''’-'), '');
$$;

-- HMAC-SHA256 do e-mail canônico, com segredo do Vault: sem a chave, não dá para
-- descobrir o endereço por dicionário.
create or replace function public.trainer_invite_hash(p_clean_email text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_key text;
begin
  if p_clean_email is null then return null; end if;
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'trainer_invite_pepper';
  if v_key is null then raise exception 'invite_secret_missing'; end if;
  return encode(extensions.hmac(convert_to(public.trainer_invite_canonical_email(p_clean_email), 'utf8'),
                                convert_to(v_key, 'utf8'), 'sha256'), 'hex');
end;
$$;

-- Nome do personal no e-mail: SÓ o nome do pedido aprovado (o user_metadata é
-- editável pela própria pessoa). Sem nome aprovado, null ("Seu personal").
create or replace function public.trainer_invite_display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select public.trainer_invite_clean_name((
    select r.full_name from public.trainer_requests r
    where r.user_id = p_user and r.status = 'aprovado'
    order by r.decided_at desc nulls last limit 1
  ));
$$;

create or replace function public.trainer_invite_banned(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (select 1 from auth.users u where u.id = p_user and u.banned_until > now());
$$;

create or replace function public.trainer_invite_blocked(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*) from public.trainer_invite_reports r
          where r.trainer_id = p_user and r.reported_at > now() - interval '30 days')
         >= (public.trainer_import_config()->>'report_block')::int;
$$;

-- ---------------------------------------------------------------------------
-- 3. Avaliação das linhas (interna: preview e confirmação usam a mesma)
-- ---------------------------------------------------------------------------
-- Não olha descadastro, vínculo com outro personal nem teto por destinatário: isso
-- é decidido no envio, para não virar consulta sobre terceiros.
create or replace function public.trainer_import_evaluate(p_trainer uuid, p_rows jsonb, p_remaining int)
returns table (ev_line int, ev_name text, ev_email text, ev_hash text, ev_status text)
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
    select r.*, public.trainer_invite_canonical_email(r.email) as canon, public.trainer_invite_hash(r.email) as hash
    from raw r
  ),
  dup as (
    select b.*, case when b.email is null then 0 else row_number() over (partition by b.canon order by b.ord) end as dup_n
    from base b
  ),
  st as (
    select d.*,
      case
        when d.email is null
          or d.canon = (select public.trainer_invite_canonical_email(u.email) from auth.users u where u.id = p_trainer) then 'invalid_email'
        when d.dup_n > 1 then 'duplicate_in_file'
        when exists (select 1 from public.trainer_clients c join auth.users u on u.id = c.client_id
                     where c.trainer_id = p_trainer and c.status = 'active'
                       and public.trainer_invite_canonical_email(u.email) = d.canon) then 'already_client'
        when exists (select 1 from public.trainer_invites i
                     where i.trainer_id = p_trainer and i.email_hash = d.hash
                       and i.status in ('queued', 'sending', 'sent') and i.expires_at > now())
          or exists (select 1 from public.trainer_invite_sends s
                     where s.trainer_id = p_trainer and s.email_hash = d.hash
                       and s.created_at > now() - make_interval(days => (public.trainer_import_config()->>'cooldown_days')::int))
          then 'already_invited'
        else 'ok'
      end as status
    from dup d
  ),
  num as (
    select s.*, case when s.status = 'ok' then row_number() over (partition by (s.status = 'ok') order by s.ord) end as ok_n
    from st s
  )
  select n.line, n.name, n.email, n.hash,
         case when n.status = 'ok' and n.ok_n > greatest(p_remaining, 0) then 'over_limit' else n.status end
  from num n
  order by n.ord;
$$;

-- Porta de entrada comum: personal aprovado, e-mail confirmado, não banido.
-- p_check_reports = false (lista e cancelamento) deixa o bloqueado por denúncias
-- continuar vendo e cancelando o que já enviou.
create or replace function public.trainer_import_guard(p_check_reports boolean default true)
returns uuid
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.trainers t where t.user_id = uid) or public.trainer_invite_banned(uid) then
    raise exception 'not_authorized';
  end if;
  if not exists (select 1 from auth.users u where u.id = uid and u.email_confirmed_at is not null) then
    raise exception 'email_not_confirmed';
  end if;
  if p_check_reports and public.trainer_invite_blocked(uid) then raise exception 'import_blocked'; end if;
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
begin
  perform pg_advisory_xact_lock(hashtextextended('trainer_import:' || uid::text, 0));

  if p_consent_version is distinct from cfg->>'consent_version' then raise exception 'consent_required'; end if;
  if p_lang not in ('pt', 'en') then raise exception 'invalid_lang'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'empty'; end if;
  if jsonb_array_length(p_rows) > (cfg->>'max_rows')::int then raise exception 'too_many_rows'; end if;

  -- Convites antigos já vencidos saem do caminho (libera a trava de duplicidade).
  update public.trainer_invites
     set status = 'expired', email = null, name = null, updated_at = now()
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

  -- Descadastrado entra como os demais (sem guardar o e-mail): só não sai.
  insert into public.trainer_invites (trainer_id, batch_id, email, email_hint, email_hash, name, lang, suppressed)
  select uid, v_batch,
         case when o.email_hash is null then r.ev_email end,
         left(split_part(r.ev_email, '@', 1), 1) || '***@' || split_part(r.ev_email, '@', 2),
         r.ev_hash, r.ev_name, p_lang, o.email_hash is not null
  from jsonb_to_recordset(v_eval) as r(ev_name text, ev_email text, ev_hash text, ev_status text)
  left join public.trainer_invite_optouts o on o.email_hash = r.ev_hash
  where r.ev_status = 'ok'
  on conflict do nothing;
  get diagnostics v_queued = row_count;

  update public.trainer_invite_batches set rows_queued = v_queued where id = v_batch;

  return jsonb_build_object(
    'batch_id', v_batch,
    'queued', v_queued,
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
  uid uuid := public.trainer_import_guard(false);
begin
  return query
    select i.id,
           case when i.status in ('queued', 'sending', 'sent') and i.expires_at <= now() then null else i.name end,
           i.email_hint,
           case when i.status in ('queued', 'sending', 'sent') and i.expires_at <= now() then 'expired' else i.status end,
           i.created_at, i.sent_at, i.expires_at
    from public.trainer_invites i
    where i.trainer_id = uid
    order by i.created_at desc, i.id
    limit least(greatest(coalesce(p_limit, 300), 1), 500);
end;
$$;

-- Cancela convites ainda abertos do próprio personal (apaga e-mail e nome).
create or replace function public.trainer_import_cancel(p_ids uuid[])
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := public.trainer_import_guard(false);
  n int;
begin
  update public.trainer_invites
     set status = 'cancelled', email = null, name = null, updated_at = now()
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
  -- O aceite de convite nunca pode impedir o vínculo. No log, só o código.
  raise warning 'trainer_invite_mark_accepted: %', sqlstate;
  return new;
end;
$$;

drop trigger if exists trainer_invite_mark_accepted on public.trainer_clients;
create trigger trainer_invite_mark_accepted
  after insert or update of status on public.trainer_clients
  for each row execute function public.trainer_invite_mark_accepted();

-- ---------------------------------------------------------------------------
-- 6. Funções do servidor (service role): fila de envio, descadastro, retenção
-- ---------------------------------------------------------------------------
-- Reserva até p_limit convites para agora, respeitando o teto diário (p_daily_cap,
-- contado por tentativa) e alternando entre personais. Devolve na ordem de envio.
-- iv_suppressed: não enviar e-mail, só concluir como os demais.
create or replace function public.ops_claim_trainer_invites(p_limit int, p_daily_cap int)
returns table (iv_id uuid, iv_email text, iv_name text, iv_lang text, iv_hash text,
               iv_trainer uuid, iv_trainer_name text, iv_code text, iv_suppressed boolean)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  cfg jsonb := public.trainer_import_config();
  v_room int;
  v_ids uuid[];
  v_id uuid;
  v public.trainer_invites;
  v_supp boolean;
begin
  -- Uma reserva por vez: senão duas rodadas juntas passariam do teto diário.
  perform pg_advisory_xact_lock(hashtextextended('trainer_invite_claim', 0));

  -- Ficou em 'sending' (a função morreu): pode ter saído, então não repete.
  update public.trainer_invites set status = 'failed', email = null, name = null, claimed_at = null, updated_at = now()
   where status = 'sending' and claimed_at < now() - interval '15 minutes';

  update public.trainer_invites set status = 'expired', email = null, name = null, updated_at = now()
   where status in ('queued', 'sent') and expires_at <= now();

  -- Personal removido, banido ou bloqueado por denúncias: a fila não sai.
  update public.trainer_invites i set status = 'cancelled', email = null, name = null, updated_at = now()
   where i.status = 'queued'
     and (not exists (select 1 from public.trainers t where t.user_id = i.trainer_id)
          or public.trainer_invite_banned(i.trainer_id)
          or public.trainer_invite_blocked(i.trainer_id));

  select greatest(0, least(coalesce(p_limit, 0), coalesce(p_daily_cap, 0)
           - (select count(*) from public.trainer_invite_sends s
              where s.created_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'))))::int
    into v_room;

  select array_agg(p.id order by p.rn, p.created_at, p.id) into v_ids
  from (
    select i.id, i.created_at, r.rn
    from public.trainer_invites i
    join (
      select q.id, row_number() over (partition by q.trainer_id order by q.created_at, q.id) as rn
      from public.trainer_invites q
      where q.status = 'queued' and q.expires_at > now()
        and (select count(*) from public.trainer_invites f
             where f.trainer_id = q.trainer_id and f.status = 'failed' and f.updated_at > now() - interval '24 hours')
            < (cfg->>'fail_pause')::int
    ) r on r.id = i.id
    where i.status = 'queued'
    order by r.rn, i.created_at, i.id
    limit v_room
    for update of i skip locked
  ) p;

  -- Um a um: cada reserva conta para a regra de destinatário da seguinte.
  foreach v_id in array coalesce(v_ids, '{}'::uuid[]) loop
    select * into v from public.trainer_invites t where t.id = v_id;

    v_supp := v.suppressed
      or exists (select 1 from public.trainer_invite_optouts o where o.email_hash = v.email_hash)
      or exists (select 1 from public.trainer_clients c join auth.users u on u.id = c.client_id
                 where c.status = 'active'
                   and public.trainer_invite_canonical_email(u.email) = public.trainer_invite_canonical_email(v.email))
      or exists (select 1 from public.trainer_invite_sends s
                 where s.trainer_id = v.trainer_id and s.email_hash = v.email_hash and s.invite_id <> v.id
                   and s.created_at > now() - make_interval(days => (cfg->>'cooldown_days')::int))
      or (select count(*) from public.trainer_invite_sends s
          where s.email_hash = v.email_hash and s.delivered and s.invite_id <> v.id
            and s.created_at > now() - interval '30 days') >= (cfg->>'recipient_max')::int;

    update public.trainer_invites t
       set status = 'sending', suppressed = v_supp, email = case when v_supp then null else t.email end,
           claimed_at = now(), attempts = t.attempts + 1, updated_at = now()
     where t.id = v_id;

    insert into public.trainer_invite_sends (invite_id, trainer_id, email_hash, delivered)
    values (v.id, v.trainer_id, v.email_hash, not v_supp)
    on conflict (invite_id) do update set delivered = excluded.delivered, created_at = now();

    return query
      select v.id, case when v_supp then null else v.email end, v.name, v.lang, v.email_hash,
             v.trainer_id, public.trainer_invite_display_name(v.trainer_id), t.code, v_supp
      from public.trainers t where t.user_id = v.trainer_id;
  end loop;
end;
$$;

-- Resultado de UM convite, logo após a tentativa:
--   sent    saiu (ou era suprimido);
--   retry   o servidor de e-mail recusou agora: volta à fila, até 3 vezes;
--   failed  erro permanente (5xx): não repete;
--   release nem foi tentado: volta à fila sem contar.
create or replace function public.ops_finish_trainer_invite(p_id uuid, p_result text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_result is null or p_result not in ('sent', 'retry', 'failed', 'release') then raise exception 'invalid_result'; end if;

  if p_result = 'sent' then
    -- sent_at = hora da reserva, igual para a rodada toda (não revela suprimidos).
    update public.trainer_invites
       set status = 'sent', sent_at = claimed_at, email = null, claimed_at = null, updated_at = now()
     where id = p_id and status = 'sending';
  elsif p_result = 'release' then
    delete from public.trainer_invite_sends where invite_id = p_id;
    update public.trainer_invites
       set status = 'queued', claimed_at = null, attempts = greatest(attempts - 1, 0), updated_at = now()
     where id = p_id and status = 'sending';
  else
    update public.trainer_invite_sends set delivered = false where invite_id = p_id;
    update public.trainer_invites
       set status = case when p_result = 'failed' or attempts >= 3 then 'failed' else 'queued' end,
           email = case when p_result = 'failed' or attempts >= 3 then null else email end,
           name = case when p_result = 'failed' or attempts >= 3 then null else name end,
           claimed_at = null, updated_at = now()
     where id = p_id and status = 'sending';
  end if;
end;
$$;

-- Descadastro (link do e-mail, sem login). p_trainer vem assinado no link, então a
-- denúncia ('unknown') vai para quem enviou aquele e-mail. O status dos convites
-- não muda para o personal. Devolve true quando algo novo foi registrado.
create or replace function public.ops_trainer_invite_optout(p_hash text, p_reason text default 'optout', p_trainer uuid default null)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_source text := case when p_reason = 'unknown' then 'unknown' else 'optout' end;
  n int;
  v_changed boolean;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'invalid_hash'; end if;

  insert into public.trainer_invite_optouts (email_hash, source) values (p_hash, v_source)
  on conflict (email_hash) do update set source = 'unknown'
    where excluded.source = 'unknown' and public.trainer_invite_optouts.source <> 'unknown';
  get diagnostics n = row_count;
  v_changed := n > 0;

  if v_source = 'unknown' and exists (select 1 from auth.users u where u.id = p_trainer) then
    insert into public.trainer_invite_reports (email_hash, trainer_id) values (p_hash, p_trainer)
    on conflict (email_hash, trainer_id) do nothing;
    get diagnostics n = row_count;
    v_changed := v_changed or n > 0;
  end if;

  update public.trainer_invites
     set suppressed = suppressed or status = 'queued', email = null, updated_at = now()
   where email_hash = p_hash and status in ('queued', 'sending') and email is not null;
  return v_changed;
end;
$$;

-- Exclusão de conta do aluno: apaga os convites feitos para o e-mail dele. A lista
-- de descadastro e o registro de tentativas (30 dias) ficam: são só o HMAC.
create or replace function public.ops_forget_trainer_invites(p_user uuid)
returns int
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  n int;
begin
  delete from public.trainer_invites i
   using auth.users u
   where u.id = p_user and u.email is not null and i.email_hash = public.trainer_invite_hash(lower(u.email));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Retenção (LGPD): ver o cabeçalho.
create or replace function public.ops_purge_trainer_invites()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
  total integer;
begin
  delete from public.trainer_invites
   where (status in ('queued', 'sending', 'sent', 'accepted', 'expired') and expires_at < now())
      or (status in ('cancelled', 'failed') and updated_at < now() - interval '30 days');
  get diagnostics total = row_count;
  delete from public.trainer_invite_sends where created_at < now() - interval '30 days';
  get diagnostics n = row_count;
  total := total + n;
  -- Denúncia só vale por 30 dias (bloqueio); o descadastro fica na outra tabela.
  delete from public.trainer_invite_reports where reported_at < now() - interval '30 days';
  get diagnostics n = row_count;
  total := total + n;
  delete from public.trainer_invite_batches where created_at < now() - interval '12 months';
  get diagnostics n = row_count;
  return total + n;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.trainer_import_config() from public, anon;
revoke execute on function public.trainer_invite_clean_email(text) from public, anon, authenticated;
revoke execute on function public.trainer_invite_canonical_email(text) from public, anon, authenticated;
revoke execute on function public.trainer_invite_clean_name(text) from public, anon, authenticated;
revoke execute on function public.trainer_invite_hash(text) from public, anon, authenticated;
revoke execute on function public.trainer_invite_display_name(uuid) from public, anon, authenticated;
revoke execute on function public.trainer_invite_banned(uuid) from public, anon, authenticated;
revoke execute on function public.trainer_invite_blocked(uuid) from public, anon, authenticated;
revoke execute on function public.trainer_import_evaluate(uuid, jsonb, int) from public, anon, authenticated;
revoke execute on function public.trainer_import_guard(boolean) from public, anon, authenticated;
revoke execute on function public.trainer_import_remaining(uuid) from public, anon, authenticated;
revoke execute on function public.trainer_invite_mark_accepted() from public, anon, authenticated;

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
revoke execute on function public.ops_finish_trainer_invite(uuid, text) from public, anon, authenticated;
revoke execute on function public.ops_trainer_invite_optout(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.ops_forget_trainer_invites(uuid) from public, anon, authenticated;
revoke execute on function public.ops_purge_trainer_invites() from public, anon, authenticated;
grant execute on function public.ops_claim_trainer_invites(int, int) to service_role;
grant execute on function public.ops_finish_trainer_invite(uuid, text) to service_role;
grant execute on function public.ops_trainer_invite_optout(text, text, uuid) to service_role;
grant execute on function public.ops_forget_trainer_invites(uuid) to service_role;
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
