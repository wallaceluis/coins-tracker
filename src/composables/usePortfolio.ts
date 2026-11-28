import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import { useStorage } from '@vueuse/core'
import { fetchMarkets } from '@/services/coinGecko'
import { fetchStocks } from '@/services/quotesApi'
import type { Coin } from '@/types/market'
import { DEFAULT_TICKERS, type StockQuote } from '../../shared/stock'
import { isTrade, positionKey, summarize, type Trade } from '@/utils/portfolio'

/** A carteira aceita as 50 maiores criptos (o máximo que /api/markets devolve). */
export const PORTFOLIO_COINS = 50

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

/**
 * Carteira salva no navegador: operações, cotações em BRL e o resumo calculado.
 * Nada vai para o servidor além das mesmas consultas de cotação da tela principal.
 */
export function usePortfolio() {
  const trades = useStorage<Trade[]>('ct:portfolio', [])
  // Descarta o que estiver corrompido no localStorage em vez de quebrar a tela
  const saved: unknown = trades.value
  if (!Array.isArray(saved)) trades.value = []
  else if (!saved.every(isTrade)) trades.value = saved.filter(isTrade)

  const coins = shallowRef<Coin[]>([])
  const stockQuotes = shallowRef<StockQuote[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)
  const lastUpdated = ref<Date | null>(null)
  let controller: AbortController | null = null

  const heldTickers = () => [
    ...new Set(trades.value.filter((t) => t.kind === 'stock').map((t) => t.assetId)),
  ]

  async function refresh() {
    controller?.abort()
    controller = new AbortController()
    const signal = controller.signal
    loading.value = true
    try {
      const tickers = heldTickers()
      const defaults = DEFAULT_TICKERS as readonly string[]
      const extras = tickers.filter((t) => !defaults.includes(t))
      // Mesmas URLs da tela principal (padrões juntos, extras um a um): aproveita o cache da CDN
      const [market, base, ...rest] = await Promise.allSettled([
        fetchMarkets('BRL', PORTFOLIO_COINS, signal),
        fetchStocks(undefined, signal),
        ...extras.map((t) => fetchStocks([t], signal)),
      ])
      if (market!.status === 'fulfilled') coins.value = market!.value
      const quotes = [base!, ...rest].flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      if (quotes.length || base!.status === 'fulfilled') stockQuotes.value = quotes

      const failed = [market!, base!].find((r) => r.status === 'rejected')
      if (failed?.status === 'rejected') {
        if ((failed.reason as Error).name === 'AbortError') return
        error.value = (failed.reason as Error).message || 'request_failed'
      } else {
        error.value = null
      }
      lastUpdated.value = new Date()
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  const prices = computed(() => {
    const map = new Map<string, number>()
    for (const c of coins.value) map.set(positionKey('crypto', c.id), c.current_price)
    for (const q of stockQuotes.value) map.set(positionKey('stock', q.symbol), q.price)
    return map
  })

  const summary = computed(() => summarize(trades.value, prices.value))

  function addTrade(trade: Omit<Trade, 'id'>) {
    const isNewTicker =
      trade.kind === 'stock' && !trades.value.some((t) => t.assetId === trade.assetId)
    trades.value = [...trades.value, { ...trade, id: newId() }]
    if (isNewTicker) refresh()
  }

  function removeTrade(id: string) {
    trades.value = trades.value.filter((t) => t.id !== id)
  }

  /** Troca a carteira inteira pelo conteúdo importado; devolve quantas operações entraram. */
  function importTrades(data: unknown): number {
    if (!Array.isArray(data)) throw new Error('invalid_file')
    const valid = data.filter(isTrade)
    if (data.length && !valid.length) throw new Error('invalid_file')
    trades.value = valid
    refresh()
    return valid.length
  }

  onScopeDispose(() => controller?.abort())

  return {
    trades,
    coins,
    stockQuotes,
    summary,
    loading,
    error,
    lastUpdated,
    refresh,
    addTrade,
    removeTrade,
    importTrades,
  }
}
