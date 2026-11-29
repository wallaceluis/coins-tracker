-- Finanças v2: saldos de conta, cartões de crédito com fatura, transferências,
-- parcelamento, lançamentos recorrentes, contas a pagar/receber e objetivos.

-- ---------- Contas e cartões ----------
alter table public.accounts
  add column opening_balance numeric(14, 2) not null default 0,
  add column color text not null default '#6366f1',
  -- Só para kind = 'credit': limite, dia em que a fatura fecha e dia do vencimento
  add column credit_limit numeric(14, 2) check (credit_limit is null or credit_limit >= 0),
  add column closing_day smallint check (closing_day between 1 and 31),
  add column due_day smallint check (due_day between 1 and 31),
  add column archived boolean not null default false;

-- ---------- Lançamentos ----------
alter table public.transactions drop constraint transactions_kind_check;
alter table public.transactions
  add constraint transactions_kind_check check (kind in ('expense', 'income', 'transfer')),
  -- Transferência: sai de account_id e entra em to_account_id (pagar fatura = transferir para o cartão)
  add column to_account_id uuid references public.accounts (id) on delete set null,
  -- false = conta a pagar/receber ainda em aberto (previsto, não efetivado)
  add column paid boolean not null default true,
  -- Fatura do cartão a que a compra (ou o pagamento) pertence, 'AAAA-MM'
  add column invoice_month text check (invoice_month ~ '^\d{4}-\d{2}$'),
  -- Parcelamento: todas as parcelas compartilham o grupo; "3 de 10"
  add column installment_group uuid,
  add column installment_no smallint check (installment_no >= 1),
  add column installment_total smallint check (installment_total between 2 and 120),
  add column recurrence_id uuid,
  add constraint transfer_has_target check (kind <> 'transfer' or to_account_id is not null);

create index on public.transactions (to_account_id);
create index on public.transactions (installment_group);
create index on public.transactions (recurrence_id);

-- ---------- Recorrências (aluguel, salário, assinaturas) ----------
create table public.recurrences (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  amount numeric(14, 2) not null check (amount > 0),
  description text not null default '' check (char_length(description) <= 120),
  category_id uuid references public.categories (id) on delete set null,
  account_id uuid references public.accounts (id) on delete set null,
  paid_by uuid references auth.users (id) on delete set null,
  shared boolean not null default false,
  day_of_month smallint not null check (day_of_month between 1 and 31),
  -- Primeiro e último mês ('AAAA-MM'); sem fim = até ser desativada
  start_month text not null check (start_month ~ '^\d{4}-\d{2}$'),
  end_month text check (end_month ~ '^\d{4}-\d{2}$'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.recurrences (workspace_id);
alter table public.transactions
  add constraint transactions_recurrence_fk foreign key (recurrence_id)
  references public.recurrences (id) on delete set null;

-- ---------- Objetivos (reserva de emergência, viagem...) ----------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  target_amount numeric(14, 2) not null check (target_amount > 0),
  saved_amount numeric(14, 2) not null default 0 check (saved_amount >= 0),
  deadline date,
  color text not null default '#10b981',
  emoji text not null default '🎯' check (char_length(emoji) <= 8),
  created_at timestamptz not null default now()
);
create index on public.goals (workspace_id);

alter table public.recurrences enable row level security;
alter table public.goals enable row level security;
create policy "recurrences_all" on public.recurrences for all to authenticated
  using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));
create policy "goals_all" on public.goals for all to authenticated
  using ((select public.is_member(workspace_id))) with check ((select public.is_member(workspace_id)));

-- ---------- Gera os lançamentos das recorrências até o mês atual ----------
-- security invoker: roda com as permissões de quem chama, então a RLS vale normalmente.
-- Cada mês vira um lançamento "em aberto" (paid = false) no dia escolhido, uma vez só.
create or replace function public.materialize_recurrences(p_workspace uuid, p_until text default to_char(now(), 'YYYY-MM'))
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  r public.recurrences%rowtype;
  m date;
  last_month date;
  created integer := 0;
  day date;
begin
  for r in select * from public.recurrences where workspace_id = p_workspace and active loop
    m := to_date(r.start_month || '-01', 'YYYY-MM-DD');
    last_month := to_date(least(coalesce(r.end_month, p_until), p_until) || '-01', 'YYYY-MM-DD');
    while m <= last_month loop
      -- Dia 31 em fevereiro cai no último dia do mês
      day := least(m + (r.day_of_month - 1), (m + interval '1 month - 1 day')::date);
      if not exists (
        select 1 from public.transactions t
        where t.recurrence_id = r.id and date_trunc('month', t.date) = m
      ) then
        insert into public.transactions
          (workspace_id, kind, amount, description, category_id, account_id, paid_by, shared,
           date, paid, recurrence_id)
        values
          (r.workspace_id, r.kind, r.amount, r.description, r.category_id, r.account_id, r.paid_by,
           r.shared, day, false, r.id);
        created := created + 1;
      end if;
      m := (m + interval '1 month')::date;
    end loop;
  end loop;
  return created;
end $$;

revoke execute on function public.materialize_recurrences from public, anon;
grant execute on function public.materialize_recurrences to authenticated;

alter publication supabase_realtime add table public.goals, public.accounts;
