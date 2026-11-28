<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import {
  CheckCircleIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeIcon,
  EyeSlashIcon,
  XMarkIcon,
} from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { budgetRows, monthOf, monthSummary, today } from '@/finance/calc'
import { accountBalances, invoiceFor, invoiceMonthFor, openBills } from '@/finance/ledger'
import { formatPrice } from '@/utils/formatters'
import type { EntryKind, Transaction } from '@/finance/types'
import type { TxPrefill } from './TransactionDialog.vue'
import MonthPicker from './MonthPicker.vue'
import TransactionRow from './TransactionRow.vue'
import TransactionDialog from './TransactionDialog.vue'

const emit = defineEmits<{
  go: ['transactions' | 'settings' | 'portfolio' | 'accounts']
  new: [EntryKind, TxPrefill | null]
}>()

const { t, locale } = useI18n()
const fin = useFinance()

// Primeiros passos: some sozinho quando tudo estiver feito, ou quando a pessoa fechar
const dismissed = useStorage<string[]>('fin:onboarding-dismissed', [])
const steps = computed(() => [
  {
    key: 'tx',
    done: fin.transactions.value.some((t) => t.status === 'confirmed'),
    run: () => emit('new', 'expense', null),
  },
  {
    key: 'budget',
    done: fin.categories.value.some((c) => c.monthly_budget),
    run: () => emit('go', 'settings'),
  },
  {
    key: 'account',
    done: fin.accounts.value.length > 1 || fin.accounts.value.some((a) => a.opening_balance !== 0),
    run: () => emit('go', 'accounts'),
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

// Saldo das contas (sem cartões) e o "olho" para esconder os valores em público
const hidden = useStorage('fin:hide-values', false)
const shown = (v: number) => (hidden.value ? 'R$ •••••' : money(v))
const balances = computed(() => accountBalances(fin.activeAccounts.value, fin.transactions.value))
const totalBalance = computed(() =>
  balances.value.filter((b) => b.account.kind !== 'credit').reduce((s, b) => s + b.balance, 0),
)

// Contas a pagar/receber dos próximos 7 dias (e as atrasadas)
const bills = computed(() =>
  openBills(fin.transactions.value)
    .filter((b) => b.daysLeft <= 7)
    .slice(0, 6),
)
const dueLabel = (days: number) =>
  days < 0
    ? t('fin.bills.late', { n: -days })
    : days === 0
      ? t('fin.bills.today')
      : days === 1
        ? t('fin.bills.tomorrow')
        : t('fin.bills.inDays', { n: days })

// Fatura atual de cada cartão
const cardInvoices = computed(() =>
  fin.activeAccounts.value
    .filter((a) => a.kind === 'credit')
    .map((a) => ({
      card: a,
      inv: invoiceFor(
        a,
        fin.transactions.value,
        invoiceMonthFor(today(), a.closing_day ?? 1, a.due_day ?? 10),
      ),
    })),
)
const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(locale.value, { day: '2-digit', month: 'short' })

const dialogOpen = ref(false)
const editing = ref<Transaction | null>(null)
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
    <!-- Saldo em destaque, como na tela inicial de um app de banco -->
    <section
      class="rounded-2xl p-5 text-white shadow-lg"
      style="background: linear-gradient(135deg, var(--color-accent), #0f766e)"
    >
      <div class="flex items-center justify-between">
        <p class="text-sm opacity-90">{{ t('fin.home.balance') }}</p>
        <button
          type="button"
          class="opacity-90 hover:opacity-100"
          :aria-label="t(hidden ? 'fin.home.show' : 'fin.home.hide')"
          @click="hidden = !hidden"
        >
          <EyeSlashIcon v-if="hidden" class="w-5 h-5" />
          <EyeIcon v-else class="w-5 h-5" />
        </button>
      </div>
      <p class="text-3xl sm:text-4xl font-bold tabular-nums mt-1">{{ shown(totalBalance) }}</p>
      <div class="grid grid-cols-2 gap-3 mt-5">
        <div class="rounded-xl bg-white/15 p-3">
          <p class="text-xs opacity-90">{{ t('fin.summary.income') }}</p>
          <p class="font-semibold tabular-nums">{{ shown(summary.income) }}</p>
        </div>
        <div class="rounded-xl bg-white/15 p-3">
          <p class="text-xs opacity-90">{{ t('fin.summary.expense') }}</p>
          <p class="font-semibold tabular-nums">{{ shown(summary.expense) }}</p>
        </div>
      </div>
    </section>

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
      <ul class="grid grid-cols-1 gap-1 sm:grid-cols-2">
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
      <p class="text-sm text-muted tabular-nums">
        {{ t('fin.summary.balance') }}:
        <b :class="summary.balance < 0 ? 'text-down' : 'text-[var(--text)]'">{{
          shown(summary.balance)
        }}</b>
      </p>
    </div>

    <div class="grid grid-cols-1 gap-6 xl:grid-cols-2 items-start">
      <!-- Contas a pagar e a receber -->
      <section class="panel p-3">
        <div class="flex items-center justify-between px-2 pt-2 mb-1">
          <h2 class="font-semibold">{{ t('fin.bills.title') }}</h2>
          <span v-if="summary.toPay" class="text-xs text-muted tabular-nums">
            {{ t('fin.bills.monthTotal', { v: shown(summary.toPay) }) }}
          </span>
        </div>
        <p v-if="!bills.length" class="text-sm text-muted px-2 pb-2">{{ t('fin.bills.none') }}</p>
        <div v-for="b in bills" :key="b.tx.id" class="flex items-center gap-1">
          <TransactionRow :tx="b.tx" class="flex-1 min-w-0 !w-auto" @open="openTx" />
          <span
            class="text-[11px] font-semibold whitespace-nowrap"
            :class="
              b.daysLeft < 0 ? 'text-down' : b.daysLeft <= 1 ? 'text-amber-500' : 'text-muted'
            "
          >
            {{ dueLabel(b.daysLeft) }}
          </span>
          <button
            type="button"
            class="icon-btn !w-8 !h-8 shrink-0"
            :aria-label="
              t(b.tx.kind === 'income' ? 'fin.bills.markReceived' : 'fin.bills.markPaid')
            "
            :title="t(b.tx.kind === 'income' ? 'fin.bills.markReceived' : 'fin.bills.markPaid')"
            @click="fin.setPaid(b.tx.id, true)"
          >
            <CheckIcon class="w-4 h-4" />
          </button>
        </div>
      </section>

      <!-- Faturas dos cartões -->
      <section class="panel p-3">
        <div class="flex items-center justify-between px-2 pt-2 mb-1">
          <h2 class="font-semibold">{{ t('fin.acc.cards') }}</h2>
          <button
            type="button"
            class="text-xs text-muted underline"
            @click="$emit('go', 'accounts')"
          >
            {{ t('fin.summary.seeAll') }}
          </button>
        </div>
        <p v-if="!cardInvoices.length" class="text-sm text-muted px-2 pb-2">
          {{ t('fin.acc.noCards') }}
        </p>
        <button
          v-for="c in cardInvoices"
          :key="c.card.id"
          type="button"
          class="row text-left"
          @click="$emit('go', 'accounts')"
        >
          <span
            class="w-9 h-6 rounded-md shrink-0"
            :style="{ background: `linear-gradient(135deg, ${c.card.color}, #0f172a)` }"
            aria-hidden="true"
          />
          <span class="flex-1 min-w-0">
            <span class="block text-sm font-medium truncate">{{ c.card.name }}</span>
            <span class="block text-xs text-muted">
              {{ t(`fin.acc.status.${c.inv.status}`) }} ·
              {{ t('fin.acc.dueOn', { date: fmtDate(c.inv.due) }) }}
            </span>
          </span>
          <span class="text-sm font-semibold tabular-nums">{{ shown(c.inv.total) }}</span>
        </button>
      </section>
    </div>

    <div class="grid grid-cols-1 gap-6 xl:grid-cols-2 items-start">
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

    <TransactionDialog v-model:open="dialogOpen" :transaction="editing" />
  </div>
</template>
