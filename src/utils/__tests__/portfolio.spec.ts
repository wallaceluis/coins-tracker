import { describe, expect, it } from 'vitest'
import { computePositions, heldQuantity, isTrade, summarize, type Trade } from '../portfolio'

let n = 0
const trade = (over: Partial<Trade>): Trade => ({
  id: String(++n),
  kind: 'stock',
  assetId: 'PETR4',
  symbol: 'PETR4',
  name: 'Petrobras',
  side: 'buy',
  quantity: 100,
  price: 30,
  date: '2026-01-10',
  ...over,
})

describe('computePositions', () => {
  it('averages the price across buys', () => {
    const { open } = computePositions([
      trade({ quantity: 100, price: 30 }),
      trade({ quantity: 100, price: 40, date: '2026-02-01' }),
    ])
    expect(open).toHaveLength(1)
    expect(open[0]!.quantity).toBe(200)
    expect(open[0]!.avgPrice).toBe(35)
    expect(open[0]!.cost).toBe(7000)
  })

  it('keeps the average on sells and books the realized gain', () => {
    const { open, realized } = computePositions([
      trade({ quantity: 100, price: 30 }),
      trade({ quantity: 100, price: 40, date: '2026-02-01' }),
      trade({ side: 'sell', quantity: 50, price: 45, date: '2026-03-01' }),
    ])
    expect(open[0]!.quantity).toBe(150)
    expect(open[0]!.avgPrice).toBe(35)
    expect(realized).toBe(500)
  })

  it('applies trades by date, not by the order they were typed', () => {
    const { open, realized } = computePositions([
      trade({ side: 'sell', quantity: 100, price: 50, date: '2026-03-01' }),
      trade({ quantity: 100, price: 30, date: '2026-01-01' }),
    ])
    expect(open).toHaveLength(0)
    expect(realized).toBe(2000)
  })

  it('caps a sell at the quantity held and drops closed positions', () => {
    const { open, realized } = computePositions([
      trade({ quantity: 10, price: 30 }),
      trade({ side: 'sell', quantity: 15, price: 20, date: '2026-02-01' }),
    ])
    expect(open).toHaveLength(0)
    expect(realized).toBe(-100)
  })

  it('treats floating-point leftovers as a closed position', () => {
    const btc = { kind: 'crypto' as const, assetId: 'bitcoin', symbol: 'BTC', name: 'Bitcoin' }
    const { open } = computePositions([
      trade({ ...btc, quantity: 0.1, price: 500_000 }),
      trade({ ...btc, quantity: 0.2, price: 500_000 }),
      trade({ ...btc, side: 'sell', quantity: 0.3, price: 600_000, date: '2026-02-01' }),
    ])
    expect(open).toHaveLength(0)
  })

  it('keeps crypto and stocks with the same id apart', () => {
    const { open } = computePositions([
      trade({ assetId: 'X' }),
      trade({ kind: 'crypto', assetId: 'X' }),
    ])
    expect(open).toHaveLength(2)
  })
})

describe('heldQuantity', () => {
  it('returns what is left after sells', () => {
    const trades = [trade({ quantity: 100 }), trade({ side: 'sell', quantity: 30 })]
    expect(heldQuantity(trades, 'stock', 'PETR4')).toBe(70)
    expect(heldQuantity(trades, 'stock', 'VALE3')).toBe(0)
  })
})

describe('summarize', () => {
  const trades = [
    trade({ quantity: 100, price: 30 }),
    trade({ assetId: 'VALE3', symbol: 'VALE3', quantity: 10, price: 60 }),
    trade({ kind: 'crypto', assetId: 'bitcoin', symbol: 'BTC', quantity: 0.01, price: 400_000 }),
  ]

  it('values each position and the whole portfolio', () => {
    const prices = new Map([
      ['stock:PETR4', 36],
      ['stock:VALE3', 54],
      ['crypto:bitcoin', 500_000],
    ])
    const s = summarize(trades, prices)
    expect(s.value).toBe(3600 + 540 + 5000)
    expect(s.cost).toBe(3000 + 600 + 4000)
    expect(s.pnl).toBeCloseTo(1540)
    expect(s.unpriced).toBe(0)

    const [first, second, third] = s.positions
    expect(first!.symbol).toBe('BTC')
    expect(first!.pnlPercent).toBeCloseTo(25)
    expect(second!.symbol).toBe('PETR4')
    expect(second!.pnl).toBeCloseTo(600)
    expect(third!.pnlPercent).toBeCloseTo(-10)
    const weights = s.positions.reduce((sum, p) => sum + (p.weight ?? 0), 0)
    expect(weights).toBeCloseTo(100)
  })

  it('leaves positions without a quote out of the value and the return', () => {
    const s = summarize(trades, new Map([['stock:PETR4', 33]]))
    expect(s.value).toBe(3300)
    expect(s.pnl).toBeCloseTo(300)
    expect(s.pnlPercent).toBeCloseTo(10)
    expect(s.cost).toBe(7600)
    expect(s.unpriced).toBe(2)
    expect(s.positions[s.positions.length - 1]!.value).toBeNull()
  })

  it('handles an empty portfolio', () => {
    const s = summarize([], new Map())
    expect(s.positions).toEqual([])
    expect(s.pnlPercent).toBeNull()
  })
})

describe('isTrade', () => {
  it('accepts a well-formed trade and rejects broken ones', () => {
    expect(isTrade(trade({}))).toBe(true)
    expect(isTrade({ ...trade({}), quantity: 0 })).toBe(false)
    expect(isTrade({ ...trade({}), quantity: Number.NaN })).toBe(false)
    expect(isTrade({ ...trade({}), side: 'short' })).toBe(false)
    expect(isTrade({ ...trade({}), date: '10/01/2026' })).toBe(false)
    expect(isTrade(null)).toBe(false)
  })
})
