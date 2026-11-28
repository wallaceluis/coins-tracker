/**
 * Regras de contas, cartões e lançamentos futuros. Tudo aqui é puro (sem Vue nem rede),
 * para ser testado direto em src/finance/__tests__/ledger.spec.ts.
 */
import { monthOf, shiftMonth, today } from './calc'
import type { Account, Transaction } from './types'

const cents = (n: number) => Math.round(n * 100) / 100
const dayOf = (date: string) => Number(date.slice(8, 10))

/** Último dia do mês 'AAAA-MM' (28 a 31). */
export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(y, m, 0).getDate()
}

/** 'AAAA-MM' + dia, limitado ao fim do mês (dia 31 em fevereiro vira 28 ou 29). */
export function dateIn(month: string, day: number): string {
  return `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`
}

/**
 * Fatura em que uma compra no cartão cai, identificada pelo mês do vencimento.
 *
 * Ex.: fecha dia 3 e vence dia 10. Compra em 02/11 entra na fatura que fecha 03/11 e vence 10/11
 * ('2026-11'). Compra em 05/11 já pega a próxima ('2026-12').
 * Se o vencimento vem antes do fechamento no calendário (fecha 25, vence 5), a fatura que fecha
 * em novembro só vence em dezembro.
 */
export function invoiceMonthFor(date: string, closingDay: number, dueDay: number): string {
  const month = monthOf(date)
  const closing = Math.min(closingDay, daysInMonth(month))
  const closingMonth = dayOf(date) <= closing ? month : shiftMonth(month, 1)
  return dueDay > closingDay ? closingMonth : shiftMonth(closingMonth, 1)
}

/** Datas de fechamento e vencimento da fatura de um mês. */
export function invoiceDates(month: string, closingDay: number, dueDay: number) {
  const closingMonth = dueDay > closingDay ? month : shiftMonth(month, -1)
  return { closing: dateIn(closingMonth, closingDay), due: dateIn(month, dueDay) }
}

/**
 * Divide um valor em N parcelas de centavos inteiros. A diferença do arredondamento
 * vai na primeira parcela, como fazem as maquininhas (100 / 3 = 33,34 + 33,33 + 33,33).
 */
export function splitInstallments(total: number, n: number): number[] {
  const totalCents = Math.round(total * 100)
  const base = Math.floor(totalCents / n)
  const rest = totalCents - base * n
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? rest : 0)) / 100)
}

/** Datas das parcelas: mesmo dia do mês da primeira, nos meses seguintes. */
export function installmentDates(first: string, n: number): string[] {
  const day = dayOf(first)
  return Array.from({ length: n }, (_, i) => dateIn(shiftMonth(monthOf(first), i), day))
}

/** Só o que já é real: confirmado (não pendente de revisão) e efetivado (pago/recebido). */
const settled = (t: Transaction) => t.status === 'confirmed' && t.paid

export interface AccountBalance {
  account: Account
  /** Saldo atual. No cartão, negativo = quanto está sendo usado do limite */
  balance: number
  /** Saldo contando também o que está a pagar/receber até o fim do mês */
  projected: number
  /** Cartão: limite disponível */
  available: number | null
}

/**
 * Saldo de cada conta: saldo inicial + receitas − despesas ± transferências.
 * No cartão a mesma conta funciona ao contrário: as compras deixam o saldo negativo
 * e o pagamento da fatura (uma transferência para o cartão) traz de volta.
 */
export function accountBalances(
  accounts: Account[],
  transactions: Transaction[],
  until = today(),
): AccountBalance[] {
  const endOfMonth = dateIn(monthOf(until), 31)
  return accounts.map((account) => {
    let balance = account.opening_balance
    let projected = account.opening_balance
    // Cartão: o banco bloqueia no limite a compra inteira, inclusive as parcelas futuras
    let committed = account.opening_balance
    for (const t of transactions) {
      if (t.status !== 'confirmed') continue
      let delta = 0
      if (t.kind === 'income' && t.account_id === account.id) delta = t.amount
      else if (t.kind === 'expense' && t.account_id === account.id) delta = -t.amount
      else if (t.kind === 'transfer') {
        if (t.account_id === account.id) delta -= t.amount
        if (t.to_account_id === account.id) delta += t.amount
      }
      if (!delta) continue
      if (settled(t) && t.date <= until) balance += delta
      if (t.date <= endOfMonth) projected += delta
      // Compras (de qualquer data) ocupam o limite; pagamentos só liberam quando efetivados
      if (delta < 0 || settled(t)) committed += delta
    }
    const available =
      account.kind === 'credit' && account.credit_limit !== null
        ? cents(account.credit_limit + Math.min(0, committed))
        : null
    return { account, balance: cents(balance), projected: cents(projected), available }
  })
}

export type InvoiceStatus = 'open' | 'closed' | 'paid' | 'overdue' | 'future'

export interface Invoice {
  month: string
  closing: string
  due: string
  items: Transaction[]
  total: number
  /** Pagamentos já feitos para esta fatura */
  paidAmount: number
  remaining: number
  status: InvoiceStatus
}

/** Fatura de um cartão num mês: compras, pagamentos e situação (aberta, fechada, paga, vencida). */
export function invoiceFor(
  card: Account,
  transactions: Transaction[],
  month: string,
  now = today(),
): Invoice {
  const closingDay = card.closing_day ?? 1
  const dueDay = card.due_day ?? 10
  const { closing, due } = invoiceDates(month, closingDay, dueDay)
  const invoiceOf = (t: Transaction) =>
    t.invoice_month ?? invoiceMonthFor(t.date, closingDay, dueDay)

  const items = transactions.filter(
    (t) =>
      t.status === 'confirmed' &&
      t.account_id === card.id &&
      t.kind !== 'transfer' &&
      invoiceOf(t) === month,
  )
  // Estornos e reembolsos no cartão (receitas) abatem a fatura
  const total = cents(items.reduce((s, t) => s + (t.kind === 'expense' ? t.amount : -t.amount), 0))
  const paidAmount = cents(
    transactions
      .filter(
        (t) =>
          t.kind === 'transfer' &&
          t.to_account_id === card.id &&
          t.status === 'confirmed' &&
          t.paid &&
          (t.invoice_month ?? monthOf(t.date)) === month,
      )
      .reduce((s, t) => s + t.amount, 0),
  )
  const remaining = cents(Math.max(0, total - paidAmount))
  // A fatura começa a receber compras no dia seguinte ao fechamento da anterior
  const previousClosing = invoiceDates(shiftMonth(month, -1), closingDay, dueDay).closing
  let status: InvoiceStatus
  if (total > 0 && remaining <= 0) status = 'paid'
  else if (now <= previousClosing) status = 'future'
  else if (now <= closing) status = 'open'
  else if (now > due && remaining > 0) status = 'overdue'
  else status = 'closed'
  return { month, closing, due, items, total, paidAmount, remaining, status }
}

export interface Bill {
  tx: Transaction
  /** Dias até o vencimento (negativo = atrasada) */
  daysLeft: number
}

/** Contas a pagar e a receber em aberto, das atrasadas para as mais distantes. */
export function openBills(transactions: Transaction[], now = today()): Bill[] {
  const ms = (d: string) => new Date(`${d}T12:00:00`).getTime()
  return transactions
    .filter((t) => t.status === 'confirmed' && !t.paid && t.kind !== 'transfer')
    .map((tx) => ({ tx, daysLeft: Math.round((ms(tx.date) - ms(now)) / 86_400_000) }))
    .sort((a, b) => a.daysLeft - b.daysLeft)
}

export interface MonthPoint {
  month: string
  income: number
  expense: number
}

/** Receitas e despesas dos últimos N meses (para o gráfico de barras dos relatórios). */
export function monthlySeries(transactions: Transaction[], lastMonth: string, n = 6): MonthPoint[] {
  const months = Array.from({ length: n }, (_, i) => shiftMonth(lastMonth, i - n + 1))
  const points = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0 }]))
  for (const t of transactions) {
    const p = points.get(monthOf(t.date))
    if (!p || t.status !== 'confirmed' || t.kind === 'transfer') continue
    if (t.kind === 'income') p.income += t.amount
    else p.expense += t.amount
  }
  return [...points.values()].map((p) => ({
    ...p,
    income: cents(p.income),
    expense: cents(p.expense),
  }))
}
