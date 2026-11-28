import { describe, expect, it } from 'vitest'
import {
  accountBalances,
  dateIn,
  installmentDates,
  invoiceDates,
  invoiceFor,
  invoiceMonthFor,
  monthlySeries,
  openBills,
  splitInstallments,
} from '../ledger'
import { monthSummary } from '../calc'
import type { Account, Transaction } from '../types'

const account = (over: Partial<Account> = {}): Account => ({
  id: 'acc',
  workspace_id: 'w',
  name: 'Conta',
  kind: 'checking',
  opening_balance: 0,
  color: '#000',
  credit_limit: null,
  closing_day: null,
  due_day: null,
  archived: false,
  ...over,
})

let seq = 0
const tx = (over: Partial<Transaction>): Transaction => ({
  id: `t${seq++}`,
  workspace_id: 'w',
  kind: 'expense',
  amount: 10,
  description: '',
  category_id: null,
  account_id: 'acc',
  paid_by: null,
  shared: false,
  date: '2026-11-10',
  status: 'confirmed',
  source: 'manual',
  raw_text: null,
  created_at: '',
  to_account_id: null,
  paid: true,
  invoice_month: null,
  installment_group: null,
  installment_no: null,
  installment_total: null,
  recurrence_id: null,
  ...over,
})

describe('dates', () => {
  it('clamps the day to the end of the month', () => {
    expect(dateIn('2026-02', 31)).toBe('2026-02-28')
    expect(dateIn('2028-02', 30)).toBe('2028-02-29')
    expect(dateIn('2026-11', 5)).toBe('2026-11-05')
  })
})

describe('credit card invoices', () => {
  it('puts a purchase on the invoice by closing day', () => {
    // fecha dia 3, vence dia 10
    expect(invoiceMonthFor('2026-11-02', 3, 10)).toBe('2026-11')
    expect(invoiceMonthFor('2026-11-03', 3, 10)).toBe('2026-11')
    expect(invoiceMonthFor('2026-11-04', 3, 10)).toBe('2026-12')
    expect(invoiceMonthFor('2026-12-20', 3, 10)).toBe('2027-01')
  })

  it('handles a due day before the closing day', () => {
    // fecha dia 25, vence dia 5 do mês seguinte
    expect(invoiceMonthFor('2026-11-20', 25, 5)).toBe('2026-12')
    expect(invoiceMonthFor('2026-11-26', 25, 5)).toBe('2027-01')
    expect(invoiceDates('2026-12', 25, 5)).toEqual({ closing: '2026-11-25', due: '2026-12-05' })
  })

  it('totals purchases, refunds and payments of an invoice', () => {
    const card = account({
      id: 'card',
      kind: 'credit',
      credit_limit: 5000,
      closing_day: 3,
      due_day: 10,
    })
    const list = [
      tx({ account_id: 'card', amount: 100, date: '2026-11-01' }),
      tx({ account_id: 'card', amount: 50, date: '2026-10-20' }),
      tx({ account_id: 'card', amount: 999, date: '2026-11-05' }), // próxima fatura
      tx({ account_id: 'card', kind: 'income', amount: 20, date: '2026-10-25' }), // estorno
      tx({
        kind: 'transfer',
        account_id: 'acc',
        to_account_id: 'card',
        amount: 30,
        invoice_month: '2026-11',
      }),
    ]
    const inv = invoiceFor(card, list, '2026-11', '2026-11-08')
    expect(inv).toMatchObject({
      closing: '2026-11-03',
      due: '2026-11-10',
      total: 130,
      paidAmount: 30,
      remaining: 100,
      status: 'closed',
    })
    expect(inv.items).toHaveLength(3)
    expect(invoiceFor(card, list, '2026-11', '2026-11-11').status).toBe('overdue')
    expect(invoiceFor(card, list, '2026-11', '2026-11-02').status).toBe('open')
    expect(invoiceFor(card, list, '2026-12', '2026-11-02').status).toBe('future')
  })

  it('marks an invoice paid when payments cover it', () => {
    const card = account({ id: 'card', kind: 'credit', closing_day: 3, due_day: 10 })
    const list = [
      tx({ account_id: 'card', amount: 100, date: '2026-11-01' }),
      tx({ kind: 'transfer', to_account_id: 'card', amount: 100, invoice_month: '2026-11' }),
    ]
    expect(invoiceFor(card, list, '2026-11', '2026-11-20').status).toBe('paid')
  })
})

describe('installments', () => {
  it('splits cents with the remainder on the first one', () => {
    expect(splitInstallments(100, 3)).toEqual([33.34, 33.33, 33.33])
    expect(splitInstallments(1200, 12)).toEqual(Array(12).fill(100))
    expect(splitInstallments(10, 3).reduce((a, b) => a + b, 0)).toBeCloseTo(10)
  })

  it('keeps the day across months', () => {
    expect(installmentDates('2026-11-30', 4)).toEqual([
      '2026-11-30',
      '2026-12-30',
      '2027-01-30',
      '2027-02-28',
    ])
  })
})

describe('accountBalances', () => {
  it('adds income, subtracts expenses and moves transfers', () => {
    const checking = account({ id: 'acc', opening_balance: 1000 })
    const card = account({ id: 'card', kind: 'credit', credit_limit: 2000 })
    const list = [
      tx({ kind: 'income', amount: 500 }),
      tx({ amount: 200 }),
      tx({ account_id: 'card', amount: 300 }),
      tx({ kind: 'transfer', account_id: 'acc', to_account_id: 'card', amount: 300 }),
      tx({ amount: 50, paid: false, date: '2026-11-25' }), // a pagar: só no projetado
      tx({ amount: 70, status: 'pending' }), // em revisão: ignorado
    ]
    const [a, c] = accountBalances([checking, card], list, '2026-11-20')
    expect(a).toMatchObject({ balance: 1000, projected: 950, available: null })
    expect(c).toMatchObject({ balance: 0, available: 2000 })
  })

  it('shows the used credit limit', () => {
    const card = account({ id: 'card', kind: 'credit', credit_limit: 2000 })
    const [c] = accountBalances([card], [tx({ account_id: 'card', amount: 450 })], '2026-11-20')
    expect(c).toMatchObject({ balance: -450, available: 1550 })
  })

  it('blocks future installments on the card limit', () => {
    const card = account({ id: 'card', kind: 'credit', credit_limit: 5000 })
    const list = [
      tx({ account_id: 'card', amount: 100, date: '2026-11-28' }),
      tx({ account_id: 'card', amount: 100, date: '2026-12-28' }),
      tx({ account_id: 'card', amount: 100, date: '2027-01-28' }),
    ]
    const [c] = accountBalances([card], list, '2026-11-28')
    expect(c).toMatchObject({ balance: -100, available: 4700 })
  })
})

describe('bills and reports', () => {
  it('lists open bills, overdue first', () => {
    const bills = openBills(
      [
        tx({ id: 'later', paid: false, date: '2026-11-30' }),
        tx({ id: 'late', paid: false, date: '2026-11-01' }),
        tx({ id: 'done', paid: true }),
      ],
      '2026-11-10',
    )
    expect(bills.map((b) => [b.tx.id, b.daysLeft])).toEqual([
      ['late', -9],
      ['later', 20],
    ])
  })

  it('builds the monthly series without transfers', () => {
    const series = monthlySeries(
      [
        tx({ kind: 'income', amount: 1000, date: '2026-10-05' }),
        tx({ amount: 300, date: '2026-11-05' }),
        tx({ kind: 'transfer', to_account_id: 'x', amount: 999, date: '2026-11-05' }),
      ],
      '2026-11',
      3,
    )
    expect(series).toEqual([
      { month: '2026-09', income: 0, expense: 0 },
      { month: '2026-10', income: 1000, expense: 0 },
      { month: '2026-11', income: 0, expense: 300 },
    ])
  })

  it('keeps transfers out of the month summary and tracks what is open', () => {
    const s = monthSummary(
      [
        tx({ amount: 100 }),
        tx({ amount: 40, paid: false }),
        tx({ kind: 'income', amount: 500, paid: false }),
        tx({ kind: 'transfer', to_account_id: 'x', amount: 999 }),
      ],
      '2026-11',
    )
    expect(s).toMatchObject({ income: 500, expense: 140, toPay: 40, toReceive: 500 })
  })
})
