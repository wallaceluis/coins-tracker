import { describe, expect, it } from 'vitest'
import {
  budgetRows,
  holdingValue,
  memberBalances,
  monthOf,
  monthSummary,
  settleUp,
  shiftMonth,
  today,
} from '../calc'
import type { Category, Holding, Settlement, Transaction } from '../types'

const tx = (over: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36),
  workspace_id: 'w',
  kind: 'expense',
  amount: 10,
  description: '',
  category_id: null,
  account_id: null,
  paid_by: 'a',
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

const cat = (id: string, budget: number | null = null): Category => ({
  id,
  workspace_id: 'w',
  name: id,
  kind: 'expense',
  color: '#000',
  monthly_budget: budget,
})

describe('dates', () => {
  it('handles months and local today', () => {
    expect(monthOf('2026-11-28')).toBe('2026-11')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('monthSummary', () => {
  it('sums only confirmed transactions of the month', () => {
    const s = monthSummary(
      [
        tx({ kind: 'income', amount: 5000 }),
        tx({ amount: 120.5, category_id: 'food' }),
        tx({ amount: 79.5, category_id: 'food' }),
        tx({ amount: 30 }),
        tx({ amount: 999, status: 'pending' }),
        tx({ amount: 999, date: '2026-10-31' }),
      ],
      '2026-11',
    )
    expect(s).toMatchObject({
      income: 5000,
      expense: 230,
      balance: 4770,
      byCategory: { food: 200, '': 30 },
    })
  })

  it('lists budgets by weight', () => {
    const s = monthSummary([tx({ amount: 150, category_id: 'food' })], '2026-11')
    const rows = budgetRows([cat('food', 300), cat('fun', 100), cat('empty')], s)
    expect(rows.map((r) => [r.category.id, r.spent, r.ratio])).toEqual([
      ['food', 150, 0.5],
      ['fun', 0, 0],
    ])
  })
})

describe('splitting', () => {
  const members = ['a', 'b']

  it('splits shared expenses equally and ignores private ones', () => {
    const balances = memberBalances(
      members,
      [
        tx({ amount: 100, shared: true, paid_by: 'a' }),
        tx({ amount: 40, shared: false, paid_by: 'b' }),
      ],
      [],
    )
    expect(balances).toEqual({ a: 50, b: -50 })
    expect(settleUp(balances)).toEqual([{ from: 'b', to: 'a', amount: 50 }])
  })

  it('counts settlements already paid', () => {
    const paid: Settlement = {
      id: 's',
      workspace_id: 'w',
      from_user: 'b',
      to_user: 'a',
      amount: 50,
      date: '',
    }
    const balances = memberBalances(
      members,
      [tx({ amount: 100, shared: true, paid_by: 'a' })],
      [paid],
    )
    expect(balances).toEqual({ a: 0, b: 0 })
    expect(settleUp(balances)).toEqual([])
  })

  it('works with three people and rounding', () => {
    const balances = memberBalances(
      ['a', 'b', 'c'],
      [tx({ amount: 100, shared: true, paid_by: 'a' })],
      [],
    )
    expect(balances).toEqual({ a: 66.67, b: -33.33, c: -33.33 })
    expect(settleUp(balances)).toEqual([
      { from: 'b', to: 'a', amount: 33.33 },
      { from: 'c', to: 'a', amount: 33.33 },
    ])
  })

  it('has nothing to split with a single member', () => {
    expect(memberBalances(['a'], [tx({ shared: true })], [])).toEqual({ a: 0 })
  })
})

describe('holdingValue', () => {
  const base: Holding = {
    id: 'h',
    workspace_id: 'w',
    kind: 'stock',
    symbol: 'PETR4',
    name: '',
    quantity: 100,
    avg_price: 30,
    manual_value: null,
    owner_id: null,
  }

  it('values listed assets by the current price', () => {
    expect(holdingValue(base, 36)).toEqual({
      price: 36,
      invested: 3000,
      value: 3600,
      profit: 600,
      profitPct: 20,
    })
    expect(holdingValue(base, null).value).toBeNull()
  })

  it('uses the manual value for fixed income', () => {
    const cdb = {
      ...base,
      kind: 'fixed' as const,
      quantity: 1,
      avg_price: 1000,
      manual_value: 1100,
    }
    expect(holdingValue(cdb, undefined)).toMatchObject({ invested: 1000, value: 1100, profit: 100 })
  })
})
