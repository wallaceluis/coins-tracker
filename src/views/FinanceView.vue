<script setup lang="ts">
/**
 * Casca da área de Finanças.
 * - Computador: menu lateral com todas as seções.
 * - Celular: barra fixa no rodapé (Início, Lançamentos, +, Cartões, Mais), como um app nativo.
 * O botão "+" abre o formulário de lançamento de qualquer tela. Também abre direto pelos
 * atalhos do ícone instalado (?novo=expense) e pelo "Compartilhar" do Android
 * (/financas/compartilhar?text=...), que lê o texto como uma notificação de banco.
 */
import { computed, onMounted, ref, watch, type Component } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeftIcon,
  ArrowRightStartOnRectangleIcon,
  ArrowsRightLeftIcon,
  BellAlertIcon,
  ChartPieIcon,
  Cog6ToothIcon,
  CreditCardIcon,
  EllipsisHorizontalCircleIcon,
  ExclamationTriangleIcon,
  HomeIcon,
  ListBulletIcon,
  MoonIcon,
  PlusIcon,
  PresentationChartLineIcon,
  SunIcon,
  TrophyIcon,
  UsersIcon,
} from '@heroicons/vue/24/outline'
import { useTheme } from '@/composables/useTheme'
import { financeEnabled } from '@/finance/supabase'
import { useAuth } from '@/finance/useAuth'
import { useFinance } from '@/finance/useFinance'
import { parseNotification } from '../../shared/notification'
import type { EntryKind } from '@/finance/types'
import AuthPanel from '@/components/finance/AuthPanel.vue'
import InstallPrompt from '@/components/finance/InstallPrompt.vue'
import SummaryTab from '@/components/finance/SummaryTab.vue'
import TransactionsTab from '@/components/finance/TransactionsTab.vue'
import AccountsTab from '@/components/finance/AccountsTab.vue'
import ReportsTab from '@/components/finance/ReportsTab.vue'
import GoalsTab from '@/components/finance/GoalsTab.vue'
import PortfolioTab from '@/components/finance/PortfolioTab.vue'
import SplitTab from '@/components/finance/SplitTab.vue'
import SettingsTab from '@/components/finance/SettingsTab.vue'
import TransactionDialog, { type TxPrefill } from '@/components/finance/TransactionDialog.vue'

const SECTIONS = [
  'home',
  'transactions',
  'accounts',
  'reports',
  'goals',
  'portfolio',
  'split',
  'settings',
] as const
type Section = (typeof SECTIONS)[number]

const ICONS: Record<Section, Component> = {
  home: HomeIcon,
  transactions: ListBulletIcon,
  accounts: CreditCardIcon,
  reports: ChartPieIcon,
  goals: TrophyIcon,
  portfolio: PresentationChartLineIcon,
  split: ArrowsRightLeftIcon,
  settings: Cog6ToothIcon,
}
/** Seções que ficam no "Mais" da barra do celular */
const MORE: Section[] = ['reports', 'goals', 'portfolio', 'split', 'settings']

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { isDark, toggleTheme } = useTheme()
const auth = useAuth()
const fin = useFinance()

// Aceita os nomes antigos da URL (?tab=summary)
const fromQuery = (q: unknown): Section =>
  q === 'summary' ? 'home' : SECTIONS.includes(q as Section) ? (q as Section) : 'home'
const section = ref<Section>(fromQuery(route.query.tab))
watch(section, (value) => {
  router.replace({ path: '/financas', query: value === 'home' ? {} : { tab: value } })
  moreOpen.value = false
  window.scrollTo({ top: 0 })
})
function go(target: string) {
  section.value = fromQuery(target)
}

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
const moreOpen = ref(false)

// ---------- Novo lançamento (botão +, atalhos e compartilhar) ----------
const txOpen = ref(false)
const txKind = ref<EntryKind>('expense')
const txPrefill = ref<TxPrefill | null>(null)
function newTx(kind: EntryKind = 'expense', prefill: TxPrefill | null = null) {
  txKind.value = kind
  txPrefill.value = prefill
  txOpen.value = true
}

onMounted(() => {
  const novo = route.query.novo
  if (novo === 'expense' || novo === 'income' || novo === 'transfer') {
    newTx(novo)
    router.replace({ query: {} })
  }
  // Android: "Compartilhar" um SMS ou texto com o app instalado
  if (route.name === 'share') {
    const text = [route.query.title, route.query.text]
      .filter((x) => typeof x === 'string')
      .join(' ')
    const parsed = parseNotification(text)
    newTx(parsed?.kind ?? 'expense', {
      amount: parsed?.amount,
      description: parsed?.description || text.slice(0, 120),
      date: parsed?.date,
      raw_text: text,
    })
    router.replace('/financas')
  }
})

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
  <div class="min-h-screen pb-24 lg:pb-0">
    <div class="backdrop" aria-hidden="true" />

    <div v-if="!financeEnabled" class="relative max-w-xl mx-auto p-6">
      <div class="panel p-6 text-sm text-muted">{{ t('fin.disabled') }}</div>
    </div>

    <template v-else-if="auth.ready.value">
      <!-- ---------- Fora do app: login e nova senha ---------- -->
      <div v-if="recovering && auth.user.value" class="relative max-w-md mx-auto px-4 py-10">
        <form class="panel p-6 space-y-3" @submit.prevent="savePassword">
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
      </div>

      <div v-else-if="!auth.user.value" class="relative px-4 py-10 space-y-6">
        <RouterLink
          to="/"
          class="block max-w-md mx-auto text-sm text-muted hover:text-[var(--text)]"
        >
          <ArrowLeftIcon class="inline w-4 h-4 -mt-0.5" /> {{ t('backToMarket') }}
        </RouterLink>
        <AuthPanel />
      </div>

      <!-- ---------- App ---------- -->
      <div
        v-else
        class="relative max-w-7xl mx-auto lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 px-4 sm:px-6 py-5 sm:py-8"
      >
        <!-- Menu lateral (computador) -->
        <aside class="hidden lg:block">
          <div class="sticky top-8 space-y-6">
            <RouterLink to="/" class="flex items-center gap-3">
              <img src="/pwa-64x64.png" alt="" class="w-9 h-9 rounded-xl" />
              <span class="font-bold">{{ t('fin.title') }}</span>
            </RouterLink>
            <button
              type="button"
              class="btn w-full py-2.5 inline-flex items-center justify-center gap-1.5"
              @click="newTx()"
            >
              <PlusIcon class="w-4 h-4" /> {{ t('fin.tx.new') }}
            </button>
            <nav class="side-nav space-y-0.5" :aria-label="t('fin.title')">
              <button
                v-for="s in SECTIONS"
                :key="s"
                type="button"
                :class="{ active: section === s }"
                :aria-current="section === s ? 'page' : undefined"
                @click="section = s"
              >
                <component :is="ICONS[s]" class="w-5 h-5" />
                <span class="flex-1 text-left">{{ t(`fin.nav.${s}`) }}</span>
                <span
                  v-if="s === 'transactions' && fin.pending.value.length"
                  class="grid place-items-center min-w-5 h-5 px-1 rounded-full bg-down text-white text-[10px]"
                >
                  {{ fin.pending.value.length }}
                </span>
              </button>
            </nav>
          </div>
        </aside>

        <main class="space-y-5 min-w-0">
          <header class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <RouterLink
                to="/"
                class="icon-btn shrink-0 lg:hidden"
                :aria-label="t('backToMarket')"
              >
                <ArrowLeftIcon class="w-5 h-5" />
              </RouterLink>
              <div class="leading-tight min-w-0">
                <h1 class="text-xl sm:text-2xl font-bold tracking-tight">
                  {{ t(`fin.nav.${section}`) }}
                </h1>
                <p
                  v-if="fin.current.value"
                  class="text-xs text-muted flex items-center gap-1 truncate"
                >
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
                class="field py-1.5 text-sm w-auto max-w-40"
                :aria-label="t('fin.workspace')"
                @change="fin.openWorkspace(($event.target as HTMLSelectElement).value)"
              >
                <option v-for="w in fin.workspaces.value" :key="w.id" :value="w.id">
                  {{ w.name }}
                </option>
              </select>
              <button
                type="button"
                class="icon-btn"
                :aria-label="t('theme')"
                @click="toggleTheme()"
              >
                <SunIcon v-if="isDark" class="w-5 h-5" />
                <MoonIcon v-else class="w-5 h-5" />
              </button>
              <button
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

          <InstallPrompt />

          <button
            v-if="fin.pending.value.length && section !== 'transactions'"
            type="button"
            class="panel w-full p-3 flex items-center gap-3 text-sm text-left hover:border-accent"
            @click="section = 'transactions'"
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
            <SummaryTab v-if="section === 'home'" @go="go" @new="newTx" />
            <TransactionsTab v-else-if="section === 'transactions'" />
            <AccountsTab v-else-if="section === 'accounts'" @new="newTx" />
            <ReportsTab v-else-if="section === 'reports'" />
            <GoalsTab v-else-if="section === 'goals'" />
            <PortfolioTab v-else-if="section === 'portfolio'" />
            <SplitTab v-else-if="section === 'split'" @go="go" />
            <SettingsTab v-else />
          </template>
        </main>
      </div>

      <!-- ---------- Barra do celular ---------- -->
      <template v-if="auth.user.value && !recovering">
        <nav class="bottom-nav lg:hidden" :aria-label="t('fin.title')">
          <button type="button" :class="{ active: section === 'home' }" @click="section = 'home'">
            <HomeIcon class="w-6 h-6" /> {{ t('fin.nav.home') }}
          </button>
          <button
            type="button"
            class="relative"
            :class="{ active: section === 'transactions' }"
            @click="section = 'transactions'"
          >
            <ListBulletIcon class="w-6 h-6" /> {{ t('fin.nav.transactionsShort') }}
            <span
              v-if="fin.pending.value.length"
              class="absolute top-0.5 right-[calc(50%-1.25rem)] grid place-items-center min-w-4 h-4 px-1 rounded-full bg-down text-white text-[9px]"
            >
              {{ fin.pending.value.length }}
            </span>
          </button>
          <div>
            <button type="button" class="fab" :aria-label="t('fin.tx.new')" @click="newTx()">
              <PlusIcon class="w-7 h-7" />
            </button>
          </div>
          <button
            type="button"
            :class="{ active: section === 'accounts' }"
            @click="section = 'accounts'"
          >
            <CreditCardIcon class="w-6 h-6" /> {{ t('fin.nav.accountsShort') }}
          </button>
          <button
            type="button"
            :class="{ active: MORE.includes(section) }"
            :aria-expanded="moreOpen"
            @click="moreOpen = !moreOpen"
          >
            <EllipsisHorizontalCircleIcon class="w-6 h-6" /> {{ t('fin.nav.more') }}
          </button>
        </nav>

        <!-- "Mais": as outras seções num painel que sobe do rodapé -->
        <div v-if="moreOpen" class="fixed inset-0 z-20 lg:hidden" @click.self="moreOpen = false">
          <div class="absolute inset-0 bg-black/40" aria-hidden="true" @click="moreOpen = false" />
          <div class="absolute inset-x-3 bottom-24 panel p-2 grid grid-cols-3 gap-1">
            <button
              v-for="s in MORE"
              :key="s"
              type="button"
              class="flex flex-col items-center gap-1.5 rounded-xl py-3 text-xs font-medium"
              :class="
                section === s ? 'bg-accent/15 text-accent' : 'text-muted hover:text-[var(--text)]'
              "
              @click="section = s"
            >
              <component :is="ICONS[s]" class="w-6 h-6" />
              {{ t(`fin.nav.${s}`) }}
            </button>
          </div>
        </div>
      </template>

      <TransactionDialog v-model:open="txOpen" :default-kind="txKind" :prefill="txPrefill" />
    </template>
  </div>
</template>
