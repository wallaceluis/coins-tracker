<script setup lang="ts">
/**
 * Lançamentos do mês, agrupados por dia, com filtros (busca, categoria, conta, pessoa,
 * situação). Em cima ficam os que vieram das notificações para revisar; embaixo, os fixos
 * mensais (aluguel, salário, assinaturas).
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowPathRoundedSquareIcon,
  BellAlertIcon,
  CheckIcon,
  PauseIcon,
  PlayIcon,
  TrashIcon,
} from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { monthOf } from '@/finance/calc'
import { formatPrice } from '@/utils/formatters'
import type { Recurrence, Transaction } from '@/finance/types'
import MonthPicker from './MonthPicker.vue'
import TransactionRow from './TransactionRow.vue'
import TransactionDialog from './TransactionDialog.vue'

const { t, locale } = useI18n()
const fin = useFinance()
const money = (v: number) => formatPrice(v, 'BRL', locale.value)

const month = ref(monthOf(new Date()))
const query = ref('')
const categoryFilter = ref('')
const accountFilter = ref('')
const memberFilter = ref('')
const statusFilter = ref<'' | 'paid' | 'open'>('')

const list = computed(() => {
  const q = query.value.trim().toLowerCase()
  return fin.transactions.value.filter(
    (t) =>
      t.status === 'confirmed' &&
      monthOf(t.date) === month.value &&
      (!categoryFilter.value ||
        (t.category_id ?? '') === categoryFilter.value.replace('none', '')) &&
      (!accountFilter.value ||
        t.account_id === accountFilter.value ||
        t.to_account_id === accountFilter.value) &&
      (!memberFilter.value || t.paid_by === memberFilter.value) &&
      (!statusFilter.value || (statusFilter.value === 'paid') === t.paid) &&
      (!q || t.description.toLowerCase().includes(q)),
  )
})

/** Agrupa por dia (mais recente primeiro), como no extrato do banco */
const groups = computed(() => {
  const map = new Map<string, Transaction[]>()
  for (const tx of list.value) map.set(tx.date, [...(map.get(tx.date) ?? []), tx])
  return [...map.entries()].map(([date, items]) => ({
    date,
    items,
    label: new Date(`${date}T12:00:00`).toLocaleDateString(locale.value, {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
    }),
  }))
})

// Transferências não entram no total: o dinheiro só mudou de conta
const income = computed(() =>
  list.value.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0),
)
const expense = computed(() =>
  list.value.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amount, 0),
)

const dialogOpen = ref(false)
const editing = ref<Transaction | null>(null)
function open(tx: Transaction | null) {
  editing.value = tx
  dialogOpen.value = true
}

// Confirma direto quando a notificação já veio com categoria sugerida
async function quickConfirm(tx: Transaction) {
  await fin.updateTransaction(tx.id, { status: 'confirmed' })
}

// ---------- Fixos mensais ----------
const categoryName = (id: string | null) =>
  fin.categories.value.find((c) => c.id === id)?.name ?? t('fin.noCategory')
async function toggleRecurrence(r: Recurrence) {
  const { id, workspace_id: _ws, ...rest } = r
  void _ws
  await fin.saveRecurrence({ ...rest, active: !r.active }, id)
}
async function removeRecurrence(r: Recurrence) {
  if (
    window.confirm(
      t('fin.rec.confirmDelete', { name: r.description || categoryName(r.category_id) }),
    )
  )
    await fin.deleteRecurrence(r.id)
}
</script>

<template>
  <div class="space-y-5">
    <section v-if="fin.pending.value.length" class="panel p-3 border-accent/40">
      <div class="flex items-center gap-2 px-2 pt-2 mb-1">
        <BellAlertIcon class="w-5 h-5 text-accent" />
        <h2 class="font-semibold">{{ t('fin.tx.pendingTitle') }}</h2>
      </div>
      <p class="text-xs text-muted px-2 mb-2">{{ t('fin.tx.pendingHint') }}</p>
      <div v-for="tx in fin.pending.value" :key="tx.id" class="flex items-center gap-1">
        <TransactionRow :tx="tx" class="flex-1 min-w-0 !w-auto" @open="open" />
        <button
          v-if="tx.category_id"
          type="button"
          class="icon-btn shrink-0"
          :aria-label="t('fin.tx.confirm')"
          :title="t('fin.tx.confirm')"
          @click="quickConfirm(tx)"
        >
          <CheckIcon class="w-4 h-4" />
        </button>
      </div>
    </section>

    <div class="flex flex-wrap items-center justify-between gap-3">
      <MonthPicker v-model="month" />
      <div class="flex gap-4 text-sm tabular-nums">
        <span>
          <span class="text-muted">{{ t('fin.summary.income') }}</span>
          <b class="text-up ml-1">{{ money(income) }}</b>
        </span>
        <span>
          <span class="text-muted">{{ t('fin.summary.expense') }}</span>
          <b class="ml-1">{{ money(expense) }}</b>
        </span>
      </div>
    </div>

    <div class="grid gap-2 grid-cols-2 lg:grid-cols-5">
      <input
        v-model="query"
        type="search"
        class="field py-2 text-sm col-span-2 lg:col-span-1"
        :placeholder="t('search')"
        :aria-label="t('search')"
      />
      <select
        v-model="categoryFilter"
        class="field py-2 text-sm"
        :aria-label="t('fin.tx.category')"
      >
        <option value="">{{ t('fin.tx.allCategories') }}</option>
        <option value="none">{{ t('fin.noCategory') }}</option>
        <option v-for="c in fin.categories.value" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
      <select v-model="accountFilter" class="field py-2 text-sm" :aria-label="t('fin.tx.account')">
        <option value="">{{ t('fin.tx.allAccounts') }}</option>
        <option v-for="a in fin.accounts.value" :key="a.id" :value="a.id">{{ a.name }}</option>
      </select>
      <select v-model="statusFilter" class="field py-2 text-sm" :aria-label="t('fin.tx.status')">
        <option value="">{{ t('fin.tx.allStatus') }}</option>
        <option value="paid">{{ t('fin.tx.statusPaid') }}</option>
        <option value="open">{{ t('fin.tx.statusOpen') }}</option>
      </select>
      <select
        v-if="fin.members.value.length > 1"
        v-model="memberFilter"
        class="field py-2 text-sm"
        :aria-label="t('fin.tx.paidBy')"
      >
        <option value="">{{ t('fin.tx.everyone') }}</option>
        <option v-for="m in fin.members.value" :key="m.user_id" :value="m.user_id">
          {{ m.display_name }}
        </option>
      </select>
    </div>

    <section class="panel p-2">
      <p v-if="!list.length" class="text-sm text-muted p-3">{{ t('fin.tx.empty') }}</p>
      <div v-for="g in groups" :key="g.date">
        <h3 class="px-3 pt-3 pb-1 text-xs font-semibold text-muted first-letter:uppercase">
          {{ g.label }}
        </h3>
        <TransactionRow v-for="tx in g.items" :key="tx.id" :tx="tx" @open="open" />
      </div>
      <p v-if="list.length" class="border-t border-line mt-2 pt-3 px-3 pb-1 text-xs text-muted">
        {{ t('fin.tx.count', { n: list.length }) }}
      </p>
    </section>

    <!-- Fixos mensais -->
    <section class="panel p-3">
      <div class="flex items-center gap-2 px-2 pt-2 mb-1">
        <ArrowPathRoundedSquareIcon class="w-5 h-5 text-accent" />
        <h2 class="font-semibold">{{ t('fin.rec.title') }}</h2>
      </div>
      <p class="text-xs text-muted px-2 mb-2">{{ t('fin.rec.hint') }}</p>
      <p v-if="!fin.recurrences.value.length" class="text-sm text-muted px-2 pb-2">
        {{ t('fin.rec.none') }}
      </p>
      <div
        v-for="r in fin.recurrences.value"
        :key="r.id"
        class="row"
        :class="{ 'opacity-50': !r.active }"
      >
        <span class="flex-1 min-w-0">
          <span class="block text-sm font-medium truncate">
            {{ r.description || categoryName(r.category_id) }}
          </span>
          <span class="block text-xs text-muted">
            {{ t('fin.rec.everyDay', { day: r.day_of_month }) }} · {{ categoryName(r.category_id) }}
          </span>
        </span>
        <span
          class="text-sm font-semibold tabular-nums"
          :class="r.kind === 'income' ? 'text-up' : ''"
        >
          {{ money(r.amount) }}
        </span>
        <button
          type="button"
          class="icon-btn !w-8 !h-8"
          :aria-label="t(r.active ? 'fin.rec.pause' : 'fin.rec.resume')"
          :title="t(r.active ? 'fin.rec.pause' : 'fin.rec.resume')"
          @click="toggleRecurrence(r)"
        >
          <PauseIcon v-if="r.active" class="w-4 h-4" />
          <PlayIcon v-else class="w-4 h-4" />
        </button>
        <button
          type="button"
          class="icon-btn !w-8 !h-8"
          :aria-label="t('fin.delete')"
          @click="removeRecurrence(r)"
        >
          <TrashIcon class="w-4 h-4" />
        </button>
      </div>
    </section>

    <TransactionDialog v-model:open="dialogOpen" :transaction="editing" />
  </div>
</template>
