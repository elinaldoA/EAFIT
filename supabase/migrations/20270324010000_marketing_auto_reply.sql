-- Resposta automática de comentários (Instagram e Facebook). Nasce desligada;
-- quem liga é o painel (Marketing → Comentários). A decisão fica na Edge
-- Function marketing (_shared/autoReply.ts).

create table if not exists public.marketing_auto_reply (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  -- Só responde o que chegou depois de ligar.
  enabled_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.marketing_auto_reply (id) values (true) on conflict do nothing;

create or replace function public.marketing_auto_reply_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.enabled and not old.enabled then new.enabled_at := now(); end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists marketing_auto_reply_touch on public.marketing_auto_reply;
create trigger marketing_auto_reply_touch before update on public.marketing_auto_reply
  for each row execute function public.marketing_auto_reply_touch();

create table if not exists public.marketing_reply_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(name) between 1 and 80),
  keywords text[] not null default '{}',
  replies text[] not null default '{}',
  emoji_only boolean not null default false, -- vale para comentário só de emojis
  praise boolean not null default false,     -- elogio: não responde perguntas
  active boolean not null default true,
  position int not null default 100          -- menor = mais prioridade
);

alter table public.marketing_comments
  add column if not exists auto_state text check (auto_state in ('sending', 'sent', 'review', 'failed')),
  add column if not exists auto_reason text;

alter table public.marketing_auto_reply enable row level security;
alter table public.marketing_reply_rules enable row level security;
revoke all on public.marketing_auto_reply, public.marketing_reply_rules from anon;

drop policy if exists "admins read marketing_auto_reply" on public.marketing_auto_reply;
create policy "admins read marketing_auto_reply" on public.marketing_auto_reply for select using (public.is_admin());
drop policy if exists "marketing writes marketing_auto_reply" on public.marketing_auto_reply;
create policy "marketing writes marketing_auto_reply" on public.marketing_auto_reply for update
  using (public.admin_can('marketing')) with check (public.admin_can('marketing'));

drop policy if exists "admins read marketing_reply_rules" on public.marketing_reply_rules;
create policy "admins read marketing_reply_rules" on public.marketing_reply_rules for select using (public.is_admin());
drop policy if exists "marketing writes marketing_reply_rules" on public.marketing_reply_rules;
create policy "marketing writes marketing_reply_rules" on public.marketing_reply_rules for update
  using (public.admin_can('marketing')) with check (public.admin_can('marketing'));

insert into public.marketing_reply_rules (name, position, active, praise, emoji_only, keywords, replies) values
(
  -- Desligada de propósito: o preço é escrito no painel por quem cuida da conta.
  'Preço', 10, false, false, false,
  array['quanto custa', 'qual o valor', 'qual valor', 'qual o preço', 'preço', 'é pago', 'é grátis', 'é gratuito', 'tem mensalidade'],
  array[]::text[]
),
(
  'Como baixar', 20, true, false, false,
  array['como baixo', 'como baixa', 'como baixar', 'como instalo', 'como instalar', 'onde baixo', 'onde baixa', 'onde baixar',
        'qual o link', 'manda o link', 'tem na play store', 'tem pra iphone', 'tem para iphone', 'funciona no iphone'],
  array[
    'Oi, {nome}! Não precisa de loja: abra eafit.com.br/app no celular e toque em instalar. No iPhone é em Compartilhar → Adicionar à Tela de Início 💪',
    '{nome}, é pelo navegador mesmo: entre em eafit.com.br/app e adicione à tela inicial do celular 😉'
  ]
),
(
  'Quero usar', 30, true, true, false,
  array['eu quero', 'quero', 'tenho interesse', 'quero testar'],
  array[
    'Que bom, {nome}! É só abrir eafit.com.br/app no celular 💪',
    'Bora, {nome}! Comece por eafit.com.br/app 🔥'
  ]
),
(
  'Elogio', 40, true, true, true,
  array['parabéns', 'amei', 'adorei', 'top', 'show', 'muito bom', 'muito legal', 'excelente', 'incrível', 'perfeito', 'sensacional', 'gostei', 'maravilhoso'],
  array[
    'Valeu, {nome}! 💪',
    'Obrigado pelo carinho, {nome}! Bons treinos 🔥',
    'Que bom que curtiu, {nome}! 🙌',
    'Tamo junto, {nome}! 💚'
  ]
)
on conflict (name) do nothing;
