<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { MagnifyingGlassIcon } from '@heroicons/vue/24/outline'
import type { AssetKind } from '@/types/asset'
import type { Coin } from '@/types/market'
import { fetchStocks } from '@/services/quotesApi'
import { heldQuantity, type Trade } from '@/utils/portfolio'
import { formatAmount, formatPrice } from '@/utils/formatters'
import { TICKER_PATTERN, type StockQuote } from '../../shared/stock'

const props = defineProps<{ coins: Coin[]; stockQuotes: StockQuote[]; trades: Trade[] }>()
const emit = defineEmits<{ add: [trade: Omit<Trade, 'id'>] }>()
const { t, locale } = useI18n()

/** Data de hoje no fuso de quem está usando, como AAAA-MM-DD */
const today = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

const kind = ref<AssetKind>('stock')
const side = ref<'buy' | 'sell'>('buy')
const coinId = ref('')
const tickerInput = ref('')
const stock = ref<StockQuote | null>(null)
const lookup = ref<'idle' | 'loading' | 'notFound' | 'error'>('idle')
const quantity = ref<number | null>(null)
const price = ref<number | null>(null)
const date = ref(today())
const formError = ref('')

const coin = computed(() => props.coins.find((c) => c.id === coinId.value) ?? null)

/** Ativo escolhido, no formato da operação */
const asset = computed(() => {
  if (kind.value === 'crypto') {
    const c = coin.value
    return c
      ? { assetId: c.id, symbol: c.symbol.toUpperCase(), name: c.name, price: c.current_price }
      : null
  }
  const s = stock.value
  return s ? { assetId: s.symbol, symbol: s.symbol, name: s.name, price: s.price } : null
})

const held = computed(() =>
  asset.value ? heldQuantity(props.trades, kind.value, asset.value.assetId) : 0,
)

// Ao trocar de ativo, sugere o preço atual
watch(
  () => asset.value?.assetId,
  () => {
    price.value = asset.value ? asset.value.price : null
    formError.value = ''
  },
)
watch(kind, () => {
  formError.value = ''
  if (kind.value === 'crypto' && !coinId.value && props.coins[0]) coinId.value = props.coins[0].id
})

async function findTicker() {
  const ticker = tickerInput.value.trim().toUpperCase()
  tickerInput.value = ticker
  stock.value = null
  if (!TICKER_PATTERN.test(ticker)) {
    lookup.value = 'notFound'
    return
  }
  const known = props.stockQuotes.find((q) => q.symbol === ticker)
  if (known) {
    stock.value = known
    lookup.value = 'idle'
    return
  }
  lookup.value = 'loading'
  try {
    const [quote] = await fetchStocks([ticker])
    stock.value = quote ?? null
    lookup.value = quote ? 'idle' : 'notFound'
  } catch {
    lookup.value = 'error'
  }
}

const total = computed(() =>
  quantity.value && price.value !== null ? quantity.value * price.value : null,
)

function submit() {
  formError.value = ''
  if (!asset.value) {
    formError.value = t('pfPickAsset')
    return
  }
  if (!quantity.value || quantity.value <= 0 || price.value === null || price.value < 0) {
    formError.value = t('pfInvalidValues')
    return
  }
  if (side.value === 'sell' && quantity.value > held.value + 1e-9) {
    formError.value = t('pfSellTooMuch', { held: formatAmount(held.value, locale.value) })
    return
  }
  if (!date.value || date.value > today()) {
    formError.value = t('pfInvalidDate')
    return
  }
  const { assetId, symbol, name } = asset.value
  emit('add', {
    kind: kind.value,
    assetId,
    symbol,
    name,
    side: side.value,
    quantity: quantity.value,
    price: price.value,
    date: date.value,
  })
  quantity.value = null
}
</script>

<template>
  <form class="panel p-5 space-y-4" @submit.prevent="submit">
    <h2 class="font-semibold">{{ t('pfAddTrade') }}</h2>

    <div class="flex flex-wrap gap-2">
      <div class="segmented">
        <button
          v-for="k in ['stock', 'crypto'] as const"
          :key="k"
          type="button"
          :class="{ active: kind === k }"
          :aria-pressed="kind === k"
          @click="kind = k"
        >
          {{ t(k === 'crypto' ? 'tabCrypto' : 'tabStocks') }}
        </button>
      </div>
      <div class="segmented">
        <button
          v-for="s in ['buy', 'sell'] as const"
          :key="s"
          type="button"
          :class="{ active: side === s }"
          :aria-pressed="side === s"
          @click="side = s"
        >
          {{ t(s === 'buy' ? 'pfBuy' : 'pfSell') }}
        </button>
      </div>
    </div>

    <label v-if="kind === 'crypto'" class="block">
      <span class="text-xs text-muted">{{ t('pfAsset') }}</span>
      <select v-model="coinId" class="field mt-1 py-2.5" required>
        <option value="" disabled>{{ t('pfPickAsset') }}</option>
        <option v-for="c in coins" :key="c.id" :value="c.id">
          {{ c.name }} ({{ c.symbol.toUpperCase() }})
        </option>
      </select>
    </label>

    <div v-else>
      <label class="block">
        <span class="text-xs text-muted">{{ t('pfTicker') }}</span>
        <span class="mt-1 flex gap-2">
          <input
            v-model="tickerInput"
            type="text"
            inputmode="text"
            autocapitalize="characters"
            autocomplete="off"
            placeholder="PETR4"
            class="field py-2.5 uppercase"
            @keydown.enter.prevent="findTicker"
            @blur="tickerInput && tickerInput.toUpperCase() !== stock?.symbol && findTicker()"
          />
          <button
            type="button"
            class="icon-btn h-auto w-11 shrink-0"
            :aria-label="t('pfFindTicker')"
            @click="findTicker"
          >
            <MagnifyingGlassIcon class="w-4 h-4" />
          </button>
        </span>
      </label>
      <p class="text-xs mt-1" :class="lookup === 'idle' ? 'text-muted' : 'text-down'" role="status">
        <template v-if="lookup === 'loading'">{{ t('pfSearching') }}</template>
        <template v-else-if="lookup === 'notFound'">
          {{ t('tickerNotFound', { ticker: tickerInput }) }}
        </template>
        <template v-else-if="lookup === 'error'">{{ t('errGeneric') }}</template>
        <template v-else-if="stock">
          {{ stock.name }} · {{ formatPrice(stock.price, 'BRL', locale) }}
        </template>
      </p>
    </div>

    <div class="grid grid-cols-2 gap-3">
      <label class="block">
        <span class="text-xs text-muted">{{ t('pfQuantity') }}</span>
        <input
          v-model.number="quantity"
          type="number"
          min="0"
          step="any"
          required
          class="field mt-1 py-2.5 tabular-nums"
        />
      </label>
      <label class="block">
        <span class="text-xs text-muted">{{ t('pfUnitPrice') }}</span>
        <span class="relative mt-1 block">
          <input
            v-model.number="price"
            type="number"
            min="0"
            step="any"
            required
            class="field pr-12 py-2.5 tabular-nums"
          />
          <span class="unit">BRL</span>
        </span>
      </label>
    </div>

    <label class="block">
      <span class="text-xs text-muted">{{ t('pfDate') }}</span>
      <input v-model="date" type="date" :max="today()" required class="field mt-1 py-2.5" />
    </label>

    <p class="text-xs text-muted tabular-nums">
      <template v-if="total !== null">
        {{ t('pfTotal') }}: {{ formatPrice(total, 'BRL', locale) }}
      </template>
      <template v-if="asset && held">
        <template v-if="total !== null"> · </template>
        {{ t('pfHeld', { held: formatAmount(held, locale) }) }}
      </template>
    </p>

    <p v-if="formError" class="text-sm text-down" role="alert">{{ formError }}</p>

    <button type="submit" class="btn w-full py-2.5">
      {{ t(side === 'buy' ? 'pfSaveBuy' : 'pfSaveSell') }}
    </button>
  </form>
</template>
