<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import { CheckCircleIcon, ChevronRightIcon, PlusIcon, XMarkIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { budgetRows, monthOf, monthSummary } from '@/finance/calc'
import { formatPrice } from '@/utils/formatters'
import type { Transaction, TxKind } from '@/finance/types'
import MonthPicker from './MonthPicker.vue'
import TransactionRow from './TransactionRow.vue'
import TransactionDialog from './TransactionDialog.vue'

const emit = defineEmits<{ go: ['transactions' | 'settings' | 'portfolio'] }>()

const { t, locale } = useI18n()
const fin = useFinance()

// Primeiros passos: some sozinho quando tudo estiver feito, ou quando a pessoa fechar
const dismissed = useStorage<string[]>('fin:onboarding-dismissed', [])
const steps = computed(() => [
  {
    key: 'tx',
    done: fin.transactions.value.some((t) => t.status === 'confirmed'),
    run: () => openNew('expense'),
  },
  {
    key: 'budget',
    done: fin.categories.value.some((c) => c.monthly_budget),
    run: () => emit('go', 'settings'),
  },
  { key: 'invite', done: fin.members.value.length > 1, run: () => emit('go', 'settings') },
  { key: 'phone', done: fin.tokens.value.length > 0, run: () => emit('go', 'settings') },
  { key: 'invest', done: fin.holdings.value.length > 0, run: () => emit('go', 'portfolio') },
])
const showOnboarding = computed(
  () => !dismissed.value.includes(fin.currentId.value) && steps.value.some((s) => !s.done),
)
const doneCount = computed(() => steps.value.filter((s) => s.done).length)

const month = ref(monthOf(new Date()))
const summary = computed(() => monthSummary(fin.transactions.value, month.value))
const budgets = computed(() => budgetRows(fin.categories.value, summary.value))
const uncategorized = computed(() => summary.value.byCategory[''] ?? 0)
const recent = computed(() =>
  fin.transactions.value
    .filter((t) => t.status === 'confirmed' && monthOf(t.date) === month.value)
    .slice(0, 8),
)
const money = (v: number) => formatPrice(v, 'BRL', locale.value)

const dialogOpen = ref(false)
const editing = ref<Transaction | null>(null)
const newKind = ref<TxKind>('expense')
function openNew(kind: TxKind) {
  editing.value = null
  newKind.value = kind
  dialogOpen.value = true
}
function openTx(tx: Transaction) {
  editing.value = tx
  dialogOpen.value = true
}

const barColor = (ratio: number | null) =>
  ratio === null
    ? 'var(--color-accent)'
    : ratio > 1
      ? 'var(--color-down)'
      : ratio > 0.8
        ? '#f59e0b'
        : 'var(--color-up)'
</script>

<template>
  <div class="space-y-6">
    <section v-if="showOnboarding" class="panel p-5">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 class="font-semibold">{{ t('fin.onboarding.title') }}</h2>
          <p class="text-xs text-muted mt-0.5">
            {{ t('fin.onboarding.progress', { done: doneCount, total: steps.length }) }}
          </p>
        </div>
        <button
          type="button"
          class="icon-btn !w-8 !h-8 shrink-0"
          :aria-label="t('close')"
          @click="dismissed = [...dismissed, fin.currentId.value]"
        >
          <XMarkIcon class="w-4 h-4" />
        </button>
      </div>
      <div class="h-1.5 rounded-full bg-chart border border-line overflow-hidden mb-3">
        <div
          class="h-full bg-accent transition-all"
          :style="{ width: `${(doneCount / steps.length) * 100}%` }"
        />
      </div>
      <ul class="grid gap-1 sm:grid-cols-2">
        <li v-for="s in steps" :key="s.key">
          <button type="button" class="row text-left text-sm" :disabled="s.done" @click="s.run()">
            <CheckCircleIcon class="w-5 h-5 shrink-0" :class="s.done ? 'text-up' : 'text-muted'" />
            <span class="flex-1 min-w-0" :class="{ 'line-through text-muted': s.done }">
              <span class="block font-medium">{{ t(`fin.onboarding.${s.key}.title`) }}</span>
              <span v-if="!s.done" class="block text-xs text-muted">{{
                t(`fin.onboarding.${s.key}.hint`)
              }}</span>
            </span>
            <ChevronRightIcon v-if="!s.done" class="w-4 h-4 text-muted shrink-0" />
          </button>
        </li>
      </ul>
    </section>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <MonthPicker v-model="month" />
      <div class="flex gap-2">
        <button
          type="button"
          class="btn inline-flex items-center gap-1.5"
          @click="openNew('expense')"
        >
          <PlusIcon class="w-4 h-4" /> {{ t('fin.kind.expense') }}
        </button>
        <button
          type="button"
          class="btn !bg-transparent !text-[var(--text)] border border-line inline-flex items-center gap-1.5"
          @click="openNew('income')"
        >
          <PlusIcon class="w-4 h-4" /> {{ t('fin.kind.income') }}
        </button>
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-3">
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.summary.income') }}</p>
        <p class="text-2xl font-bold tabular-nums text-up mt-1">{{ money(summary.income) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.summary.expense') }}</p>
        <p class="text-2xl font-bold tabular-nums mt-1">{{ money(summary.expense) }}</p>
      </div>
      <div class="panel p-4">
        <p class="text-xs text-muted">{{ t('fin.summary.balance') }}</p>
        <p
          class="text-2xl font-bold tabular-nums mt-1"
          :class="summary.balance < 0 ? 'text-down' : ''"
        >
          {{ money(summary.balance) }}
        </p>
      </div>
    </div>

    <div class="grid gap-6 lg:grid-cols-2 items-start">
      <section class="panel p-5">
        <div class="flex items-center justify-between mb-4">
          <h2 class="font-semibold">{{ t('fin.summary.byCategory') }}</h2>
          <button
            type="button"
            class="text-xs text-muted underline"
            @click="$emit('go', 'settings')"
          >
            {{ t('fin.summary.editBudgets') }}
          </button>
        </div>
        <p v-if="!budgets.length && !uncategorized" class="text-sm text-muted">
          {{ t('fin.summary.empty') }}
        </p>
        <ul class="space-y-4">
          <li v-for="row in budgets" :key="row.category.id">
            <div class="flex items-center justify-between gap-3 text-sm">
              <span class="flex items-center gap-2 min-w-0">
                <span
                  class="w-2.5 h-2.5 rounded-full shrink-0"
                  :style="{ background: row.category.color }"
                />
                <span class="truncate">{{ row.category.name }}</span>
              </span>
              <span class="tabular-nums text-right">
                <span class="font-semibold">{{ money(row.spent) }}</span>
                <span v-if="row.budget" class="text-muted"> / {{ money(row.budget) }}</span>
              </span>
            </div>
            <div
              class="h-2 mt-1.5 rounded-full bg-chart overflow-hidden border border-line"
              role="progressbar"
              :aria-label="row.category.name"
              :aria-valuenow="Math.round((row.ratio ?? 0) * 100)"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <div
                class="h-full rounded-full"
                :style="{
                  width: `${Math.min(100, row.ratio !== null ? row.ratio * 100 : summary.expense ? (row.spent / summary.expense) * 100 : 0)}%`,
                  background: barColor(row.ratio),
                }"
              />
            </div>
            <p v-if="row.ratio !== null && row.ratio > 1" class="text-xs text-down mt-1">
              {{ t('fin.summary.over', { value: money(row.spent - (row.budget ?? 0)) }) }}
            </p>
          </li>
          <li v-if="uncategorized" class="flex items-center justify-between text-sm text-muted">
            <span>{{ t('fin.noCategory') }}</span>
            <span class="tabular-nums">{{ money(uncategorized) }}</span>
          </li>
        </ul>
      </section>

      <section class="panel p-3">
        <div class="flex items-center justify-between px-2 pt-2 mb-2">
          <h2 class="font-semibold">{{ t('fin.summary.recent') }}</h2>
          <button
            type="button"
            class="text-xs text-muted underline"
            @click="$emit('go', 'transactions')"
          >
            {{ t('fin.summary.seeAll') }}
          </button>
        </div>
        <p v-if="!recent.length" class="text-sm text-muted px-2 pb-2">{{ t('fin.tx.empty') }}</p>
        <TransactionRow v-for="tx in recent" :key="tx.id" :tx="tx" @open="openTx" />
      </section>
    </div>

    <TransactionDialog v-model:open="dialogOpen" :transaction="editing" :default-kind="newKind" />
  </div>
</template>
