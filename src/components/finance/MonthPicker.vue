<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/vue/24/outline'
import { shiftMonth } from '@/finance/calc'

const month = defineModel<string>({ required: true })
const { t, locale } = useI18n()

const label = computed(() => {
  const [y, m] = month.value.split('-').map(Number) as [number, number]
  const text = new Date(y, m - 1, 1).toLocaleDateString(locale.value, {
    month: 'long',
    year: 'numeric',
  })
  // Só a primeira letra ("Novembro de 2026", não "Novembro De 2026")
  return text.charAt(0).toUpperCase() + text.slice(1)
})
</script>

<template>
  <div class="inline-flex items-center gap-1">
    <button
      type="button"
      class="icon-btn"
      :aria-label="t('fin.prevMonth')"
      @click="month = shiftMonth(month, -1)"
    >
      <ChevronLeftIcon class="w-4 h-4" />
    </button>
    <span class="min-w-36 text-center text-sm font-semibold" aria-live="polite">{{ label }}</span>
    <button
      type="button"
      class="icon-btn"
      :aria-label="t('fin.nextMonth')"
      @click="month = shiftMonth(month, 1)"
    >
      <ChevronRightIcon class="w-4 h-4" />
    </button>
  </div>
</template>
