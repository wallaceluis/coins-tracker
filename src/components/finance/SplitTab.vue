<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRightIcon, TrashIcon, UserPlusIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { memberBalances, settleUp, today, type Transfer } from '@/finance/calc'
import { formatPrice } from '@/utils/formatters'

defineEmits<{ go: ['settings'] }>()

const { t, locale } = useI18n()
const fin = useFinance()
const money = (v: number) => formatPrice(v, 'BRL', locale.value)

const balances = computed(() =>
  memberBalances(
    fin.members.value.map((m) => m.user_id),
    fin.transactions.value,
    fin.settlements.value,
  ),
)
const transfers = computed(() => settleUp(balances.value))
const sharedTotal = computed(() =>
  fin.transactions.value
    .filter((t) => t.shared && t.kind === 'expense' && t.status === 'confirmed')
    .reduce((s, t) => s + t.amount, 0),
)

const busy = ref(false)
async function markPaid(tr: Transfer) {
  const msg = t('fin.split.confirmPaid', {
    from: fin.memberName(tr.from),
    to: fin.memberName(tr.to),
    amount: money(tr.amount),
  })
  if (!window.confirm(msg)) return
  busy.value = true
  try {
    await fin.addSettlement({
      from_user: tr.from,
      to_user: tr.to,
      amount: tr.amount,
      date: today(),
    })
  } finally {
    busy.value = false
  }
}
async function undo(id: string) {
  if (window.confirm(t('fin.split.confirmUndo'))) await fin.deleteSettlement(id)
}
</script>

<template>
  <div v-if="fin.members.value.length < 2" class="panel p-6 text-center space-y-3">
    <UserPlusIcon class="w-10 h-10 mx-auto text-accent" />
    <p class="font-semibold">{{ t('fin.split.aloneTitle') }}</p>
    <p class="text-sm text-muted max-w-md mx-auto">{{ t('fin.split.aloneText') }}</p>
    <button type="button" class="btn" @click="$emit('go', 'settings')">
      {{ t('fin.split.invite') }}
    </button>
  </div>

  <div v-else class="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
    <section class="panel p-5 space-y-4">
      <div>
        <h2 class="font-semibold">{{ t('fin.split.balances') }}</h2>
        <p class="text-xs text-muted mt-0.5">
          {{ t('fin.split.hint', { total: money(sharedTotal), n: fin.members.value.length }) }}
        </p>
      </div>
      <ul class="space-y-2">
        <li
          v-for="m in fin.members.value"
          :key="m.user_id"
          class="flex items-center justify-between text-sm"
        >
          <span>{{ m.display_name }}</span>
          <span
            class="font-semibold tabular-nums"
            :class="
              (balances[m.user_id] ?? 0) > 0
                ? 'text-up'
                : (balances[m.user_id] ?? 0) < 0
                  ? 'text-down'
                  : 'text-muted'
            "
          >
            {{
              (balances[m.user_id] ?? 0) > 0
                ? t('fin.split.toReceive', { v: money(balances[m.user_id]!) })
                : (balances[m.user_id] ?? 0) < 0
                  ? t('fin.split.owes', { v: money(-balances[m.user_id]!) })
                  : t('fin.split.even')
            }}
          </span>
        </li>
      </ul>

      <div class="border-t border-line pt-4">
        <h3 class="text-sm font-semibold mb-2">{{ t('fin.split.toSettle') }}</h3>
        <p v-if="!transfers.length" class="text-sm text-muted">{{ t('fin.split.allEven') }}</p>
        <ul class="space-y-2">
          <li
            v-for="tr in transfers"
            :key="`${tr.from}-${tr.to}`"
            class="flex flex-wrap items-center gap-2 text-sm rounded-xl border border-line p-3"
          >
            <span class="font-medium">{{ fin.memberName(tr.from) }}</span>
            <ArrowRightIcon class="w-4 h-4 text-muted" />
            <span class="font-medium">{{ fin.memberName(tr.to) }}</span>
            <span class="ml-auto font-semibold tabular-nums">{{ money(tr.amount) }}</span>
            <button
              type="button"
              class="btn !py-1 !px-2.5 text-xs"
              :disabled="busy"
              @click="markPaid(tr)"
            >
              {{ t('fin.split.markPaid') }}
            </button>
          </li>
        </ul>
      </div>
    </section>

    <section class="panel p-5">
      <h2 class="font-semibold mb-3">{{ t('fin.split.history') }}</h2>
      <p v-if="!fin.settlements.value.length" class="text-sm text-muted">
        {{ t('fin.split.noHistory') }}
      </p>
      <ul class="space-y-1">
        <li
          v-for="s in fin.settlements.value"
          :key="s.id"
          class="flex items-center gap-2 text-sm py-1"
        >
          <span class="text-muted text-xs w-20 shrink-0">
            {{
              new Date(`${s.date}T12:00:00`).toLocaleDateString(locale, {
                day: '2-digit',
                month: 'short',
              })
            }}
          </span>
          <span class="flex-1 truncate"
            >{{ fin.memberName(s.from_user) }} → {{ fin.memberName(s.to_user) }}</span
          >
          <span class="tabular-nums font-medium">{{ money(s.amount) }}</span>
          <button
            type="button"
            class="icon-btn !w-7 !h-7"
            :aria-label="t('fin.delete')"
            @click="undo(s.id)"
          >
            <TrashIcon class="w-3.5 h-3.5" />
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
