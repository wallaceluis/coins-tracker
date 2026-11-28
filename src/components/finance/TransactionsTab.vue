<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { BellAlertIcon, CheckIcon, PlusIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { monthOf } from '@/finance/calc'
import { formatPrice } from '@/utils/formatters'
import type { Transaction } from '@/finance/types'
import MonthPicker from './MonthPicker.vue'
import TransactionRow from './TransactionRow.vue'
import TransactionDialog from './TransactionDialog.vue'

const { t, locale } = useI18n()
const fin = useFinance()

const month = ref(monthOf(new Date()))
const query = ref('')
const categoryFilter = ref('')
const memberFilter = ref('')

const list = computed(() => {
  const q = query.value.trim().toLowerCase()
  return fin.transactions.value.filter(
    (t) =>
      t.status === 'confirmed' &&
      monthOf(t.date) === month.value &&
      (!categoryFilter.value ||
        (t.category_id ?? '') === categoryFilter.value.replace('none', '')) &&
      (!memberFilter.value || t.paid_by === memberFilter.value) &&
      (!q || t.description.toLowerCase().includes(q)),
  )
})
const total = computed(() =>
  list.value.reduce((sum, t) => sum + (t.kind === 'income' ? t.amount : -t.amount), 0),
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
</script>

<template>
  <div class="space-y-6">
    <section v-if="fin.pending.value.length" class="panel p-3 border-accent/40">
      <div class="flex items-center gap-2 px-2 pt-2 mb-1">
        <BellAlertIcon class="w-5 h-5 text-accent" />
        <h2 class="font-semibold">{{ t('fin.tx.pendingTitle') }}</h2>
      </div>
      <p class="text-xs text-muted px-2 mb-2">{{ t('fin.tx.pendingHint') }}</p>
      <div v-for="tx in fin.pending.value" :key="tx.id" class="flex items-center gap-1">
        <TransactionRow :tx="tx" class="flex-1" @open="open" />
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
      <button type="button" class="btn inline-flex items-center gap-1.5" @click="open(null)">
        <PlusIcon class="w-4 h-4" /> {{ t('fin.tx.new') }}
      </button>
    </div>

    <div class="grid gap-2 sm:grid-cols-3">
      <input
        v-model="query"
        type="search"
        class="field py-2 text-sm"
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

    <section class="panel p-3">
      <p v-if="!list.length" class="text-sm text-muted p-2">{{ t('fin.tx.empty') }}</p>
      <TransactionRow v-for="tx in list" :key="tx.id" :tx="tx" @open="open" />
      <div
        v-if="list.length"
        class="flex justify-between border-t border-line mt-2 pt-3 px-3 text-sm"
      >
        <span class="text-muted">{{ t('fin.tx.count', { n: list.length }) }}</span>
        <span class="font-semibold tabular-nums" :class="total < 0 ? 'text-down' : 'text-up'">
          {{ formatPrice(total, 'BRL', locale) }}
        </span>
      </div>
    </section>

    <TransactionDialog v-model:open="dialogOpen" :transaction="editing" />
  </div>
</template>
