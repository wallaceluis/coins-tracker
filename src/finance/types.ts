export type TxKind = 'expense' | 'income'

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
  kind: TxKind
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
