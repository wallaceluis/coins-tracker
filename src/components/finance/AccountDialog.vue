<script setup lang="ts">
/** Cadastro e edição de conta (corrente, poupança, dinheiro) ou cartão de crédito. */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { ACCOUNT_KINDS, type Account, type AccountKind } from '@/finance/types'

const props = defineProps<{ account?: Account | null; defaultKind?: AccountKind }>()
const open = defineModel<boolean>('open', { required: true })

const { t } = useI18n()
const fin = useFinance()

/** Cores prontas: escolher é mais rápido que um seletor de cor */
const COLORS = [
  '#8b5cf6',
  '#6366f1',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#ec4899',
  '#334155',
]

const dialog = ref<HTMLDialogElement | null>(null)
const name = ref('')
const kind = ref<AccountKind>('checking')
const opening = ref<number | null>(0)
const color = ref(COLORS[0]!)
const limit = ref<number | null>(null)
const closingDay = ref<number | null>(null)
const dueDay = ref<number | null>(null)
const busy = ref(false)
const failure = ref<string | null>(null)

const isCard = computed(() => kind.value === 'credit')

watch(open, (value) => {
  if (!value) return dialog.value?.close()
  const a = props.account
  name.value = a?.name ?? ''
  kind.value = a?.kind ?? props.defaultKind ?? 'checking'
  opening.value = a?.opening_balance ?? 0
  color.value = a?.color ?? COLORS[0]!
  limit.value = a?.credit_limit ?? null
  closingDay.value = a?.closing_day ?? null
  dueDay.value = a?.due_day ?? null
  failure.value = null
  dialog.value?.showModal()
})

async function save() {
  if (!name.value.trim()) return
  if (isCard.value && (!closingDay.value || !dueDay.value))
    return void (failure.value = t('fin.acc.cardDaysRequired'))
  busy.value = true
  try {
    await fin.saveAccount(
      {
        name: name.value.trim(),
        kind: kind.value,
        color: color.value,
        // No cartão o "saldo inicial" é a fatura que já estava em aberto (negativo)
        opening_balance: isCard.value ? -Math.abs(opening.value ?? 0) : (opening.value ?? 0),
        credit_limit: isCard.value ? limit.value : null,
        closing_day: isCard.value ? closingDay.value : null,
        due_day: isCard.value ? dueDay.value : null,
        archived: props.account?.archived ?? false,
      },
      props.account?.id,
    )
    open.value = false
  } catch (err) {
    failure.value = (err as Error).message
  } finally {
    busy.value = false
  }
}

async function archive() {
  const a = props.account
  if (!a) return
  await fin.saveAccount({ ...a, archived: !a.archived }, a.id)
  open.value = false
}
async function remove() {
  const a = props.account
  if (a && window.confirm(t('fin.set.confirmDeleteAccount', { name: a.name }))) {
    await fin.deleteAccount(a.id)
    open.value = false
  }
}
</script>

<template>
  <dialog
    ref="dialog"
    class="sheet panel p-0 text-[var(--text)] backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    @close="open = false"
  >
    <form class="p-5 sm:p-6 space-y-4" @submit.prevent="save">
      <div class="flex items-center justify-between gap-4">
        <h2 class="text-lg font-semibold">
          {{ t(account ? 'fin.acc.edit' : isCard ? 'fin.acc.newCard' : 'fin.acc.new') }}
        </h2>
        <button type="button" class="icon-btn" :aria-label="t('close')" @click="open = false">
          <XMarkIcon class="w-5 h-5" />
        </button>
      </div>

      <!-- Prévia ao vivo de como o cartão/conta vai aparecer -->
      <div
        class="credit-card"
        :style="{ background: `linear-gradient(135deg, ${color}, #0f172a)` }"
      >
        <p class="text-xs opacity-80">{{ t(`fin.accountKind.${kind}`) }}</p>
        <p class="text-lg font-bold mt-6 truncate">{{ name || t('fin.acc.namePlaceholder') }}</p>
      </div>

      <label class="block">
        <span class="text-xs text-muted">{{ t('fin.acc.name') }}</span>
        <input
          v-model="name"
          required
          maxlength="40"
          class="field mt-1 py-2.5"
          :placeholder="t('fin.set.newAccount')"
        />
      </label>

      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.set.accountType') }}</span>
          <select v-model="kind" class="field mt-1 py-2.5" :disabled="!!account">
            <option v-for="k in ACCOUNT_KINDS" :key="k" :value="k">
              {{ t(`fin.accountKind.${k}`) }}
            </option>
          </select>
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{
            t(isCard ? 'fin.acc.openInvoice' : 'fin.acc.opening')
          }}</span>
          <input
            v-model.number="opening"
            type="number"
            step="0.01"
            class="field mt-1 py-2.5 tabular-nums"
          />
        </label>
      </div>

      <div v-if="isCard" class="grid grid-cols-3 gap-3">
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.acc.limit') }}</span>
          <input
            v-model.number="limit"
            type="number"
            min="0"
            step="100"
            class="field mt-1 py-2.5 tabular-nums"
          />
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.acc.closingDay') }}</span>
          <input
            v-model.number="closingDay"
            type="number"
            min="1"
            max="31"
            required
            class="field mt-1 py-2.5 tabular-nums"
          />
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.acc.dueDay') }}</span>
          <input
            v-model.number="dueDay"
            type="number"
            min="1"
            max="31"
            required
            class="field mt-1 py-2.5 tabular-nums"
          />
        </label>
      </div>

      <fieldset>
        <legend class="text-xs text-muted mb-1.5">{{ t('fin.set.color') }}</legend>
        <div class="flex gap-2">
          <button
            v-for="c in COLORS"
            :key="c"
            type="button"
            class="w-8 h-8 rounded-full ring-offset-2 ring-offset-[var(--panel)]"
            :class="{ 'ring-2 ring-[var(--text)]': color === c }"
            :style="{ background: c }"
            :aria-label="c"
            :aria-pressed="color === c"
            @click="color = c"
          />
        </div>
      </fieldset>

      <p v-if="failure" class="text-sm text-down" role="alert">{{ failure }}</p>

      <div class="flex flex-wrap gap-2">
        <template v-if="account">
          <button type="button" class="btn btn-ghost !text-down" @click="remove">
            {{ t('fin.delete') }}
          </button>
          <button type="button" class="btn btn-ghost" @click="archive">
            {{ t(account.archived ? 'fin.acc.unarchive' : 'fin.acc.archive') }}
          </button>
        </template>
        <button type="submit" class="btn flex-1 py-3" :disabled="busy">{{ t('fin.save') }}</button>
      </div>
    </form>
  </dialog>
</template>
