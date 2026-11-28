<script setup lang="ts">
/**
 * Objetivos: quanto juntar, quanto já tem, até quando. Mostra o progresso e quanto
 * precisa guardar por mês para chegar no prazo.
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { PencilSquareIcon, PlusIcon, TrashIcon } from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { today } from '@/finance/calc'
import { formatPercent, formatPrice } from '@/utils/formatters'
import type { Goal } from '@/finance/types'

const { t, locale } = useI18n()
const fin = useFinance()
const money = (v: number) => formatPrice(v, 'BRL', locale.value)

const EMOJIS = ['🎯', '🛟', '✈️', '🏠', '🚗', '🎓', '💍', '👶', '🏖️', '💻']
const COLORS = ['#10b981', '#6366f1', '#0ea5e9', '#f59e0b', '#f43f5e', '#8b5cf6']

/** Meses inteiros até o prazo (mínimo 1) */
function monthsLeft(deadline: string) {
  const [y, m] = deadline.split('-').map(Number) as [number, number]
  const now = new Date()
  return Math.max(1, (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth()))
}

const cards = computed(() =>
  fin.goals.value.map((g) => {
    const ratio = Math.min(1, g.saved_amount / g.target_amount)
    const missing = Math.max(0, g.target_amount - g.saved_amount)
    const perMonth = g.deadline && missing > 0 ? missing / monthsLeft(g.deadline) : null
    const late = !!g.deadline && g.deadline < today() && missing > 0
    return { g, ratio, missing, perMonth, late }
  }),
)

// Anel de progresso
const R = 30
const C = 2 * Math.PI * R

// ---------- Formulário ----------
const formOpen = ref(false)
const editing = ref<Goal | null>(null)
const name = ref('')
const target = ref<number | null>(null)
const saved = ref<number | null>(0)
const deadline = ref('')
const emoji = ref(EMOJIS[0]!)
const color = ref(COLORS[0]!)
function openForm(g: Goal | null = null) {
  editing.value = g
  name.value = g?.name ?? ''
  target.value = g?.target_amount ?? null
  saved.value = g?.saved_amount ?? 0
  deadline.value = g?.deadline ?? ''
  emoji.value = g?.emoji ?? EMOJIS[0]!
  color.value = g?.color ?? COLORS[0]!
  formOpen.value = true
}
async function save() {
  if (!name.value.trim() || !target.value) return
  await fin.saveGoal(
    {
      name: name.value.trim(),
      target_amount: target.value,
      saved_amount: saved.value ?? 0,
      deadline: deadline.value || null,
      emoji: emoji.value,
      color: color.value,
    },
    editing.value?.id,
  )
  formOpen.value = false
}

// Guardar / retirar dinheiro do objetivo
async function deposit(g: Goal, sign: 1 | -1) {
  const raw = window.prompt(
    t(sign > 0 ? 'fin.goal.depositPrompt' : 'fin.goal.withdrawPrompt', { name: g.name }),
  )
  const value = Number((raw ?? '').replace(/\./g, '').replace(',', '.'))
  if (!value || value <= 0) return
  const { id, workspace_id: _ws, ...rest } = g
  void _ws
  await fin.saveGoal({ ...rest, saved_amount: Math.max(0, g.saved_amount + sign * value) }, id)
}
async function remove(g: Goal) {
  if (window.confirm(t('fin.goal.confirmDelete', { name: g.name }))) await fin.deleteGoal(g.id)
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex justify-end">
      <button type="button" class="btn inline-flex items-center gap-1.5" @click="openForm()">
        <PlusIcon class="w-4 h-4" /> {{ t('fin.goal.new') }}
      </button>
    </div>

    <form v-if="formOpen" class="panel p-5 space-y-4" @submit.prevent="save">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="block sm:col-span-2">
          <span class="text-xs text-muted">{{ t('fin.goal.name') }}</span>
          <input
            v-model="name"
            required
            maxlength="60"
            class="field mt-1 py-2.5"
            :placeholder="t('fin.goal.namePlaceholder')"
          />
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.goal.target') }}</span>
          <input
            v-model.number="target"
            type="number"
            min="1"
            step="0.01"
            required
            class="field mt-1 py-2.5 tabular-nums"
          />
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.goal.saved') }}</span>
          <input
            v-model.number="saved"
            type="number"
            min="0"
            step="0.01"
            class="field mt-1 py-2.5 tabular-nums"
          />
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.goal.deadline') }}</span>
          <input v-model="deadline" type="date" class="field mt-1 py-2.5" />
        </label>
      </div>
      <div class="flex flex-wrap gap-1.5" role="radiogroup" :aria-label="t('fin.goal.icon')">
        <button
          v-for="e in EMOJIS"
          :key="e"
          type="button"
          role="radio"
          class="w-10 h-10 rounded-xl text-xl border border-line"
          :class="{ 'bg-accent/15 border-accent': emoji === e }"
          :aria-checked="emoji === e"
          @click="emoji = e"
        >
          {{ e }}
        </button>
      </div>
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
      <div class="flex gap-2">
        <button type="submit" class="btn">{{ t('fin.save') }}</button>
        <button type="button" class="btn btn-ghost" @click="formOpen = false">
          {{ t('fin.cancel') }}
        </button>
      </div>
    </form>

    <div v-if="!cards.length && !formOpen" class="panel p-8 text-center space-y-2">
      <p class="text-4xl">🎯</p>
      <p class="font-semibold">{{ t('fin.goal.emptyTitle') }}</p>
      <p class="text-sm text-muted max-w-sm mx-auto">{{ t('fin.goal.emptyText') }}</p>
    </div>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <article v-for="c in cards" :key="c.g.id" class="panel p-5 space-y-4">
        <div class="flex items-center gap-4">
          <svg viewBox="0 0 72 72" class="w-18 h-18 shrink-0 -rotate-90" aria-hidden="true">
            <circle cx="36" cy="36" :r="R" fill="none" stroke="var(--line)" stroke-width="7" />
            <circle
              cx="36"
              cy="36"
              :r="R"
              fill="none"
              :stroke="c.g.color"
              stroke-width="7"
              stroke-linecap="round"
              :stroke-dasharray="`${c.ratio * C} ${C}`"
            />
            <text
              x="36"
              y="36"
              class="rotate-90 origin-center"
              text-anchor="middle"
              dominant-baseline="central"
              font-size="24"
            >
              {{ c.g.emoji }}
            </text>
          </svg>
          <div class="min-w-0 flex-1">
            <h3 class="font-semibold truncate">{{ c.g.name }}</h3>
            <p class="text-sm tabular-nums">
              <b>{{ money(c.g.saved_amount) }}</b>
              <span class="text-muted"> / {{ money(c.g.target_amount) }}</span>
            </p>
            <p class="text-xs text-muted">{{ formatPercent(c.ratio * 100, locale, false) }}</p>
          </div>
        </div>
        <p v-if="c.ratio >= 1" class="text-sm text-up font-semibold">{{ t('fin.goal.done') }}</p>
        <p v-else-if="c.late" class="text-sm text-down">
          {{ t('fin.goal.late', { v: money(c.missing) }) }}
        </p>
        <p v-else-if="c.perMonth" class="text-sm text-muted">
          {{ t('fin.goal.perMonth', { v: money(c.perMonth) }) }}
        </p>
        <div class="flex gap-2">
          <button type="button" class="btn flex-1" @click="deposit(c.g, 1)">
            {{ t('fin.goal.deposit') }}
          </button>
          <button type="button" class="btn btn-ghost" @click="deposit(c.g, -1)">
            {{ t('fin.goal.withdraw') }}
          </button>
          <button type="button" class="icon-btn" :aria-label="t('fin.edit')" @click="openForm(c.g)">
            <PencilSquareIcon class="w-4 h-4" />
          </button>
          <button type="button" class="icon-btn" :aria-label="t('fin.delete')" @click="remove(c.g)">
            <TrashIcon class="w-4 h-4" />
          </button>
        </div>
      </article>
    </div>
  </div>
</template>
