<script setup lang="ts">
/** Uma linha de lançamento: ícone da categoria, descrição, detalhes e valor. */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowPathRoundedSquareIcon,
  ArrowsRightLeftIcon,
  BellAlertIcon,
  UsersIcon,
} from '@heroicons/vue/24/outline'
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
const accountName = (id: string | null) => fin.accounts.value.find((a) => a.id === id)?.name ?? '—'
const isTransfer = computed(() => props.tx.kind === 'transfer')
const dateLabel = computed(() =>
  new Date(`${props.tx.date}T12:00:00`).toLocaleDateString(locale.value, {
    day: '2-digit',
    month: 'short',
  }),
)
const title = computed(
  () =>
    props.tx.description ||
    (isTransfer.value
      ? `${accountName(props.tx.account_id)} → ${accountName(props.tx.to_account_id)}`
      : (category.value?.name ?? t(`fin.kind.${props.tx.kind}`))),
)
const sign = computed(() =>
  props.tx.kind === 'income' ? '+' : props.tx.kind === 'expense' ? '−' : '',
)
</script>

<template>
  <button type="button" class="row text-left" @click="$emit('open', tx)">
    <!-- Ícone redondo com a cor da categoria e a inicial dela -->
    <span
      class="w-9 h-9 rounded-full grid place-items-center text-white text-xs font-bold shrink-0"
      :style="{ background: isTransfer ? 'var(--color-accent)' : (category?.color ?? '#94a3b8') }"
      aria-hidden="true"
    >
      <ArrowsRightLeftIcon v-if="isTransfer" class="w-4 h-4" />
      <template v-else>{{ (category?.name ?? '?').charAt(0).toUpperCase() }}</template>
    </span>
    <span class="flex-1 min-w-0">
      <span class="flex items-center gap-1.5 text-sm font-medium">
        <span class="truncate">{{ title }}</span>
        <span
          v-if="tx.installment_total"
          class="shrink-0 text-[10px] px-1.5 rounded bg-[var(--line)] text-muted tabular-nums"
        >
          {{ tx.installment_no }}/{{ tx.installment_total }}
        </span>
      </span>
      <span class="flex items-center gap-1.5 text-xs text-muted truncate">
        {{ dateLabel }} ·
        {{ isTransfer ? t('fin.kind.transfer') : (category?.name ?? t('fin.noCategory')) }}
        <template v-if="tx.account_id && !isTransfer"> · {{ accountName(tx.account_id) }}</template>
        <template v-if="fin.members.value.length > 1 && !isTransfer">
          · {{ fin.memberName(tx.paid_by) }}
        </template>
        <UsersIcon v-if="tx.shared" class="w-3.5 h-3.5 shrink-0" :aria-label="t('fin.tx.shared')" />
        <ArrowPathRoundedSquareIcon
          v-if="tx.recurrence_id"
          class="w-3.5 h-3.5 shrink-0"
          :aria-label="t('fin.tx.repeatMode.monthly')"
        />
        <BellAlertIcon
          v-if="tx.source === 'notification'"
          class="w-3.5 h-3.5 shrink-0"
          :aria-label="t('fin.tx.fromNotification')"
        />
      </span>
    </span>
    <span class="text-right shrink-0">
      <span
        class="block text-sm font-semibold tabular-nums"
        :class="tx.kind === 'income' ? 'text-up' : isTransfer ? 'text-muted' : ''"
      >
        {{ sign }}{{ formatPrice(tx.amount, 'BRL', locale) }}
      </span>
      <span
        v-if="!tx.paid && tx.status === 'confirmed'"
        class="block text-[10px] font-semibold uppercase tracking-wide text-amber-500"
      >
        {{ t(tx.kind === 'income' ? 'fin.tx.toReceive' : 'fin.tx.toPay') }}
      </span>
    </span>
  </button>
</template>
