<script setup lang="ts">
/**
 * Relatórios: receitas × despesas por mês (barras agrupadas), médias, taxa de economia
 * e para onde foi o dinheiro (gasto por categoria no período).
 * Gráficos em SVG próprio, sem biblioteca: leve e no mesmo visual do app.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFinance } from '@/finance/useFinance'
import { monthOf } from '@/finance/calc'
import { monthlySeries } from '@/finance/ledger'
import { formatCompact, formatPercent, formatPrice } from '@/utils/formatters'

const { t, locale } = useI18n()
const fin = useFinance()
const money = (v: number) => formatPrice(v, 'BRL', locale.value)

const months = ref<6 | 12>(6)
const lastMonth = monthOf(new Date())
const series = computed(() => monthlySeries(fin.transactions.value, lastMonth, months.value))

const totals = computed(() => {
  const income = series.value.reduce((s, p) => s + p.income, 0)
  const expense = series.value.reduce((s, p) => s + p.expense, 0)
  // Média só dos meses com algum movimento, para um mês vazio no início não puxar para baixo
  const active = series.value.filter((p) => p.income || p.expense).length || 1
  return {
    income,
    expense,
    avgIncome: income / active,
    avgExpense: expense / active,
    savingRate: income > 0 ? ((income - expense) / income) * 100 : null,
  }
})

// ---------- Barras agrupadas ----------
const W = 640
const H = 220
const PAD = { top: 12, right: 8, bottom: 44, left: 8 }
const max = computed(() => Math.max(1, ...series.value.flatMap((p) => [p.income, p.expense])))
const groupW = computed(() => (W - PAD.left - PAD.right) / series.value.length)
const barW = computed(() => Math.min(22, (groupW.value - 12) / 2))
const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / max.value)
const baseline = H - PAD.bottom

/** Retângulo com só o topo arredondado (4px), apoiado na linha de base */
function bar(x: number, v: number) {
  const top = y(v)
  const h = baseline - top
  if (h <= 0) return ''
  const r = Math.min(4, h, barW.value / 2)
  const w = barW.value
  return `M${x},${baseline} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${baseline} Z`
}
const monthShort = (m: string) => {
  const [yy, mm] = m.split('-').map(Number) as [number, number]
  return new Date(yy, mm - 1, 1)
    .toLocaleDateString(locale.value, { month: 'short' })
    .replace('.', '')
}
const monthLong = (m: string) => {
  const [yy, mm] = m.split('-').map(Number) as [number, number]
  const s = new Date(yy, mm - 1, 1).toLocaleDateString(locale.value, {
    month: 'long',
    year: 'numeric',
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// Tooltip do mês sob o cursor/dedo
const hover = ref<number | null>(null)
const hovered = computed(() => (hover.value === null ? null : series.value[hover.value]))

// ---------- Por categoria no período ----------
const byCategory = computed(() => {
  const first = series.value[0]?.month ?? lastMonth
  const sums = new Map<string, number>()
  for (const tx of fin.transactions.value) {
    if (tx.kind !== 'expense' || tx.status !== 'confirmed') continue
    const m = monthOf(tx.date)
    if (m < first || m > lastMonth) continue
    const key = tx.category_id ?? ''
    sums.set(key, (sums.get(key) ?? 0) + tx.amount)
  }
  const total = [...sums.values()].reduce((a, b) => a + b, 0) || 1
  return [...sums.entries()]
    .map(([id, value]) => {
      const c = fin.categories.value.find((x) => x.id === id)
      return {
        id,
        name: c?.name ?? t('fin.noCategory'),
        color: c?.color ?? '#94a3b8',
        value,
        share: (value / total) * 100,
      }
    })
    .sort((a, b) => b.value - a.value)
})
</script>

<template>
  <div class="space-y-6">
    <div role="radiogroup" class="segmented" :aria-label="t('fin.rep.period')">
      <button
        v-for="n in [6, 12] as const"
        :key="n"
        type="button"
        role="radio"
        :aria-checked="months === n"
        :class="{ active: months === n }"
        @click="months = n"
      >
        {{ t('fin.rep.lastMonths', { n }) }}
      </button>
    </div>

    <div class="grid gap-3 grid-cols-2 lg:grid-cols-4">
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.rep.avgIncome') }}</p>
        <p class="text-xl font-bold tabular-nums mt-1">{{ money(totals.avgIncome) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.rep.avgExpense') }}</p>
        <p class="text-xl font-bold tabular-nums mt-1">{{ money(totals.avgExpense) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.rep.result') }}</p>
        <p
          class="text-xl font-bold tabular-nums mt-1"
          :class="totals.income - totals.expense < 0 ? 'text-down' : ''"
        >
          {{ money(totals.income - totals.expense) }}
        </p>
      </div>
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.rep.savingRate') }}</p>
        <p class="text-xl font-bold tabular-nums mt-1">
          {{ formatPercent(totals.savingRate, locale, false) }}
        </p>
      </div>
    </div>

    <!-- Receitas × despesas -->
    <section class="panel p-5">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 class="font-semibold">{{ t('fin.rep.incomeVsExpense') }}</h2>
        <ul class="flex gap-4 text-xs text-muted">
          <li class="flex items-center gap-1.5">
            <span class="w-2.5 h-2.5 rounded-sm" style="background: var(--chart-income)" />{{
              t('fin.summary.income')
            }}
          </li>
          <li class="flex items-center gap-1.5">
            <span class="w-2.5 h-2.5 rounded-sm" style="background: var(--chart-expense)" />{{
              t('fin.summary.expense')
            }}
          </li>
        </ul>
      </div>
      <div class="relative">
        <svg
          :viewBox="`0 0 ${W} ${H}`"
          class="w-full h-auto"
          role="img"
          :aria-label="t('fin.rep.incomeVsExpense')"
          @mouseleave="hover = null"
        >
          <!-- Grade recessiva: só a linha de base e a de metade -->
          <line
            :x1="PAD.left"
            :x2="W - PAD.right"
            :y1="baseline"
            :y2="baseline"
            stroke="var(--line)"
          />
          <line
            :x1="PAD.left"
            :x2="W - PAD.right"
            :y1="y(max / 2)"
            :y2="y(max / 2)"
            stroke="var(--line)"
            stroke-dasharray="3 4"
          />
          <g v-for="(p, i) in series" :key="p.month">
            <!-- Área de toque maior que as barras -->
            <rect
              :x="PAD.left + i * groupW"
              :y="PAD.top"
              :width="groupW"
              :height="baseline - PAD.top"
              :fill="hover === i ? 'rgb(99 102 241 / 0.06)' : 'transparent'"
              @mouseenter="hover = i"
              @touchstart.passive="hover = i"
            />
            <path
              :d="bar(PAD.left + i * groupW + groupW / 2 - barW - 1, p.income)"
              fill="var(--chart-income)"
              pointer-events="none"
            />
            <path
              :d="bar(PAD.left + i * groupW + groupW / 2 + 1, p.expense)"
              fill="var(--chart-expense)"
              pointer-events="none"
            />
          </g>
        </svg>
        <!-- Rótulos em HTML (não em SVG) para manter o tamanho da letra no celular -->
        <span
          class="absolute left-2 text-[10px] text-muted -translate-y-full pointer-events-none"
          :style="{ top: `${(y(max / 2) / H) * 100}%` }"
        >
          {{ formatCompact(max / 2, 'BRL', locale) }}
        </span>
        <div
          class="absolute inset-x-0 bottom-1 flex text-[11px] text-muted pointer-events-none"
          :style="{
            paddingLeft: `${(PAD.left / W) * 100}%`,
            paddingRight: `${(PAD.right / W) * 100}%`,
          }"
        >
          <span v-for="p in series" :key="p.month" class="flex-1 text-center">{{
            monthShort(p.month)
          }}</span>
        </div>
        <div
          v-if="hovered && hover !== null"
          class="absolute top-0 panel px-3 py-2 text-xs pointer-events-none whitespace-nowrap"
          :style="{
            left: `${((PAD.left + hover * groupW + groupW / 2) / W) * 100}%`,
            transform: hover > series.length / 2 ? 'translateX(-105%)' : 'translateX(5%)',
          }"
        >
          <p class="font-semibold mb-1">{{ monthLong(hovered.month) }}</p>
          <p class="flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-sm" style="background: var(--chart-income)" />
            {{ t('fin.summary.income') }}: <b class="tabular-nums">{{ money(hovered.income) }}</b>
          </p>
          <p class="flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-sm" style="background: var(--chart-expense)" />
            {{ t('fin.summary.expense') }}: <b class="tabular-nums">{{ money(hovered.expense) }}</b>
          </p>
          <p class="text-muted mt-0.5">
            {{ t('fin.rep.result') }}:
            <b class="tabular-nums">{{ money(hovered.income - hovered.expense) }}</b>
          </p>
        </div>
      </div>

      <!-- Tabela: os mesmos números sem depender de cor (acessibilidade) -->
      <details class="mt-3 text-sm">
        <summary class="text-xs text-muted cursor-pointer">{{ t('fin.rep.table') }}</summary>
        <table class="w-full mt-2 tabular-nums">
          <thead class="text-xs text-muted">
            <tr>
              <th class="text-left font-medium py-1">{{ t('fin.rep.month') }}</th>
              <th class="text-right font-medium">{{ t('fin.summary.income') }}</th>
              <th class="text-right font-medium">{{ t('fin.summary.expense') }}</th>
              <th class="text-right font-medium">{{ t('fin.rep.result') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in series" :key="p.month" class="border-t border-line">
              <td class="py-1">{{ monthLong(p.month) }}</td>
              <td class="text-right">{{ money(p.income) }}</td>
              <td class="text-right">{{ money(p.expense) }}</td>
              <td class="text-right" :class="p.income - p.expense < 0 ? 'text-down' : ''">
                {{ money(p.income - p.expense) }}
              </td>
            </tr>
          </tbody>
        </table>
      </details>
    </section>

    <!-- Para onde foi o dinheiro -->
    <section class="panel p-5">
      <h2 class="font-semibold mb-4">{{ t('fin.rep.whereItWent') }}</h2>
      <p v-if="!byCategory.length" class="text-sm text-muted">{{ t('fin.summary.empty') }}</p>
      <ul class="space-y-3">
        <li v-for="c in byCategory" :key="c.id">
          <div class="flex items-center justify-between gap-3 text-sm">
            <span class="flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-full shrink-0" :style="{ background: c.color }" />
              <span class="truncate">{{ c.name }}</span>
            </span>
            <span class="tabular-nums whitespace-nowrap">
              <b>{{ money(c.value) }}</b>
              <span class="text-muted text-xs ml-1">{{
                formatPercent(c.share, locale, false)
              }}</span>
            </span>
          </div>
          <div class="h-2 mt-1.5 rounded-full bg-chart overflow-hidden">
            <div
              class="h-full rounded-full"
              :style="{ width: `${c.share}%`, background: c.color }"
            />
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
