<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowPathIcon, PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { holdingValue } from '@/finance/calc'
import { loadCoins, priceKey, usePrices } from '@/finance/usePrices'
import { formatAmount, formatPercent, formatPrice } from '@/utils/formatters'
import { TICKER_PATTERN } from '../../../shared/stock'
import type { Holding, HoldingKind } from '@/finance/types'

const { t, locale } = useI18n()
const fin = useFinance()
const { prices, loading, refresh, coins } = usePrices(fin.holdings)

const money = (v: number | null) => formatPrice(v, 'BRL', locale.value)
const KINDS: HoldingKind[] = ['stock', 'crypto', 'fixed']
const KIND_COLORS: Record<HoldingKind, string> = {
  stock: '#6366f1',
  crypto: '#f59e0b',
  fixed: '#10b981',
}

const rows = computed(() =>
  fin.holdings.value.map((h) => ({ h, v: holdingValue(h, prices.value[priceKey(h)]) })),
)
const totals = computed(() => {
  let invested = 0
  let value = 0
  const byKind: Record<HoldingKind, number> = { stock: 0, crypto: 0, fixed: 0 }
  for (const { h, v } of rows.value) {
    invested += v.invested
    const current = v.value ?? v.invested
    value += current
    byKind[h.kind] += current
  }
  const profit = value - invested
  return { invested, value, profit, pct: invested > 0 ? (profit / invested) * 100 : null, byKind }
})

// ---------- Formulário ----------
const formOpen = ref(false)
const editingId = ref<string | null>(null)
const kind = ref<HoldingKind>('stock')
const symbol = ref('')
const name = ref('')
const quantity = ref<number | null>(null)
const avgPrice = ref<number | null>(null)
const manualValue = ref<number | null>(null)
const ownerId = ref('')
const failure = ref<string | null>(null)
const busy = ref(false)

function openForm(h?: Holding) {
  editingId.value = h?.id ?? null
  kind.value = h?.kind ?? 'stock'
  symbol.value = h?.symbol ?? ''
  name.value = h?.name ?? ''
  quantity.value = h ? h.quantity : null
  avgPrice.value = h ? h.avg_price : null
  manualValue.value = h?.manual_value ?? null
  ownerId.value = h?.owner_id ?? ''
  failure.value = null
  formOpen.value = true
  loadCoins()
}

async function save() {
  failure.value = null
  let sym = symbol.value.trim()
  if (kind.value === 'stock') {
    sym = sym.toUpperCase()
    if (!TICKER_PATTERN.test(sym)) return void (failure.value = t('fin.inv.invalidTicker'))
  } else if (kind.value === 'crypto') {
    const typed = sym.toLowerCase()
    const coin = coins.value.find(
      (c) => c.id === typed || c.symbol.toLowerCase() === typed || c.name.toLowerCase() === typed,
    )
    sym = coin?.id ?? typed
    if (!/^[a-z0-9-]{1,64}$/.test(sym)) return void (failure.value = t('fin.inv.invalidCoin'))
    if (!name.value && coin) name.value = coin.name
  } else if (!sym) return void (failure.value = t('fin.inv.invalidName'))

  const fixed = kind.value === 'fixed'
  if (!fixed && (!quantity.value || quantity.value <= 0))
    return void (failure.value = t('fin.inv.invalidQty'))
  busy.value = true
  try {
    await fin.saveHolding(
      {
        kind: kind.value,
        symbol: sym,
        name: fixed ? sym : name.value.trim(),
        quantity: fixed ? 1 : quantity.value!,
        avg_price: avgPrice.value ?? 0,
        manual_value: fixed ? (manualValue.value ?? avgPrice.value ?? 0) : null,
        owner_id: ownerId.value || null,
      },
      editingId.value ?? undefined,
    )
    formOpen.value = false
  } catch (err) {
    failure.value = (err as Error).message
  } finally {
    busy.value = false
  }
}

async function remove(h: Holding) {
  if (window.confirm(t('fin.inv.confirmDelete', { name: h.name || h.symbol })))
    await fin.deleteHolding(h.id)
}

const label = (h: Holding) => (h.kind === 'stock' ? h.symbol : h.name || h.symbol)
</script>

<template>
  <div class="space-y-6">
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.inv.total') }}</p>
        <p class="text-2xl font-bold tabular-nums mt-1">{{ money(totals.value) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.inv.invested') }}</p>
        <p class="text-2xl font-bold tabular-nums mt-1">{{ money(totals.invested) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.inv.profit') }}</p>
        <p
          class="text-2xl font-bold tabular-nums mt-1"
          :class="totals.profit < 0 ? 'text-down' : 'text-up'"
        >
          {{ money(totals.profit) }}
          <span class="text-sm font-semibold">{{ formatPercent(totals.pct, locale) }}</span>
        </p>
      </div>
    </div>

    <div v-if="totals.value > 0" class="panel p-4">
      <div
        class="flex h-3 rounded-full overflow-hidden"
        role="img"
        :aria-label="t('fin.inv.allocation')"
      >
        <div
          v-for="k in KINDS"
          :key="k"
          :style="{
            width: `${(totals.byKind[k] / totals.value) * 100}%`,
            background: KIND_COLORS[k],
          }"
        />
      </div>
      <ul class="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-xs">
        <li
          v-for="k in KINDS.filter((x) => totals.byKind[x] > 0)"
          :key="k"
          class="flex items-center gap-1.5"
        >
          <span class="w-2.5 h-2.5 rounded-full" :style="{ background: KIND_COLORS[k] }" />
          {{ t(`fin.inv.kind.${k}`) }}
          <span class="text-muted tabular-nums">{{
            formatPercent((totals.byKind[k] / totals.value) * 100, locale, false)
          }}</span>
        </li>
      </ul>
    </div>

    <div class="flex items-center justify-between gap-3">
      <button type="button" class="btn inline-flex items-center gap-1.5" @click="openForm()">
        <PlusIcon class="w-4 h-4" /> {{ t('fin.inv.add') }}
      </button>
      <button type="button" class="icon-btn" :aria-label="t('fin.inv.refresh')" @click="refresh()">
        <ArrowPathIcon class="w-4 h-4" :class="{ 'animate-spin': loading }" />
      </button>
    </div>

    <form v-if="formOpen" class="panel p-5 space-y-4" @submit.prevent="save">
      <div role="radiogroup" class="segmented">
        <button
          v-for="k in KINDS"
          :key="k"
          type="button"
          role="radio"
          :aria-checked="kind === k"
          :class="{ active: kind === k }"
          @click="kind = k"
        >
          {{ t(`fin.inv.kind.${k}`) }}
        </button>
      </div>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label class="block sm:col-span-2 lg:col-span-1">
          <span class="text-xs text-muted">{{ t(`fin.inv.symbol.${kind}`) }}</span>
          <input
            v-model="symbol"
            required
            maxlength="60"
            class="field mt-1 py-2.5"
            :class="{ uppercase: kind === 'stock' }"
            :list="kind === 'crypto' ? 'fin-coins' : undefined"
            :placeholder="
              kind === 'stock' ? 'PETR4' : kind === 'crypto' ? 'bitcoin' : 'CDB Banco X 110% CDI'
            "
          />
          <datalist id="fin-coins">
            <option v-for="c in coins" :key="c.id" :value="c.id">
              {{ c.name }} ({{ c.symbol.toUpperCase() }})
            </option>
          </datalist>
        </label>
        <template v-if="kind !== 'fixed'">
          <label class="block">
            <span class="text-xs text-muted">{{ t('fin.inv.quantity') }}</span>
            <input
              v-model.number="quantity"
              type="number"
              step="any"
              min="0"
              required
              class="field mt-1 py-2.5 tabular-nums"
            />
          </label>
          <label class="block">
            <span class="text-xs text-muted">{{ t('fin.inv.avgPrice') }}</span>
            <input
              v-model.number="avgPrice"
              type="number"
              step="any"
              min="0"
              class="field mt-1 py-2.5 tabular-nums"
            />
          </label>
        </template>
        <template v-else>
          <label class="block">
            <span class="text-xs text-muted">{{ t('fin.inv.applied') }}</span>
            <input
              v-model.number="avgPrice"
              type="number"
              step="0.01"
              min="0"
              required
              class="field mt-1 py-2.5 tabular-nums"
            />
          </label>
          <label class="block">
            <span class="text-xs text-muted">{{ t('fin.inv.currentValue') }}</span>
            <input
              v-model.number="manualValue"
              type="number"
              step="0.01"
              min="0"
              class="field mt-1 py-2.5 tabular-nums"
            />
          </label>
        </template>
        <label v-if="fin.members.value.length > 1" class="block">
          <span class="text-xs text-muted">{{ t('fin.inv.owner') }}</span>
          <select v-model="ownerId" class="field mt-1 py-2.5">
            <option value="">{{ t('fin.inv.joint') }}</option>
            <option v-for="m in fin.members.value" :key="m.user_id" :value="m.user_id">
              {{ m.display_name }}
            </option>
          </select>
        </label>
      </div>
      <p v-if="failure" class="text-sm text-down" role="alert">{{ failure }}</p>
      <div class="flex gap-2">
        <button type="submit" class="btn" :disabled="busy">{{ t('fin.save') }}</button>
        <button
          type="button"
          class="btn !bg-transparent !text-[var(--text)] border border-line"
          @click="formOpen = false"
        >
          {{ t('fin.cancel') }}
        </button>
      </div>
    </form>

    <section class="panel p-2 overflow-x-auto">
      <p v-if="!rows.length" class="text-sm text-muted p-3">{{ t('fin.inv.empty') }}</p>
      <table v-else class="w-full text-sm">
        <thead class="text-xs text-muted text-left">
          <tr>
            <th class="p-2 font-medium">{{ t('fin.inv.asset') }}</th>
            <th class="p-2 font-medium text-right">{{ t('fin.inv.quantity') }}</th>
            <th class="p-2 font-medium text-right hidden sm:table-cell">
              {{ t('fin.inv.avgPrice') }}
            </th>
            <th class="p-2 font-medium text-right hidden sm:table-cell">{{ t('price') }}</th>
            <th class="p-2 font-medium text-right">{{ t('fin.inv.value') }}</th>
            <th class="p-2 font-medium text-right">{{ t('fin.inv.profit') }}</th>
            <th class="p-2">
              <span class="sr-only">{{ t('fin.actions') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="{ h, v } in rows" :key="h.id" class="border-t border-line">
            <td class="p-2">
              <span class="font-semibold">{{ label(h) }}</span>
              <span class="block text-xs text-muted">
                {{ t(`fin.inv.kind.${h.kind}`) }}
                <template v-if="h.owner_id"> · {{ fin.memberName(h.owner_id) }}</template>
              </span>
            </td>
            <td class="p-2 text-right tabular-nums">
              {{ h.kind === 'fixed' ? '—' : formatAmount(h.quantity, locale) }}
            </td>
            <td class="p-2 text-right tabular-nums hidden sm:table-cell">
              {{ h.kind === 'fixed' ? '—' : money(h.avg_price) }}
            </td>
            <td class="p-2 text-right tabular-nums hidden sm:table-cell">
              {{ h.kind === 'fixed' ? '—' : money(v.price) }}
            </td>
            <td class="p-2 text-right tabular-nums font-semibold">{{ money(v.value) }}</td>
            <td
              class="p-2 text-right tabular-nums"
              :class="(v.profit ?? 0) < 0 ? 'text-down' : 'text-up'"
            >
              {{ money(v.profit) }}
              <span class="block text-xs">{{ formatPercent(v.profitPct, locale) }}</span>
            </td>
            <td class="p-2">
              <div class="flex justify-end gap-1">
                <button
                  type="button"
                  class="icon-btn !w-8 !h-8"
                  :aria-label="t('fin.edit')"
                  @click="openForm(h)"
                >
                  <PencilSquareIcon class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  class="icon-btn !w-8 !h-8"
                  :aria-label="t('fin.delete')"
                  @click="remove(h)"
                >
                  <TrashIcon class="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
    <p class="text-xs text-muted text-center">{{ t('fin.inv.sources') }}</p>
  </div>
</template>
