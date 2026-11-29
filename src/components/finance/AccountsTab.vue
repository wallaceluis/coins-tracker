<script setup lang="ts">
/**
 * Contas e cartões: saldo de cada conta, cartões com a fatura do mês e o limite usado,
 * e o detalhe da fatura (compras, pagamentos, "pagar fatura").
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilSquareIcon,
  PlusIcon,
} from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { shiftMonth, today } from '@/finance/calc'
import { accountBalances, invoiceFor, invoiceMonthFor, type InvoiceStatus } from '@/finance/ledger'
import { formatPrice } from '@/utils/formatters'
import type { Account, AccountKind, EntryKind, Transaction } from '@/finance/types'
import type { TxPrefill } from './TransactionDialog.vue'
import AccountDialog from './AccountDialog.vue'
import TransactionRow from './TransactionRow.vue'
import TransactionDialog from './TransactionDialog.vue'

const emit = defineEmits<{ new: [EntryKind, TxPrefill | null] }>()

const { t, locale } = useI18n()
const fin = useFinance()
const money = (v: number) => formatPrice(v, 'BRL', locale.value)

const showArchived = ref(false)
const balances = computed(() =>
  accountBalances(
    fin.accounts.value.filter((a) => showArchived.value || !a.archived),
    fin.transactions.value,
  ),
)
const bank = computed(() => balances.value.filter((b) => b.account.kind !== 'credit'))
const cards = computed(() => balances.value.filter((b) => b.account.kind === 'credit'))
const total = computed(() => bank.value.reduce((s, b) => s + b.balance, 0))
const projected = computed(() => bank.value.reduce((s, b) => s + b.projected, 0))

/** Fatura "da vez" de cada cartão: a que recebe as compras de hoje */
const currentInvoice = (a: Account) =>
  invoiceFor(
    a,
    fin.transactions.value,
    invoiceMonthFor(today(), a.closing_day ?? 1, a.due_day ?? 10),
  )

// ---------- Detalhe da fatura ----------
const selectedCard = ref<Account | null>(null)
const invoiceMonth = ref('')
function openCard(a: Account) {
  selectedCard.value = a
  invoiceMonth.value = invoiceMonthFor(today(), a.closing_day ?? 1, a.due_day ?? 10)
}
const invoice = computed(() =>
  selectedCard.value
    ? invoiceFor(selectedCard.value, fin.transactions.value, invoiceMonth.value)
    : null,
)
const STATUS_TONE: Record<InvoiceStatus, string> = {
  open: 'bg-accent/15 text-accent',
  closed: 'bg-amber-500/15 text-amber-500',
  paid: 'bg-up/15 text-up',
  overdue: 'bg-down/15 text-down',
  future: 'bg-[var(--line)] text-muted',
}
const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(locale.value, { day: '2-digit', month: 'short' })
const monthLabel = (m: string) => {
  const [y, mm] = m.split('-').map(Number) as [number, number]
  const s = new Date(y, mm - 1, 1).toLocaleDateString(locale.value, {
    month: 'long',
    year: 'numeric',
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function payInvoice() {
  const card = selectedCard.value
  const inv = invoice.value
  if (!card || !inv) return
  const from = fin.activeAccounts.value.find((a) => a.kind !== 'credit')
  emit('new', 'transfer', {
    amount: inv.remaining || inv.total,
    description: t('fin.acc.invoicePayment', { card: card.name, month: monthLabel(inv.month) }),
    account_id: from?.id,
    to_account_id: card.id,
    invoice_month: inv.month,
  })
}

// ---------- Formulários ----------
const accountOpen = ref(false)
const editingAccount = ref<Account | null>(null)
const newKind = ref<AccountKind>('checking')
function editAccount(a: Account | null, kind: AccountKind = 'checking') {
  editingAccount.value = a
  newKind.value = kind
  accountOpen.value = true
}
const txOpen = ref(false)
const editingTx = ref<Transaction | null>(null)
function openTx(tx: Transaction) {
  editingTx.value = tx
  txOpen.value = true
}
</script>

<template>
  <div class="space-y-6">
    <!-- Saldo total -->
    <section class="panel p-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-xs text-muted">{{ t('fin.acc.total') }}</p>
        <p class="text-3xl font-bold tabular-nums mt-1" :class="total < 0 ? 'text-down' : ''">
          {{ money(total) }}
        </p>
        <p class="text-xs text-muted mt-1 tabular-nums">
          {{ t('fin.acc.projected', { v: money(projected) }) }}
        </p>
      </div>
      <div class="flex gap-2">
        <button
          type="button"
          class="btn btn-ghost inline-flex items-center gap-1.5"
          @click="emit('new', 'transfer', null)"
        >
          {{ t('fin.kind.transfer') }}
        </button>
        <button
          type="button"
          class="btn inline-flex items-center gap-1.5"
          @click="editAccount(null)"
        >
          <PlusIcon class="w-4 h-4" /> {{ t('fin.acc.new') }}
        </button>
      </div>
    </section>

    <!-- Contas -->
    <section class="panel p-2">
      <h2 class="font-semibold px-3 pt-2 pb-1">{{ t('fin.acc.accounts') }}</h2>
      <p v-if="!bank.length" class="text-sm text-muted px-3 pb-3">{{ t('fin.acc.noAccounts') }}</p>
      <button
        v-for="b in bank"
        :key="b.account.id"
        type="button"
        class="row text-left"
        :class="{ 'opacity-60': b.account.archived }"
        @click="editAccount(b.account)"
      >
        <span
          class="w-9 h-9 rounded-xl grid place-items-center text-white text-sm font-bold shrink-0"
          :style="{ background: b.account.color }"
          aria-hidden="true"
        >
          {{ b.account.name.charAt(0).toUpperCase() }}
        </span>
        <span class="flex-1 min-w-0">
          <span class="block text-sm font-medium truncate">{{ b.account.name }}</span>
          <span class="block text-xs text-muted">{{ t(`fin.accountKind.${b.account.kind}`) }}</span>
        </span>
        <span class="text-right">
          <span
            class="block text-sm font-semibold tabular-nums"
            :class="b.balance < 0 ? 'text-down' : ''"
          >
            {{ money(b.balance) }}
          </span>
          <span v-if="b.projected !== b.balance" class="block text-xs text-muted tabular-nums">
            {{ t('fin.acc.projectedShort', { v: money(b.projected) }) }}
          </span>
        </span>
      </button>
    </section>

    <!-- Cartões -->
    <section class="space-y-3">
      <div class="flex items-center justify-between">
        <h2 class="font-semibold">{{ t('fin.acc.cards') }}</h2>
        <button
          type="button"
          class="text-sm text-accent font-semibold"
          @click="editAccount(null, 'credit')"
        >
          + {{ t('fin.acc.newCard') }}
        </button>
      </div>
      <p v-if="!cards.length" class="panel p-4 text-sm text-muted">{{ t('fin.acc.noCards') }}</p>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          v-for="c in cards"
          :key="c.account.id"
          type="button"
          class="credit-card text-left"
          :class="{
            'opacity-60': c.account.archived,
            'ring-2 ring-white/70': selectedCard?.id === c.account.id,
          }"
          :style="{ background: `linear-gradient(135deg, ${c.account.color}, #0f172a)` }"
          @click="openCard(c.account)"
        >
          <div class="flex items-start justify-between gap-2">
            <span class="font-semibold truncate">{{ c.account.name }}</span>
            <span class="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/20">
              {{ t(`fin.acc.status.${currentInvoice(c.account).status}`) }}
            </span>
          </div>
          <p class="text-xs opacity-80 mt-5">{{ t('fin.acc.currentInvoice') }}</p>
          <p class="text-2xl font-bold tabular-nums">
            {{ money(currentInvoice(c.account).total) }}
          </p>
          <p class="text-xs opacity-80 mt-1">
            {{ t('fin.acc.dueOn', { date: fmtDate(currentInvoice(c.account).due) }) }}
          </p>
          <div v-if="c.account.credit_limit" class="mt-4">
            <div class="h-1.5 rounded-full bg-white/25 overflow-hidden">
              <div
                class="h-full bg-white rounded-full"
                :style="{
                  width: `${Math.min(100, ((c.account.credit_limit - (c.available ?? 0)) / c.account.credit_limit) * 100)}%`,
                }"
              />
            </div>
            <p class="text-xs opacity-80 mt-1 tabular-nums">
              {{
                t('fin.acc.available', {
                  v: money(c.available ?? 0),
                  limit: money(c.account.credit_limit),
                })
              }}
            </p>
          </div>
        </button>
      </div>
    </section>

    <!-- Detalhe da fatura -->
    <section v-if="selectedCard && invoice" class="panel p-3 space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3 px-2 pt-2">
        <div>
          <h2 class="font-semibold">{{ t('fin.acc.invoiceOf', { card: selectedCard.name }) }}</h2>
          <p class="text-xs text-muted">
            {{
              t('fin.acc.closesDue', {
                closing: fmtDate(invoice.closing),
                due: fmtDate(invoice.due),
              })
            }}
          </p>
        </div>
        <div class="flex items-center gap-1">
          <button
            type="button"
            class="icon-btn"
            :aria-label="t('fin.prevMonth')"
            @click="invoiceMonth = shiftMonth(invoiceMonth, -1)"
          >
            <ChevronLeftIcon class="w-4 h-4" />
          </button>
          <span class="min-w-32 text-center text-sm font-semibold">{{
            monthLabel(invoiceMonth)
          }}</span>
          <button
            type="button"
            class="icon-btn"
            :aria-label="t('fin.nextMonth')"
            @click="invoiceMonth = shiftMonth(invoiceMonth, 1)"
          >
            <ChevronRightIcon class="w-4 h-4" />
          </button>
          <button
            type="button"
            class="icon-btn"
            :aria-label="t('fin.edit')"
            @click="editAccount(selectedCard)"
          >
            <PencilSquareIcon class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2 px-2">
        <div>
          <p class="text-xs text-muted">{{ t('fin.acc.invoiceTotal') }}</p>
          <p class="font-bold tabular-nums">{{ money(invoice.total) }}</p>
        </div>
        <div>
          <p class="text-xs text-muted">{{ t('fin.acc.paidSoFar') }}</p>
          <p class="font-bold tabular-nums text-up">{{ money(invoice.paidAmount) }}</p>
        </div>
        <div>
          <p class="text-xs text-muted">{{ t('fin.acc.remaining') }}</p>
          <p class="font-bold tabular-nums">{{ money(invoice.remaining) }}</p>
        </div>
      </div>

      <div class="flex items-center justify-between gap-2 px-2">
        <span
          class="text-xs px-2 py-1 rounded-full font-semibold"
          :class="STATUS_TONE[invoice.status]"
        >
          {{ t(`fin.acc.status.${invoice.status}`) }}
        </span>
        <button v-if="invoice.remaining > 0" type="button" class="btn" @click="payInvoice">
          {{ t('fin.acc.payInvoice') }}
        </button>
      </div>

      <div class="border-t border-line pt-1">
        <p v-if="!invoice.items.length" class="text-sm text-muted p-3">
          {{ t('fin.acc.emptyInvoice') }}
        </p>
        <TransactionRow v-for="tx in invoice.items" :key="tx.id" :tx="tx" @open="openTx" />
      </div>
    </section>

    <label class="flex items-center gap-2 text-xs text-muted">
      <input v-model="showArchived" type="checkbox" class="accent-[var(--color-accent)]" />
      {{ t('fin.acc.showArchived') }}
    </label>

    <AccountDialog v-model:open="accountOpen" :account="editingAccount" :default-kind="newKind" />
    <TransactionDialog v-model:open="txOpen" :transaction="editingTx" />
  </div>
</template>
