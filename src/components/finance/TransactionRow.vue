<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BellAlertIcon, UsersIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { formatPrice } from '@/utils/formatters'
import type { Transaction } from '@/finance/types'

const props = defineProps<{ tx: Transaction }>()
defineEmits<{ open: [Transaction] }>()

const { t, locale } = useI18n()
const fin = useFinance()

const category = computed(
  () => fin.categories.value.find((c) => c.id === props.tx.category_id) ?? null,
)
const dateLabel = computed(() =>
  new Date(`${props.tx.date}T12:00:00`).toLocaleDateString(locale.value, {
    day: '2-digit',
    month: 'short',
  }),
)
</script>

<template>
  <button type="button" class="row text-left" @click="$emit('open', tx)">
    <span
      class="w-2.5 h-2.5 rounded-full shrink-0"
      :style="{ background: category?.color ?? 'var(--muted)' }"
      aria-hidden="true"
    />
    <span class="flex-1 min-w-0">
      <span class="block text-sm font-medium truncate">
        {{ tx.description || category?.name || t(`fin.kind.${tx.kind}`) }}
      </span>
      <span class="flex items-center gap-1.5 text-xs text-muted truncate">
        {{ dateLabel }} · {{ category?.name ?? t('fin.noCategory') }}
        <template v-if="fin.members.value.length > 1"> · {{ fin.memberName(tx.paid_by) }}</template>
        <UsersIcon v-if="tx.shared" class="w-3.5 h-3.5" :aria-label="t('fin.tx.shared')" />
        <BellAlertIcon
          v-if="tx.source === 'notification'"
          class="w-3.5 h-3.5"
          :aria-label="t('fin.tx.fromNotification')"
        />
      </span>
    </span>
    <span class="text-sm font-semibold tabular-nums" :class="tx.kind === 'income' ? 'text-up' : ''">
      {{ tx.kind === 'income' ? '+' : '−' }}{{ formatPrice(tx.amount, 'BRL', locale) }}
    </span>
  </button>
</template>
