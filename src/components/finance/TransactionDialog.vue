<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { useAuth } from '@/finance/useAuth'
import { today } from '@/finance/calc'
import type { Transaction, TxKind } from '@/finance/types'

const props = defineProps<{ transaction?: Transaction | null; defaultKind?: TxKind }>()
const open = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const fin = useFinance()
const { user } = useAuth()

const dialog = ref<HTMLDialogElement | null>(null)
const kind = ref<TxKind>('expense')
const amount = ref<number | null>(null)
const description = ref('')
const date = ref(today())
const categoryId = ref<string>('')
const accountId = ref<string>('')
const paidBy = ref<string>('')
const shared = ref(false)
const busy = ref(false)
const failure = ref<string | null>(null)

const editing = computed(() => props.transaction ?? null)
const isPending = computed(() => editing.value?.status === 'pending')
const categories = computed(() => fin.categories.value.filter((c) => c.kind === kind.value))
const canShare = computed(() => fin.members.value.length > 1 && kind.value === 'expense')

function fill() {
  const tx = editing.value
  kind.value = tx?.kind ?? props.defaultKind ?? 'expense'
  amount.value = tx?.amount ?? null
  description.value = tx?.description ?? ''
  date.value = tx?.date ?? today()
  categoryId.value = tx?.category_id ?? ''
  accountId.value = tx?.account_id ?? fin.accounts.value[0]?.id ?? ''
  paidBy.value = tx?.paid_by ?? user.value?.id ?? ''
  // Em espaço compartilhado, despesa nova já vem marcada como dividida
  shared.value = tx ? tx.shared : fin.members.value.length > 1
  failure.value = null
}

watch(open, (value) => {
  if (value) {
    fill()
    dialog.value?.showModal()
  } else dialog.value?.close()
})
watch(kind, () => {
  if (!categories.value.some((c) => c.id === categoryId.value)) categoryId.value = ''
})

async function save(confirm = true) {
  if (!amount.value || amount.value <= 0) {
    failure.value = t('fin.tx.invalidAmount')
    return
  }
  busy.value = true
  failure.value = null
  const input = {
    kind: kind.value,
    amount: Math.round(amount.value * 100) / 100,
    description: description.value.trim(),
    date: date.value,
    category_id: categoryId.value || null,
    account_id: accountId.value || null,
    paid_by: paidBy.value || null,
    shared: canShare.value && shared.value,
    status: confirm ? ('confirmed' as const) : (editing.value?.status ?? ('confirmed' as const)),
  }
  try {
    if (editing.value) await fin.updateTransaction(editing.value.id, input)
    else await fin.addTransaction(input)
    open.value = false
  } catch (err) {
    failure.value = (err as Error).message
  } finally {
    busy.value = false
  }
}

async function remove() {
  if (!editing.value || !window.confirm(t('fin.tx.confirmDelete'))) return
  await fin.deleteTransaction(editing.value.id)
  open.value = false
}
</script>

<template>
  <dialog
    ref="dialog"
    class="panel w-[calc(100%-2rem)] max-w-md p-0 m-auto backdrop:bg-black/50 backdrop:backdrop-blur-sm text-[var(--text)]"
    @close="open = false"
  >
    <form class="p-5 sm:p-6 space-y-4" @submit.prevent="save(true)">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h2 class="text-lg font-semibold">
            {{
              t(isPending ? 'fin.tx.reviewTitle' : editing ? 'fin.tx.editTitle' : 'fin.tx.newTitle')
            }}
          </h2>
          <p v-if="editing?.raw_text" class="text-xs text-muted mt-1 break-words">
            “{{ editing.raw_text }}”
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
          v-for="k in ['expense', 'income'] as const"
          :key="k"
          type="button"
          role="radio"
          class="flex-1"
          :aria-checked="kind === k"
          :class="{ active: kind === k }"
          @click="kind = k"
        >
          {{ t(`fin.kind.${k}`) }}
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.tx.amount') }}</span>
          <span class="relative mt-1 block">
            <input
              v-model.number="amount"
              type="number"
              inputmode="decimal"
              step="0.01"
              min="0.01"
              required
              class="field pr-10 py-2.5 font-semibold tabular-nums"
            />
            <span class="unit">BRL</span>
          </span>
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.tx.date') }}</span>
          <input v-model="date" type="date" required class="field mt-1 py-2.5" />
        </label>
      </div>

      <label class="block">
        <span class="text-xs text-muted">{{ t('fin.tx.description') }}</span>
        <input
          v-model="description"
          maxlength="120"
          class="field mt-1 py-2.5"
          :placeholder="t('fin.tx.descriptionHint')"
        />
      </label>

      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.tx.category') }}</span>
          <select v-model="categoryId" class="field mt-1 py-2.5">
            <option value="">{{ t('fin.noCategory') }}</option>
            <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.tx.account') }}</span>
          <select v-model="accountId" class="field mt-1 py-2.5">
            <option value="">—</option>
            <option v-for="a in fin.accounts.value" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </label>
      </div>

      <div v-if="fin.members.value.length > 1" class="grid grid-cols-2 gap-3 items-end">
        <label class="block">
          <span class="text-xs text-muted">{{
            t(kind === 'expense' ? 'fin.tx.paidBy' : 'fin.tx.receivedBy')
          }}</span>
          <select v-model="paidBy" class="field mt-1 py-2.5">
            <option v-for="m in fin.members.value" :key="m.user_id" :value="m.user_id">
              {{ m.display_name }}
            </option>
          </select>
        </label>
        <label v-if="canShare" class="flex items-center gap-2 text-sm py-2.5">
          <input v-model="shared" type="checkbox" class="w-4 h-4 accent-[var(--color-accent)]" />
          {{ t('fin.tx.shared') }}
        </label>
      </div>

      <p v-if="failure" class="text-sm text-down" role="alert">{{ failure }}</p>

      <div class="flex gap-2">
        <button
          v-if="editing"
          type="button"
          class="btn !bg-transparent !text-down border border-line"
          @click="remove"
        >
          {{ t(isPending ? 'fin.tx.discard' : 'fin.delete') }}
        </button>
        <button type="submit" class="btn flex-1 py-2.5" :disabled="busy">
          {{ busy ? t('sending') : t(isPending ? 'fin.tx.confirm' : 'fin.save') }}
        </button>
      </div>
    </form>
  </dialog>
</template>
