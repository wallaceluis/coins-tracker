import type { Category, Holding, Settlement, Transaction } from './types'

const cents = (n: number) => Math.round(n * 100) / 100

/** 'AAAA-MM' do mês de uma data local. */
export function monthOf(date: Date | string): string {
  if (typeof date === 'string') return date.slice(0, 7)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return monthOf(new Date(y, m - 1 + delta, 1))
}

/** Data de hoje como AAAA-MM-DD, no fuso local (toISOString usaria UTC). */
export function today(now = new Date()): string {
  return `${monthOf(now)}-${String(now.getDate()).padStart(2, '0')}`
}

export interface MonthSummary {
  income: number
  expense: number
  balance: number
  /** Gasto por categoria (chave '' = sem categoria) */
  byCategory: Record<string, number>
  /** Do total, quanto ainda está a pagar / a receber (lançamentos não efetivados) */
  toPay: number
  toReceive: number
}

/**
 * Receitas e despesas do mês por data (competência), incluindo as previstas.
 * Transferências (e pagamento de fatura) ficam de fora: o dinheiro só mudou de conta.
 */
export function monthSummary(transactions: Transaction[], month: string): MonthSummary {
  const summary: MonthSummary = {
    income: 0,
    expense: 0,
    balance: 0,
    byCategory: {},
    toPay: 0,
    toReceive: 0,
  }
  for (const t of transactions) {
    if (t.status !== 'confirmed' || monthOf(t.date) !== month || t.kind === 'transfer') continue
    if (t.kind === 'income') {
      summary.income += t.amount
      if (t.paid === false) summary.toReceive += t.amount
    } else {
      if (t.paid === false) summary.toPay += t.amount
      summary.expense += t.amount
      const key = t.category_id ?? ''
      summary.byCategory[key] = cents((summary.byCategory[key] ?? 0) + t.amount)
    }
  }
  summary.income = cents(summary.income)
  summary.expense = cents(summary.expense)
  summary.balance = cents(summary.income - summary.expense)
  summary.toPay = cents(summary.toPay)
  summary.toReceive = cents(summary.toReceive)
  return summary
}

export interface BudgetRow {
  category: Category
  spent: number
  budget: number | null
  /** 0..1+ do orçamento usado; null sem orçamento */
  ratio: number | null
}

/** Categorias de despesa com gasto ou orçamento no mês, as mais pesadas primeiro. */
export function budgetRows(categories: Category[], summary: MonthSummary): BudgetRow[] {
  return categories
    .filter((c) => c.kind === 'expense')
    .map((category) => {
      const spent = summary.byCategory[category.id] ?? 0
      const budget = category.monthly_budget
      return { category, spent, budget, ratio: budget ? spent / budget : null }
    })
    .filter((r) => r.spent > 0 || r.budget)
    .sort((a, b) => b.spent - a.spent || (b.budget ?? 0) - (a.budget ?? 0))
}

/**
 * Saldo de cada membro nas despesas divididas: positivo = tem a receber, negativo = deve.
 * Cada despesa marcada como dividida é rateada igualmente entre todos os membros.
 */
export function memberBalances(
  memberIds: string[],
  transactions: Transaction[],
  settlements: Settlement[],
): Record<string, number> {
  const balance: Record<string, number> = Object.fromEntries(memberIds.map((id) => [id, 0]))
  const n = memberIds.length
  if (n < 2) return balance
  for (const t of transactions) {
    if (!t.shared || t.kind !== 'expense' || t.status !== 'confirmed' || !t.paid_by) continue
    if (!(t.paid_by in balance)) continue
    balance[t.paid_by]! += t.amount
    for (const id of memberIds) balance[id]! -= t.amount / n
  }
  for (const s of settlements) {
    if (s.from_user in balance) balance[s.from_user]! += s.amount
    if (s.to_user in balance) balance[s.to_user]! -= s.amount
  }
  for (const id of memberIds) balance[id] = cents(balance[id]!)
  return balance
}

export interface Transfer {
  from: string
  to: string
  amount: number
}

/** Menor lista de pagamentos que zera os saldos (quem mais deve paga quem mais tem a receber). */
export function settleUp(balances: Record<string, number>): Transfer[] {
  const debtors = Object.entries(balances)
    .filter(([, v]) => v < -0.004)
    .map(([id, v]) => ({ id, v: -v }))
    .sort((a, b) => b.v - a.v)
  const creditors = Object.entries(balances)
    .filter(([, v]) => v > 0.004)
    .map(([id, v]) => ({ id, v }))
    .sort((a, b) => b.v - a.v)
  const transfers: Transfer[] = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i]!
    const c = creditors[j]!
    const amount = cents(Math.min(d.v, c.v))
    if (amount > 0) transfers.push({ from: d.id, to: c.id, amount })
    d.v = cents(d.v - amount)
    c.v = cents(c.v - amount)
    if (d.v <= 0.004) i++
    if (c.v <= 0.004) j++
  }
  return transfers
}

export interface HoldingValue {
  /** Preço atual por unidade; null se ainda não carregou */
  price: number | null
  invested: number
  value: number | null
  profit: number | null
  /** Em %, ex.: 12.5 */
  profitPct: number | null
}

/** Valor atual de uma posição: cotação × quantidade, ou o valor manual na renda fixa. */
export function holdingValue(h: Holding, price: number | null | undefined): HoldingValue {
  const fixed = h.kind === 'fixed'
  const invested = cents(fixed ? h.avg_price : h.quantity * h.avg_price)
  const value = fixed
    ? (h.manual_value ?? h.avg_price)
    : price === null || price === undefined
      ? null
      : cents(h.quantity * price)
  const profit = value === null ? null : cents(value - invested)
  return {
    price: fixed ? null : (price ?? null),
    invested,
    value,
    profit,
    profitPct: profit === null || invested <= 0 ? null : (profit / invested) * 100,
  }
}
