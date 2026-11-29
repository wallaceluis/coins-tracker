<script setup lang="ts">
/**
 * Formulário de lançamento: despesa, receita ou transferência.
 * No celular abre como "bottom sheet" (de baixo para cima); no computador, centralizado.
 *
 * Também cobre os casos de um app de finanças completo:
 * - parcelado em N vezes (cria N lançamentos, um por mês)
 * - fixo todo mês (cria uma recorrência que gera o lançamento sozinha)
 * - pago / não pago (contas a pagar e a receber)
 * - compra no cartão escolhe a fatura; transferência para o cartão = pagar a fatura
 * - revisão dos lançamentos que vieram das notificações do banco
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { useFinance, type TxInput } from '@/finance/useFinance'
import { useAuth } from '@/finance/useAuth'
import { monthOf, shiftMonth, today } from '@/finance/calc'
import { invoiceMonthFor, splitInstallments } from '@/finance/ledger'
import { formatPrice } from '@/utils/formatters'
import type { EntryKind, Transaction } from '@/finance/types'

export interface TxPrefill {
  kind?: EntryKind
  amount?: number
  description?: string
  date?: string
  raw_text?: string
  account_id?: string
  to_account_id?: string
  invoice_month?: string
}

const props = defineProps<{
  transaction?: Transaction | null
  defaultKind?: EntryKind
  prefill?: TxPrefill | null
}>()
const open = defineModel<boolean>('open', { required: true })

const { t, locale } = useI18n()
const fin = useFinance()
const { user } = useAuth()

type Repeat = 'once' | 'installments' | 'monthly'

const dialog = ref<HTMLDialogElement | null>(null)
const amountInput = ref<HTMLInputElement | null>(null)
const kind = ref<EntryKind>('expense')
const amount = ref<number | null>(null)
const description = ref('')
const date = ref(today())
const categoryId = ref('')
const accountId = ref('')
const toAccountId = ref('')
const paidBy = ref('')
const shared = ref(false)
const paid = ref(true)
const invoiceMonth = ref('')
const repeat = ref<Repeat>('once')
const installments = ref(2)
const busy = ref(false)
const failure = ref<string | null>(null)

const editing = computed(() => props.transaction ?? null)
const isPending = computed(() => editing.value?.status === 'pending')
const isTransfer = computed(() => kind.value === 'transfer')
const categories = computed(() =>
  isTransfer.value ? [] : fin.categories.value.filter((c) => c.kind === kind.value),
)
const canShare = computed(() => fin.members.value.length > 1 && kind.value === 'expense')
const account = computed(() => fin.accounts.value.find((a) => a.id === accountId.value) ?? null)
const toAccount = computed(() => fin.accounts.value.find((a) => a.id === toAccountId.value) ?? null)

/** Cartão envolvido: onde a compra foi feita, ou o cartão que está sendo pago */
const card = computed(() => {
  if (isTransfer.value) return toAccount.value?.kind === 'credit' ? toAccount.value : null
  return account.value?.kind === 'credit' ? account.value : null
})

/** Fatura sugerida pela data e pelo dia de fechamento do cartão */
const suggestedInvoice = computed(() => {
  const c = card.value
  if (!c) return ''
  if (isTransfer.value) return monthOf(date.value) // pagamento: fatura do mês
  return invoiceMonthFor(date.value, c.closing_day ?? 1, c.due_day ?? 10)
})
const invoiceOptions = computed(() =>
  suggestedInvoice.value ? [-1, 0, 1, 2].map((d) => shiftMonth(suggestedInvoice.value, d)) : [],
)
watch(suggestedInvoice, (m) => (invoiceMonth.value = m), { immediate: true })

const monthLabel = (m: string) => {
  const [y, mm] = m.split('-').map(Number) as [number, number]
  const s = new Date(y, mm - 1, 1).toLocaleDateString(locale.value, {
    month: 'short',
    year: 'numeric',
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const installmentPreview = computed(() => {
  if (repeat.value !== 'installments' || !amount.value || installments.value < 2) return ''
  const [first] = splitInstallments(amount.value, installments.value)
  return t('fin.tx.installmentPreview', {
    n: installments.value,
    value: formatPrice(first ?? 0, 'BRL', locale.value),
  })
})

function fill() {
  const tx = editing.value
  const pre = props.prefill ?? {}
  kind.value = tx?.kind ?? pre.kind ?? props.defaultKind ?? 'expense'
  amount.value = tx?.amount ?? pre.amount ?? null
  description.value = tx?.description ?? pre.description ?? ''
  date.value = tx?.date ?? pre.date ?? today()
  categoryId.value = tx?.category_id ?? ''
  const firstAccount =
    fin.activeAccounts.value.find((a) => a.kind !== 'credit') ?? fin.activeAccounts.value[0]
  accountId.value = tx?.account_id ?? pre.account_id ?? firstAccount?.id ?? ''
  toAccountId.value =
    tx?.to_account_id ??
    pre.to_account_id ??
    fin.activeAccounts.value.find((a) => a.id !== accountId.value)?.id ??
    ''
  paidBy.value = tx?.paid_by ?? user.value?.id ?? ''
  // Em espaço compartilhado, despesa nova já vem marcada como dividida
  shared.value = tx ? tx.shared : fin.members.value.length > 1
  paid.value = tx ? tx.paid : date.value <= today()
  repeat.value = 'once'
  installments.value = 2
  failure.value = null
  // Depois que o cartão e a fatura sugerida forem recalculados, aplica a fatura já salva
  nextTick(() => {
    const saved = tx?.invoice_month ?? pre.invoice_month
    if (saved) invoiceMonth.value = saved
  })
}

watch(open, (value) => {
  if (value) {
    fill()
    dialog.value?.showModal()
    // Já abre pronto para digitar o valor (no celular sobe o teclado numérico)
    if (!editing.value) nextTick(() => amountInput.value?.focus())
  } else dialog.value?.close()
})
watch(kind, () => {
  if (!categories.value.some((c) => c.id === categoryId.value)) categoryId.value = ''
})
// Data no futuro sugere "não pago" (conta a pagar); hoje ou antes, "pago"
watch(date, (d, old) => {
  if (old !== undefined && !editing.value) paid.value = d <= today()
})

async function save(confirm = true) {
  if (!amount.value || amount.value <= 0) return void (failure.value = t('fin.tx.invalidAmount'))
  if (
    isTransfer.value &&
    (!accountId.value || !toAccountId.value || accountId.value === toAccountId.value)
  )
    return void (failure.value = t('fin.tx.invalidTransfer'))
  busy.value = true
  failure.value = null
  const input: TxInput = {
    kind: kind.value,
    amount: Math.round(amount.value * 100) / 100,
    description: description.value.trim(),
    date: date.value,
    category_id: isTransfer.value ? null : categoryId.value || null,
    account_id: accountId.value || null,
    to_account_id: isTransfer.value ? toAccountId.value : null,
    paid_by: paidBy.value || null,
    shared: canShare.value && shared.value,
    paid: paid.value,
    invoice_month: card.value ? invoiceMonth.value || suggestedInvoice.value : null,
    status: confirm ? 'confirmed' : (editing.value?.status ?? 'confirmed'),
  }
  try {
    if (editing.value) await fin.updateTransaction(editing.value.id, input)
    else if (repeat.value === 'installments' && installments.value >= 2) {
      // No cartão, cada parcela cai numa fatura seguida, a partir da escolhida para a 1ª
      const first = input.invoice_month
      await fin.addInstallments(input, installments.value, (i) =>
        first ? shiftMonth(first, i) : null,
      )
    } else if (repeat.value === 'monthly' && !isTransfer.value) {
      await fin.saveRecurrence({
        kind: kind.value as 'expense' | 'income',
        amount: input.amount,
        description: input.description,
        category_id: input.category_id,
        account_id: input.account_id,
        paid_by: input.paid_by,
        shared: input.shared,
        day_of_month: Number(input.date.slice(8, 10)),
        start_month: monthOf(input.date),
        end_month: null,
        active: true,
      })
    } else await fin.addTransaction(input)
    open.value = false
  } catch (err) {
    failure.value = (err as Error).message
  } finally {
    busy.value = false
  }
}

async function remove() {
  const tx = editing.value
  if (!tx) return
  if (tx.installment_group && (tx.installment_total ?? 0) > (tx.installment_no ?? 0)) {
    // Parcelada: pergunta se apaga só esta ou esta e as próximas
    if (
      window.confirm(
        t('fin.tx.deleteFollowing', { n: tx.installment_no, total: tx.installment_total }),
      )
    )
      await fin.deleteInstallmentsFrom(tx)
    else if (window.confirm(t('fin.tx.confirmDelete'))) await fin.deleteTransaction(tx.id)
    else return
  } else if (window.confirm(t('fin.tx.confirmDelete'))) await fin.deleteTransaction(tx.id)
  else return
  open.value = false
}

const KIND_TONE: Record<EntryKind, string> = {
  expense: 'text-down',
  income: 'text-up',
  transfer: 'text-accent',
}
</script>

<template>
  <dialog
    ref="dialog"
    class="sheet panel p-0 text-[var(--text)] backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    @close="open = false"
  >
    <form class="p-5 sm:p-6 space-y-4" @submit.prevent="save(true)">
      <!-- "Alça" do bottom sheet no celular -->
      <div
        class="sm:hidden mx-auto -mt-2 mb-1 h-1.5 w-10 rounded-full bg-[var(--line)]"
        aria-hidden="true"
      />

      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <h2 class="text-lg font-semibold">
            {{
              t(isPending ? 'fin.tx.reviewTitle' : editing ? 'fin.tx.editTitle' : 'fin.tx.newTitle')
            }}
          </h2>
          <p
            v-if="editing?.raw_text || prefill?.raw_text"
            class="text-xs text-muted mt-1 break-words"
          >
            “{{ editing?.raw_text ?? prefill?.raw_text }}”
          </p>
          <p v-if="editing?.installment_total" class="text-xs text-muted mt-1">
            {{
              t('fin.tx.installmentOf', {
                n: editing.installment_no,
                total: editing.installment_total,
              })
            }}
          </p>
        </div>
        <button
          type="button"
          class="icon-btn shrink-0"
          :aria-label="t('close')"
          @click="open = false"
        >
          <XMarkIcon class="w-5 h-5" />
        </button>
      </div>

      <div role="radiogroup" class="segmented w-full">
        <button
          v-for="k in ['expense', 'income', 'transfer'] as const"
          :key="k"
          type="button"
          role="radio"
          class="flex-1"
          :aria-checked="kind === k"
          :class="{ active: kind === k }"
          :disabled="!!editing && (editing.kind === 'transfer') !== (k === 'transfer')"
          @click="kind = k"
        >
          {{ t(`fin.kind.${k}`) }}
        </button>
      </div>

      <!-- Valor em destaque, como nos apps de banco -->
      <label class="block text-center">
        <span class="sr-only">{{ t('fin.tx.amount') }}</span>
        <span class="inline-flex items-baseline gap-2" :class="KIND_TONE[kind]">
          <span class="text-xl font-semibold">R$</span>
          <input
            ref="amountInput"
            v-model.number="amount"
            type="number"
            inputmode="decimal"
            step="0.01"
            min="0.01"
            required
            placeholder="0,00"
            class="w-48 bg-transparent text-4xl font-bold tabular-nums text-center outline-none placeholder:text-[var(--muted)]/50"
          />
        </span>
      </label>

      <label class="block">
        <span class="text-xs text-muted">{{ t('fin.tx.description') }}</span>
        <input
          v-model="description"
          maxlength="120"
          class="field mt-1 py-2.5"
          :placeholder="t(isTransfer ? 'fin.tx.transferHint' : 'fin.tx.descriptionHint')"
        />
      </label>

      <!-- Categorias em "chips": um toque escolhe, sem abrir lista -->
      <fieldset v-if="!isTransfer">
        <legend class="text-xs text-muted mb-1.5">{{ t('fin.tx.category') }}</legend>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="c in categories"
            :key="c.id"
            type="button"
            class="chip"
            :class="{ active: categoryId === c.id }"
            :style="categoryId === c.id ? { background: c.color, borderColor: c.color } : {}"
            :aria-pressed="categoryId === c.id"
            @click="categoryId = categoryId === c.id ? '' : c.id"
          >
            <span
              v-if="categoryId !== c.id"
              class="w-2 h-2 rounded-full"
              :style="{ background: c.color }"
              aria-hidden="true"
            />
            {{ c.name }}
          </button>
        </div>
      </fieldset>

      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="text-xs text-muted">{{
            t(isTransfer ? 'fin.tx.from' : 'fin.tx.account')
          }}</span>
          <select v-model="accountId" class="field mt-1 py-2.5">
            <option v-if="!isTransfer" value="">—</option>
            <option v-for="a in fin.activeAccounts.value" :key="a.id" :value="a.id">
              {{ a.kind === 'credit' ? '💳 ' : '' }}{{ a.name }}
            </option>
          </select>
        </label>
        <label v-if="isTransfer" class="block">
          <span class="text-xs text-muted">{{ t('fin.tx.to') }}</span>
          <select v-model="toAccountId" class="field mt-1 py-2.5">
            <option
              v-for="a in fin.activeAccounts.value.filter((x) => x.id !== accountId)"
              :key="a.id"
              :value="a.id"
            >
              {{ a.kind === 'credit' ? '💳 ' : '' }}{{ a.name }}
            </option>
          </select>
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.tx.date') }}</span>
          <input v-model="date" type="date" required class="field mt-1 py-2.5" />
        </label>
      </div>

      <label v-if="card" class="block">
        <span class="text-xs text-muted">
          {{ t(isTransfer ? 'fin.tx.payingInvoice' : 'fin.tx.invoice', { card: card.name }) }}
        </span>
        <select v-model="invoiceMonth" class="field mt-1 py-2.5">
          <option v-for="m in invoiceOptions" :key="m" :value="m">{{ monthLabel(m) }}</option>
        </select>
      </label>

      <div v-if="!editing && !isTransfer" class="space-y-2">
        <div role="radiogroup" class="segmented w-full" :aria-label="t('fin.tx.repeat')">
          <button
            v-for="r in (isTransfer ? ['once'] : ['once', 'installments', 'monthly']) as Repeat[]"
            :key="r"
            type="button"
            role="radio"
            class="flex-1"
            :aria-checked="repeat === r"
            :class="{ active: repeat === r }"
            @click="repeat = r"
          >
            {{ t(`fin.tx.repeatMode.${r}`) }}
          </button>
        </div>
        <div v-if="repeat === 'installments'" class="flex items-center gap-3">
          <input
            v-model.number="installments"
            type="number"
            min="2"
            max="120"
            class="field py-2 w-20 text-center tabular-nums"
            :aria-label="t('fin.tx.installmentsCount')"
          />
          <span class="text-sm text-muted">{{ installmentPreview }}</span>
        </div>
        <p v-if="repeat === 'monthly'" class="text-xs text-muted">{{ t('fin.tx.monthlyHint') }}</p>
      </div>

      <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label class="flex items-center gap-2 text-sm">
          <input v-model="paid" type="checkbox" class="w-4 h-4 accent-[var(--color-accent)]" />
          {{ t(kind === 'income' ? 'fin.tx.received' : 'fin.tx.paid') }}
        </label>
        <label v-if="canShare" class="flex items-center gap-2 text-sm">
          <input v-model="shared" type="checkbox" class="w-4 h-4 accent-[var(--color-accent)]" />
          {{ t('fin.tx.shared') }}
        </label>
      </div>

      <label v-if="fin.members.value.length > 1 && !isTransfer" class="block">
        <span class="text-xs text-muted">
          {{ t(kind === 'expense' ? 'fin.tx.paidBy' : 'fin.tx.receivedBy') }}
        </span>
        <select v-model="paidBy" class="field mt-1 py-2.5">
          <option v-for="m in fin.members.value" :key="m.user_id" :value="m.user_id">
            {{ m.display_name }}
          </option>
        </select>
      </label>

      <p v-if="failure" class="text-sm text-down" role="alert">{{ failure }}</p>

      <div class="flex gap-2 pt-1">
        <button v-if="editing" type="button" class="btn btn-ghost !text-down" @click="remove">
          {{ t(isPending ? 'fin.tx.discard' : 'fin.delete') }}
        </button>
        <button type="submit" class="btn flex-1 py-3 text-base" :disabled="busy">
          {{ busy ? t('sending') : t(isPending ? 'fin.tx.confirm' : 'fin.save') }}
        </button>
      </div>
    </form>
  </dialog>
</template>
