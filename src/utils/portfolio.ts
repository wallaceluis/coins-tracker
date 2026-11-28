import type { AssetKind } from '@/types/asset'

/** Uma compra ou venda registrada pela pessoa. Valores sempre em reais. */
export interface Trade {
  id: string
  kind: AssetKind
  /** id CoinGecko (bitcoin) ou ticker (PETR4) */
  assetId: string
  /** símbolo de exibição (BTC, PETR4) */
  symbol: string
  name: string
  side: 'buy' | 'sell'
  quantity: number
  /** preço unitário pago ou recebido, em BRL */
  price: number
  /** AAAA-MM-DD */
  date: string
}

/** Posição atual de um ativo, pelo método do preço médio (o mesmo da Receita). */
export interface Position {
  key: string
  kind: AssetKind
  assetId: string
  symbol: string
  name: string
  quantity: number
  avgPrice: number
  /** quantidade × preço médio */
  cost: number
  /** lucro ou prejuízo já realizado nas vendas */
  realized: number
}

export interface ValuedPosition extends Position {
  price: number | null
  value: number | null
  pnl: number | null
  pnlPercent: number | null
  /** % do patrimônio (0 a 100) */
  weight: number | null
}

export interface PortfolioSummary {
  positions: ValuedPosition[]
  /** valor de mercado das posições com cotação */
  value: number
  cost: number
  /** lucro não realizado das posições com cotação */
  pnl: number
  pnlPercent: number | null
  realized: number
  /** posições sem cotação no momento (entram no custo, não no valor) */
  unpriced: number
}

/** Abaixo disso a quantidade é resto de arredondamento (ex.: 0.1 + 0.2 BTC). */
const EPSILON = 1e-9

export const positionKey = (kind: AssetKind, assetId: string) => `${kind}:${assetId}`

/** Ordem cronológica estável: por data e, no mesmo dia, pela ordem de cadastro. */
function chronological(trades: Trade[]): Trade[] {
  return trades
    .map((t, i) => ({ t, i }))
    .sort((a, b) => a.t.date.localeCompare(b.t.date) || a.i - b.i)
    .map(({ t }) => t)
}

/**
 * Consolida as operações em posições. Compras recalculam o preço médio; vendas não mexem
 * nele e geram lucro realizado. Uma venda maior que a posição é limitada ao que existe.
 * Ativos zerados saem da lista, mas o lucro realizado deles continua no resumo.
 */
export function computePositions(trades: Trade[]): { open: Position[]; realized: number } {
  const map = new Map<string, Position>()
  let realized = 0

  for (const t of chronological(trades)) {
    const key = positionKey(t.kind, t.assetId)
    const p = map.get(key) ?? {
      key,
      kind: t.kind,
      assetId: t.assetId,
      symbol: t.symbol,
      name: t.name,
      quantity: 0,
      avgPrice: 0,
      cost: 0,
      realized: 0,
    }
    if (t.side === 'buy') {
      const quantity = p.quantity + t.quantity
      p.avgPrice = (p.quantity * p.avgPrice + t.quantity * t.price) / quantity
      p.quantity = quantity
    } else {
      const sold = Math.min(t.quantity, p.quantity)
      const gain = sold * (t.price - p.avgPrice)
      p.realized += gain
      realized += gain
      p.quantity -= sold
      if (p.quantity < EPSILON) {
        p.quantity = 0
        p.avgPrice = 0
      }
    }
    p.cost = p.quantity * p.avgPrice
    map.set(key, p)
  }

  const open = [...map.values()].filter((p) => p.quantity > 0)
  return { open, realized }
}

/** Quanto do ativo a pessoa tem hoje (para limitar o campo de venda). */
export function heldQuantity(trades: Trade[], kind: AssetKind, assetId: string): number {
  const key = positionKey(kind, assetId)
  return computePositions(trades).open.find((p) => p.key === key)?.quantity ?? 0
}

/** Aplica as cotações atuais (em BRL) e calcula lucro, rentabilidade e peso de cada posição. */
export function summarize(trades: Trade[], prices: Map<string, number>): PortfolioSummary {
  const { open, realized } = computePositions(trades)

  const priced = open.map((p) => {
    const price = prices.get(p.key) ?? null
    const value = price === null ? null : price * p.quantity
    const pnl = value === null ? null : value - p.cost
    return {
      ...p,
      price,
      value,
      pnl,
      pnlPercent: pnl === null || !p.cost ? null : (pnl / p.cost) * 100,
      weight: null as number | null,
    }
  })

  const value = priced.reduce((s, p) => s + (p.value ?? 0), 0)
  const pricedCost = priced.reduce((s, p) => s + (p.value === null ? 0 : p.cost), 0)
  const pnl = value - pricedCost
  for (const p of priced) p.weight = p.value === null || !value ? null : (p.value / value) * 100

  return {
    positions: priced.sort((a, b) => (b.value ?? -1) - (a.value ?? -1)),
    value,
    cost: priced.reduce((s, p) => s + p.cost, 0),
    pnl,
    pnlPercent: pricedCost ? (pnl / pricedCost) * 100 : null,
    realized,
    unpriced: priced.filter((p) => p.value === null).length,
  }
}

/** Confere um item lido do navegador ou de um arquivo importado. */
export function isTrade(x: unknown): x is Trade {
  if (!x || typeof x !== 'object') return false
  const t = x as Record<string, unknown>
  return (
    typeof t.id === 'string' &&
    (t.kind === 'crypto' || t.kind === 'stock') &&
    typeof t.assetId === 'string' &&
    t.assetId.length > 0 &&
    typeof t.symbol === 'string' &&
    typeof t.name === 'string' &&
    (t.side === 'buy' || t.side === 'sell') &&
    typeof t.quantity === 'number' &&
    Number.isFinite(t.quantity) &&
    t.quantity > 0 &&
    typeof t.price === 'number' &&
    Number.isFinite(t.price) &&
    t.price >= 0 &&
    typeof t.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(t.date)
  )
}
