<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  ArrowDownTrayIcon,
  ArrowLeftIcon,
  ArrowPathIcon,
  ArrowUpTrayIcon,
  BriefcaseIcon,
  TrashIcon,
} from '@heroicons/vue/24/outline'
import { usePortfolio } from '@/composables/usePortfolio'
import TradeForm from '@/components/TradeForm.vue'
import ChangeBadge from '@/components/ChangeBadge.vue'
import { formatAmount, formatPrice } from '@/utils/formatters'
import type { ValuedPosition } from '@/utils/portfolio'

const { t, locale } = useI18n()
const pf = usePortfolio()
const s = pf.summary

onMounted(pf.refresh)

const brl = (v: number | null | undefined) => formatPrice(v, 'BRL', locale.value)
const signedBrl = (v: number | null) =>
  v === null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${brl(Math.abs(v))}`
const tone = (v: number | null) => (v === null || v === 0 ? '' : v > 0 ? 'text-up' : 'text-down')

/** Link para o ativo na tela principal */
const assetLink = (p: ValuedPosition) =>
  p.kind === 'stock'
    ? { path: '/', query: { tab: 'stocks', asset: p.assetId } }
    : { path: '/', query: { asset: p.assetId } }

const history = computed(() => [...pf.trades.value].sort((a, b) => b.date.localeCompare(a.date)))
const formatDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(locale.value === 'pt' ? 'pt-BR' : locale.value)

const updatedLabel = computed(() => {
  const at = pf.lastUpdated.value
  return at
    ? t('updated', {
        time: at.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' }),
      })
    : ''
})

// ---------- Exportar / importar ----------
const fileInput = ref<HTMLInputElement | null>(null)
const notice = ref('')

function exportTrades() {
  const blob = new Blob([JSON.stringify(pf.trades.value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `carteira-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (pf.trades.value.length && !window.confirm(t('pfImportConfirm'))) return
  try {
    const count = pf.importTrades(JSON.parse(await file.text()))
    notice.value = t('pfImported', { count })
  } catch {
    notice.value = t('pfImportError')
  }
}

function remove(id: string) {
  if (window.confirm(t('pfRemoveConfirm'))) pf.removeTrade(id)
}
</script>

<template>
  <div class="min-h-screen">
    <div class="backdrop" aria-hidden="true" />
    <main class="relative max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <RouterLink
        to="/"
        class="inline-flex items-center gap-2 text-sm text-muted hover:text-[var(--text)]"
      >
        <ArrowLeftIcon class="w-4 h-4" /> {{ t('backToMarket') }}
      </RouterLink>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <span class="w-10 h-10 rounded-xl bg-accent/15 text-accent grid place-items-center">
            <BriefcaseIcon class="w-5 h-5" />
          </span>
          <div>
            <h1 class="text-xl font-bold">{{ t('myPortfolio') }}</h1>
            <p class="text-sm text-muted">{{ t('pfSubtitle') }}</p>
          </div>
        </div>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 text-sm text-muted hover:text-[var(--text)]"
          :disabled="pf.loading.value"
          @click="pf.refresh"
        >
          <ArrowPathIcon class="w-4 h-4" :class="{ 'animate-spin': pf.loading.value }" />
          {{ updatedLabel || t('retry') }}
        </button>
      </div>

      <div v-if="pf.error.value" role="alert" class="panel p-4 text-sm border-down/30">
        <p class="font-semibold">{{ t('errTitle') }}</p>
        <p class="text-muted">
          {{ pf.error.value === 'rate_limited' ? t('errRate') : t('errGeneric') }}
        </p>
      </div>

      <section class="grid grid-cols-2 lg:grid-cols-4 gap-3" :aria-label="t('pfSummary')">
        <div class="panel p-4">
          <p class="text-xs text-muted">{{ t('pfValue') }}</p>
          <p class="text-lg sm:text-xl font-bold tabular-nums mt-1">{{ brl(s.value) }}</p>
        </div>
        <div class="panel p-4">
          <p class="text-xs text-muted">{{ t('pfCost') }}</p>
          <p class="text-lg sm:text-xl font-bold tabular-nums mt-1">{{ brl(s.cost) }}</p>
        </div>
        <div class="panel p-4">
          <p class="text-xs text-muted">{{ t('pfPnl') }}</p>
          <p class="text-lg sm:text-xl font-bold tabular-nums mt-1" :class="tone(s.pnl)">
            {{ signedBrl(s.positions.length ? s.pnl : null) }}
          </p>
          <ChangeBadge v-if="s.pnlPercent !== null" :value="s.pnlPercent" class="mt-1" />
        </div>
        <div class="panel p-4">
          <p class="text-xs text-muted">{{ t('pfRealized') }}</p>
          <p class="text-lg sm:text-xl font-bold tabular-nums mt-1" :class="tone(s.realized)">
            {{ signedBrl(pf.trades.value.some((x) => x.side === 'sell') ? s.realized : null) }}
          </p>
        </div>
      </section>

      <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <div class="space-y-6 min-w-0">
          <section class="panel">
            <h2 class="font-semibold px-5 pt-5 pb-3">{{ t('pfPositions') }}</h2>
            <p v-if="!s.positions.length" class="px-5 pb-6 text-sm text-muted">
              {{ t('pfEmpty') }}
            </p>
            <ul v-else class="divide-y divide-[var(--line)]">
              <li v-for="p in s.positions" :key="p.key" class="px-5 py-3">
                <div class="flex items-start justify-between gap-3">
                  <RouterLink :to="assetLink(p)" class="min-w-0 hover:underline">
                    <p class="font-semibold truncate">{{ p.symbol }}</p>
                    <p class="text-xs text-muted truncate">{{ p.name }}</p>
                  </RouterLink>
                  <div class="text-right">
                    <p class="font-semibold tabular-nums">{{ brl(p.value) }}</p>
                    <p class="text-xs tabular-nums" :class="tone(p.pnl)">
                      {{ signedBrl(p.pnl) }}
                      <ChangeBadge v-if="p.pnlPercent !== null" :value="p.pnlPercent" />
                    </p>
                  </div>
                </div>
                <dl class="grid grid-cols-3 gap-2 mt-2 text-xs">
                  <div>
                    <dt class="text-muted">{{ t('pfQuantity') }}</dt>
                    <dd class="tabular-nums">{{ formatAmount(p.quantity, locale) }}</dd>
                  </div>
                  <div>
                    <dt class="text-muted">{{ t('pfAvgPrice') }}</dt>
                    <dd class="tabular-nums">{{ brl(p.avgPrice) }}</dd>
                  </div>
                  <div>
                    <dt class="text-muted">{{ t('price') }}</dt>
                    <dd class="tabular-nums">
                      {{ p.price === null ? t('pfNoQuote') : brl(p.price) }}
                    </dd>
                  </div>
                </dl>
                <div
                  v-if="p.weight !== null"
                  class="mt-2 flex items-center gap-2"
                  :title="t('pfWeight')"
                >
                  <div class="h-1.5 flex-1 rounded-full bg-[var(--line)] overflow-hidden">
                    <div class="h-full bg-accent rounded-full" :style="{ width: `${p.weight}%` }" />
                  </div>
                  <span class="text-xs text-muted tabular-nums w-12 text-right">
                    {{ p.weight.toFixed(1) }}%
                  </span>
                </div>
              </li>
            </ul>
            <p v-if="s.unpriced" class="px-5 py-3 text-xs text-muted border-t border-[var(--line)]">
              {{ t('pfUnpriced', { count: s.unpriced }) }}
            </p>
          </section>

          <section class="panel">
            <div class="flex flex-wrap items-center justify-between gap-2 px-5 pt-5 pb-3">
              <h2 class="font-semibold">{{ t('pfHistory') }}</h2>
              <div class="flex gap-2">
                <button
                  type="button"
                  class="icon-btn"
                  :title="t('pfExport')"
                  :aria-label="t('pfExport')"
                  :disabled="!pf.trades.value.length"
                  @click="exportTrades"
                >
                  <ArrowDownTrayIcon class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  :title="t('pfImport')"
                  :aria-label="t('pfImport')"
                  @click="fileInput?.click()"
                >
                  <ArrowUpTrayIcon class="w-4 h-4" />
                </button>
                <input
                  ref="fileInput"
                  type="file"
                  accept="application/json,.json"
                  class="hidden"
                  @change="importFile"
                />
              </div>
            </div>
            <p v-if="notice" role="status" class="px-5 pb-3 text-sm text-muted">{{ notice }}</p>
            <p v-if="!history.length" class="px-5 pb-6 text-sm text-muted">
              {{ t('pfNoTrades') }}
            </p>
            <ul v-else class="divide-y divide-[var(--line)]">
              <li v-for="tr in history" :key="tr.id" class="flex items-center gap-3 px-5 py-3">
                <span
                  class="text-xs font-semibold rounded-md px-1.5 py-0.5 shrink-0"
                  :class="tr.side === 'buy' ? 'text-up bg-up/10' : 'text-down bg-down/10'"
                >
                  {{ t(tr.side === 'buy' ? 'pfBuy' : 'pfSell') }}
                </span>
                <div class="flex-1 min-w-0 text-sm">
                  <p class="truncate">
                    <span class="font-semibold">{{ tr.symbol }}</span>
                    <span class="text-muted tabular-nums">
                      · {{ formatAmount(tr.quantity, locale) }} × {{ brl(tr.price) }}
                    </span>
                  </p>
                  <p class="text-xs text-muted tabular-nums">
                    {{ formatDate(tr.date) }} · {{ brl(tr.quantity * tr.price) }}
                  </p>
                </div>
                <button
                  type="button"
                  class="icon-btn shrink-0"
                  :aria-label="t('pfRemoveTrade')"
                  @click="remove(tr.id)"
                >
                  <TrashIcon class="w-4 h-4" />
                </button>
              </li>
            </ul>
          </section>
        </div>

        <div class="lg:sticky lg:top-6 space-y-3">
          <TradeForm
            :coins="pf.coins.value"
            :stock-quotes="pf.stockQuotes.value"
            :trades="pf.trades.value"
            @add="pf.addTrade"
          />
          <p class="text-xs text-muted px-1">{{ t('pfPrivacy') }}</p>
        </div>
      </div>
    </main>
  </div>
</template>
