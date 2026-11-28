-- Finanças compartilháveis: cada "espaço" (workspace) tem membros, e tudo dentro dele
-- (contas, categorias, lançamentos, carteira) só é visível para quem é membro (RLS).

create extension if not exists pgcrypto with schema extensions;

-- ---------- Perfis ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  email text,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(new.email, '@', 1)),
    new.email
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Espaços e membros ----------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index on public.workspace_members (user_id);

-- security definer: as políticas consultam a tabela de membros sem cair na própria RLS
create or replace function public.is_member(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  )
$$;

create or replace function public.is_owner(ws uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = 'owner'
  )
$$;

-- ---------- Contas, categorias, lançamentos, carteira, acertos ----------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null default 'checking' check (kind in ('checking', 'credit', 'cash', 'savings')),
  created_at timestamptz not null default now()
);
create index on public.accounts (workspace_id);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  kind text not null default 'expense' check (kind in ('expense', 'income')),
  color text not null default '#6366f1',
  monthly_budget numeric(14, 2) check (monthly_budget is null or monthly_budget >= 0),
  created_at timestamptz not null default now()
);
create index on public.categories (workspace_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  amount numeric(14, 2) not null check (amount > 0),
  description text not null default '' check (char_length(description) <= 120),
  category_id uuid references public.categories (id) on delete set null,
  account_id uuid references public.accounts (id) on delete set null,
  -- Quem pagou (ou recebeu); usado na divisão de contas
  paid_by uuid references auth.users (id) on delete set null,
  -- Despesa dividida igualmente entre os membros do espaço
  shared boolean not null default false,
  date date not null default current_date,
  -- 'pending' = capturado de notificação, aguardando revisão
  status text not null default 'confirmed' check (status in ('confirmed', 'pending')),
  source text not null default 'manual' check (source in ('manual', 'notification')),
  raw_text text check (char_length(raw_text) <= 1000),
  raw_hash text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.transactions (workspace_id, date desc);
create index on public.transactions (workspace_id, raw_hash);
create index on public.transactions (category_id);
create index on public.transactions (account_id);

create table public.holdings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- stock = B3 (brapi), crypto = id da CoinGecko, fixed = renda fixa / outros com valor manual
  kind text not null check (kind in ('stock', 'crypto', 'fixed')),
  symbol text not null check (char_length(symbol) between 1 and 60),
  name text not null default '',
  quantity numeric(24, 8) not null default 0 check (quantity >= 0),
  avg_price numeric(18, 8) not null default 0 check (avg_price >= 0),
  -- Para 'fixed': valor atual informado à mão
  manual_value numeric(14, 2),
  owner_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.holdings (workspace_id);

create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  from_user uuid not null references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  date date not null default current_date,
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
create index on public.settlements (workspace_id);

create table public.invites (
  code text primary key default encode(extensions.gen_random_bytes(12), 'hex'),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now()
);
create index on public.invites (workspace_id);

-- Tokens para o celular enviar notificações do banco (só o hash fica salvo)
create table public.ingest_tokens (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  label text not null default 'Celular' check (char_length(label) between 1 and 40),
  account_id uuid references public.accounts (id) on delete set null,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.ingest_tokens (workspace_id);
create index on public.ingest_tokens (user_id);

-- ---------- Novos espaços: dono + categorias e conta padrão ----------
create or replace function public.handle_new_workspace()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.workspace_members (workspace_id, user_id, role)
  values (new.id, new.created_by, 'owner');

  insert into public.categories (workspace_id, name, kind, color) values
    (new.id, 'Mercado', 'expense', '#10b981'),
    (new.id, 'Moradia', 'expense', '#6366f1'),
    (new.id, 'Transporte', 'expense', '#f59e0b'),
    (new.id, 'Restaurantes', 'expense', '#f43f5e'),
    (new.id, 'Saúde', 'expense', '#06b6d4'),
    (new.id, 'Lazer', 'expense', '#a855f7'),
    (new.id, 'Contas e serviços', 'expense', '#64748b'),
    (new.id, 'Outros', 'expense', '#94a3b8'),
    (new.id, 'Salário', 'income', '#10b981'),
    (new.id, 'Outras receitas', 'income', '#22c55e');

  insert into public.accounts (workspace_id, name, kind) values (new.id, 'Conta corrente', 'checking');
  return new;
end $$;

create trigger on_workspace_created
  after insert on public.workspaces
  for each row execute function public.handle_new_workspace();

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.holdings enable row level security;
alter table public.settlements enable row level security;
alter table public.invites enable row level security;
alter table public.ingest_tokens enable row level security;

-- Perfis: o próprio e os de quem divide algum espaço comigo
create policy "profiles_select" on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or exists (
    select 1 from public.workspace_members a
    join public.workspace_members b on a.workspace_id = b.workspace_id
    where a.user_id = (select auth.uid()) and b.user_id = profiles.id
  )
);
create policy "profiles_update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "workspaces_select" on public.workspaces for select to authenticated
  using ((select public.is_member(id)));
create policy "workspaces_insert" on public.workspaces for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "workspaces_update" on public.workspaces for update to authenticated
  using ((select public.is_owner(id))) with check ((select public.is_owner(id)));
create policy "workspaces_delete" on public.workspaces for delete to authenticated
  using ((select public.is_owner(id)));

-- Membros entram só pelo convite (accept_invite); sai quem quiser, e o dono remove
create policy "members_select" on public.workspace_members for select to authenticated
  using ((select public.is_member(workspace_id)));
create policy "members_delete" on public.workspace_members for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_owner(workspace_id)));

-- Tabelas do espaço: qualquer membro lê e escreve
create policy "accounts_all" on public.accounts for all to authenticated
  using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));
create policy "categories_all" on public.categories for all to authenticated
  using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));
create policy "transactions_all" on public.transactions for all to authenticated
  using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));
create policy "holdings_all" on public.holdings for all to authenticated
  using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));
create policy "settlements_all" on public.settlements for all to authenticated
  using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));

create policy "invites_select" on public.invites for select to authenticated
  using ((select public.is_member(workspace_id)));
create policy "invites_insert" on public.invites for insert to authenticated
  with check ((select public.is_member(workspace_id)) and created_by = (select auth.uid()));
create policy "invites_delete" on public.invites for delete to authenticated
  using ((select public.is_member(workspace_id)));

-- Tokens: cada pessoa vê e apaga os seus; cria pelo create_ingest_token
create policy "tokens_select" on public.ingest_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy "tokens_delete" on public.ingest_tokens for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------- RPCs ----------

-- Cria o espaço e devolve o id (um insert com RETURNING esbarraria na RLS de leitura,
-- já que o dono só vira membro no trigger)
create or replace function public.create_workspace(p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  insert into public.workspaces (name, created_by)
  values (left(coalesce(nullif(trim(p_name), ''), 'Minhas finanças'), 60), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Prévia do convite (nome do espaço) para quem ainda não é membro
create or replace function public.invite_info(p_code text)
returns table (workspace_name text, expired boolean)
language sql stable security definer set search_path = '' as $$
  select w.name, i.expires_at < now()
  from public.invites i join public.workspaces w on w.id = i.workspace_id
  where i.code = p_code
$$;

create or replace function public.accept_invite(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ws uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select workspace_id into v_ws from public.invites where code = p_code and expires_at > now();
  if v_ws is null then raise exception 'invalid_invite'; end if;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_ws, auth.uid(), 'member')
  on conflict do nothing;
  return v_ws;
end $$;

-- Gera um token novo e devolve o valor em texto uma única vez
create or replace function public.create_ingest_token(p_workspace uuid, p_label text, p_account uuid default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_token text := 'fin_' || encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not public.is_member(p_workspace) then raise exception 'forbidden'; end if;
  if p_account is not null and not exists (
    select 1 from public.accounts where id = p_account and workspace_id = p_workspace
  ) then raise exception 'invalid_account'; end if;
  insert into public.ingest_tokens (workspace_id, user_id, token_hash, label, account_id)
  values (p_workspace, auth.uid(), encode(extensions.digest(v_token, 'sha256'), 'hex'),
          coalesce(nullif(trim(p_label), ''), 'Celular'), p_account);
  return v_token;
end $$;

-- Chamado pela API /api/finance/notify com o texto já interpretado.
-- Cria um lançamento pendente; ignora a mesma notificação repetida em até 10 min.
create or replace function public.ingest_notification(
  p_token text,
  p_kind text,
  p_amount numeric,
  p_description text,
  p_raw text,
  p_date date default current_date
) returns text language plpgsql security definer set search_path = '' as $$
declare
  t public.ingest_tokens%rowtype;
  v_hash text := encode(extensions.digest(coalesce(p_raw, ''), 'sha256'), 'hex');
  v_desc text := left(trim(coalesce(p_description, '')), 120);
  v_category uuid;
begin
  select * into t from public.ingest_tokens
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
  if not found then return 'invalid_token'; end if;
  if p_kind not in ('expense', 'income') or p_amount is null or p_amount <= 0 or p_amount > 10000000 then
    return 'invalid_payload';
  end if;

  update public.ingest_tokens set last_used_at = now() where id = t.id;

  if exists (
    select 1 from public.transactions
    where workspace_id = t.workspace_id and raw_hash = v_hash and created_at > now() - interval '10 minutes'
  ) then return 'duplicate'; end if;

  -- Categoria sugerida: a última usada para a mesma descrição
  select category_id into v_category from public.transactions
  where workspace_id = t.workspace_id and status = 'confirmed' and kind = p_kind
    and category_id is not null and lower(description) = lower(v_desc)
  order by created_at desc limit 1;

  insert into public.transactions
    (workspace_id, kind, amount, description, category_id, account_id, paid_by, date,
     status, source, raw_text, raw_hash, created_by)
  values
    (t.workspace_id, p_kind, round(p_amount, 2), v_desc, v_category, t.account_id, t.user_id,
     coalesce(p_date, current_date), 'pending', 'notification', left(p_raw, 1000), v_hash, t.user_id);
  return 'created';
end $$;

revoke execute on function public.ingest_notification from public;
grant execute on function public.ingest_notification to anon, authenticated;
revoke execute on function public.accept_invite, public.create_ingest_token, public.invite_info, public.create_workspace from public, anon;
grant execute on function public.accept_invite, public.create_ingest_token, public.invite_info, public.create_workspace to authenticated;
revoke execute on function public.handle_new_user, public.handle_new_workspace from public, anon, authenticated;

-- Atualização em tempo real entre os membros
alter publication supabase_realtime add table public.transactions, public.holdings, public.settlements;

-- As funções auxiliares da RLS não precisam ficar expostas para quem não entrou
revoke execute on function public.is_member(uuid), public.is_owner(uuid) from public, anon;
grant execute on function public.is_member(uuid), public.is_owner(uuid) to authenticated;
