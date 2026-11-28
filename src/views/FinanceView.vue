<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeftIcon,
  ArrowRightStartOnRectangleIcon,
  BellAlertIcon,
  ExclamationTriangleIcon,
  MoonIcon,
  SunIcon,
  UsersIcon,
} from '@heroicons/vue/24/outline'
import { useTheme } from '@/composables/useTheme'
import { financeEnabled } from '@/finance/supabase'
import { useAuth } from '@/finance/useAuth'
import { useFinance } from '@/finance/useFinance'
import AuthPanel from '@/components/finance/AuthPanel.vue'
import SummaryTab from '@/components/finance/SummaryTab.vue'
import TransactionsTab from '@/components/finance/TransactionsTab.vue'
import PortfolioTab from '@/components/finance/PortfolioTab.vue'
import SplitTab from '@/components/finance/SplitTab.vue'
import SettingsTab from '@/components/finance/SettingsTab.vue'

const TABS = ['summary', 'transactions', 'portfolio', 'split', 'settings'] as const
type Tab = (typeof TABS)[number]

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { isDark, toggleTheme } = useTheme()
const auth = useAuth()
const fin = useFinance()

const tab = ref<Tab>(TABS.includes(route.query.tab as Tab) ? (route.query.tab as Tab) : 'summary')
watch(tab, (value) => router.replace({ query: value === 'summary' ? {} : { tab: value } }))

// Abre o espaço quando a pessoa entra; limpa tudo ao sair
watch(
  () => auth.user.value?.id,
  (id, previous) => {
    if (id && id !== previous) fin.init()
    if (!id && previous) fin.reset()
  },
  { immediate: true },
)

const shared = computed(() => fin.members.value.length > 1)

// Link de recuperação de senha: o Supabase abre a sessão e pede a senha nova
const recovering = ref(window.location.hash.includes('type=recovery'))
const newPassword = ref('')
async function savePassword() {
  await auth.updatePassword(newPassword.value)
  recovering.value = false
  history.replaceState(null, '', window.location.pathname)
}
</script>

<template>
  <div class="min-h-screen">
    <div class="backdrop" aria-hidden="true" />
    <div class="relative max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <RouterLink to="/" class="icon-btn shrink-0" :aria-label="t('backToMarket')">
            <ArrowLeftIcon class="w-5 h-5" />
          </RouterLink>
          <div class="leading-tight min-w-0">
            <h1 class="text-xl font-bold tracking-tight">{{ t('fin.title') }}</h1>
            <p v-if="fin.current.value" class="text-xs text-muted flex items-center gap-1 truncate">
              <UsersIcon v-if="shared" class="w-3.5 h-3.5 shrink-0" />
              {{ fin.current.value.name }}
              <template v-if="shared"
                >· {{ t('fin.membersCount', { n: fin.members.value.length }) }}</template
              >
            </p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <select
            v-if="fin.workspaces.value.length > 1"
            :value="fin.currentId.value"
            class="field py-1.5 text-sm w-auto max-w-48"
            :aria-label="t('fin.workspace')"
            @change="fin.openWorkspace(($event.target as HTMLSelectElement).value)"
          >
            <option v-for="w in fin.workspaces.value" :key="w.id" :value="w.id">
              {{ w.name }}
            </option>
          </select>
          <button type="button" class="icon-btn" :aria-label="t('theme')" @click="toggleTheme()">
            <SunIcon v-if="isDark" class="w-5 h-5" />
            <MoonIcon v-else class="w-5 h-5" />
          </button>
          <button
            v-if="auth.user.value"
            type="button"
            class="icon-btn"
            :aria-label="t('fin.auth.signOut')"
            :title="t('fin.auth.signOut')"
            @click="auth.signOut()"
          >
            <ArrowRightStartOnRectangleIcon class="w-5 h-5" />
          </button>
        </div>
      </header>

      <div v-if="!financeEnabled" class="panel p-6 text-sm text-muted">{{ t('fin.disabled') }}</div>

      <template v-else-if="auth.ready.value">
        <form
          v-if="recovering && auth.user.value"
          class="panel max-w-md mx-auto p-6 space-y-3"
          @submit.prevent="savePassword"
        >
          <h2 class="font-semibold">{{ t('fin.auth.newPassword') }}</h2>
          <input
            v-model="newPassword"
            type="password"
            minlength="6"
            required
            autocomplete="new-password"
            class="field py-2.5"
          />
          <button type="submit" class="btn w-full py-2.5">{{ t('fin.save') }}</button>
        </form>

        <AuthPanel v-else-if="!auth.user.value" />

        <template v-else>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              :aria-label="t('fin.title')"
              class="tabs max-w-full overflow-x-auto [scrollbar-width:none]"
            >
              <button
                v-for="k in TABS"
                :key="k"
                role="tab"
                type="button"
                class="whitespace-nowrap"
                :aria-selected="tab === k"
                :class="{ active: tab === k }"
                @click="tab = k"
              >
                {{ t(`fin.tabs.${k}`) }}
                <span
                  v-if="k === 'transactions' && fin.pending.value.length"
                  class="ml-1 inline-grid place-items-center min-w-5 h-5 px-1 rounded-full bg-down text-white text-[10px]"
                >
                  {{ fin.pending.value.length }}
                </span>
              </button>
            </div>
          </div>

          <button
            v-if="fin.pending.value.length && tab !== 'transactions'"
            type="button"
            class="panel w-full p-3 flex items-center gap-3 text-sm text-left hover:border-accent"
            @click="tab = 'transactions'"
          >
            <BellAlertIcon class="w-5 h-5 text-accent shrink-0" />
            <span class="flex-1">{{
              t('fin.pendingBanner', { n: fin.pending.value.length })
            }}</span>
            <span class="text-accent font-semibold">{{ t('fin.review') }}</span>
          </button>

          <div
            v-if="fin.error.value"
            role="alert"
            class="panel p-4 flex items-center gap-3 border-down/30"
          >
            <ExclamationTriangleIcon class="w-5 h-5 text-down shrink-0" />
            <p class="flex-1 text-sm">
              {{ t('fin.loadError') }} <span class="text-muted">({{ fin.error.value }})</span>
            </p>
            <button type="button" class="btn" @click="fin.init()">{{ t('retry') }}</button>
          </div>

          <div v-if="fin.loading.value && !fin.current.value" class="panel p-6 space-y-3">
            <div class="skeleton h-6 w-48" />
            <div class="skeleton h-32 w-full" />
          </div>

          <template v-else-if="fin.current.value">
            <SummaryTab v-if="tab === 'summary'" @go="tab = $event" />
            <TransactionsTab v-else-if="tab === 'transactions'" />
            <PortfolioTab v-else-if="tab === 'portfolio'" />
            <SplitTab v-else-if="tab === 'split'" @go="tab = $event" />
            <SettingsTab v-else />
          </template>
        </template>
      </template>
    </div>
  </div>
</template>
