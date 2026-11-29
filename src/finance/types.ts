export type TxKind = 'expense' | 'income'
/** Transferência entre contas (inclui pagar a fatura do cartão): não é receita nem despesa */
export type EntryKind = TxKind | 'transfer'

export interface Workspace {
  id: string
  name: string
  created_by: string
}

export interface Member {
  user_id: string
  role: 'owner' | 'member'
  display_name: string
  email: string | null
}

export type AccountKind = 'checking' | 'credit' | 'cash' | 'savings'
export const ACCOUNT_KINDS: AccountKind[] = ['checking', 'credit', 'cash', 'savings']

export interface Account {
  id: string
  workspace_id: string
  name: string
  kind: AccountKind
  /** Saldo no dia em que a conta foi cadastrada */
  opening_balance: number
  color: string
  /** Só cartão de crédito (kind = 'credit') */
  credit_limit: number | null
  /** Dia em que a fatura fecha (compras depois disso vão para a próxima) */
  closing_day: number | null
  /** Dia do vencimento da fatura */
  due_day: number | null
  archived: boolean
}

export interface Category {
  id: string
  workspace_id: string
  name: string
  kind: TxKind
  color: string
  monthly_budget: number | null
}

export interface Transaction {
  id: string
  workspace_id: string
  kind: EntryKind
  amount: number
  description: string
  category_id: string | null
  account_id: string | null
  paid_by: string | null
  shared: boolean
  /** AAAA-MM-DD */
  date: string
  status: 'confirmed' | 'pending'
  source: 'manual' | 'notification'
  raw_text: string | null
  created_at: string
  /** Transferência: conta de destino */
  to_account_id: string | null
  /** false = a pagar/receber (previsto, ainda não efetivado) */
  paid: boolean
  /** Fatura do cartão ('AAAA-MM', mês do vencimento) */
  invoice_month: string | null
  installment_group: string | null
  installment_no: number | null
  installment_total: number | null
  recurrence_id: string | null
}

export interface Recurrence {
  id: string
  workspace_id: string
  kind: TxKind
  amount: number
  description: string
  category_id: string | null
  account_id: string | null
  paid_by: string | null
  shared: boolean
  day_of_month: number
  start_month: string
  end_month: string | null
  active: boolean
}

export interface Goal {
  id: string
  workspace_id: string
  name: string
  target_amount: number
  saved_amount: number
  deadline: string | null
  color: string
  emoji: string
}

export type HoldingKind = 'stock' | 'crypto' | 'fixed'

export interface Holding {
  id: string
  workspace_id: string
  kind: HoldingKind
  /** Ticker da B3, id da CoinGecko ou nome livre (renda fixa) */
  symbol: string
  name: string
  quantity: number
  /** Preço médio; em renda fixa, o valor aplicado */
  avg_price: number
  /** Valor atual informado à mão (renda fixa) */
  manual_value: number | null
  owner_id: string | null
}

export interface Settlement {
  id: string
  workspace_id: string
  from_user: string
  to_user: string
  amount: number
  date: string
}

export interface IngestToken {
  id: string
  workspace_id: string
  label: string
  account_id: string | null
  last_used_at: string | null
  created_at: string
}

export interface Invite {
  code: string
  workspace_id: string
  expires_at: string
}
