import { ref, watch, type Ref } from 'vue'
import { fetchStocks } from '@/services/quotesApi'
import { fetchCryptoHistory, fetchMarkets } from '@/services/coinGecko'
import type { Coin } from '@/types/market'
import type { Holding } from './types'

export const priceKey = (h: Pick<Holding, 'kind' | 'symbol'>) => `${h.kind}:${h.symbol}`

/** Top 50 cripto em BRL, para sugerir na busca e cotar sem chamada extra. */
const coins = ref<Coin[]>([])
let coinsPromise: Promise<Coin[]> | null = null
export function loadCoins() {
  coinsPromise ??= fetchMarkets('BRL', 50)
    .then((list) => (coins.value = list))
    .catch(() => {
      coinsPromise = null
      return []
    })
  return coinsPromise
}

/**
 * Cotações em BRL das posições da carteira, pelas mesmas APIs do painel de mercado
 * (/api/quotes para a B3 e /api/markets ou /api/crypto-history para cripto).
 */
export function usePrices(holdings: Ref<Holding[]>) {
  const prices = ref<Record<string, number>>({})
  const loading = ref(false)

  async function refresh() {
    const list = holdings.value.filter((h) => h.kind !== 'fixed')
    if (!list.length) return
    loading.value = true
    const next: Record<string, number> = {}
    const tickers = [...new Set(list.filter((h) => h.kind === 'stock').map((h) => h.symbol))]
    const cryptoIds = [...new Set(list.filter((h) => h.kind === 'crypto').map((h) => h.symbol))]

    // Um papel por chamada: cada URL é igual para todo mundo e o cache da CDN aproveita
    const stockJobs = tickers.map((t) =>
      fetchStocks([t])
        .then(([q]) => {
          if (q) next[`stock:${t}`] = q.price
        })
        .catch(() => {}),
    )
    const top = cryptoIds.length ? await loadCoins() : []
    const cryptoJobs = cryptoIds.map(async (id) => {
      const coin = top.find((c) => c.id === id)
      if (coin) {
        next[`crypto:${id}`] = coin.current_price
        return
      }
      const series = await fetchCryptoHistory(id, 'BRL', 30).catch(() => [])
      const last = series[series.length - 1]
      if (last) next[`crypto:${id}`] = last
    })
    await Promise.all([...stockJobs, ...cryptoJobs])
    prices.value = { ...prices.value, ...next }
    loading.value = false
  }

  watch(
    () => holdings.value.map(priceKey).sort().join(','),
    () => refresh(),
    { immediate: true },
  )

  return { prices, loading, refresh, coins }
}
