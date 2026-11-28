<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ArrowLeftIcon, UserGroupIcon } from '@heroicons/vue/24/outline'
import { useAuth } from '@/finance/useAuth'
import { useFinance } from '@/finance/useFinance'
import { financeEnabled } from '@/finance/supabase'
import AuthPanel from '@/components/finance/AuthPanel.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuth()
const fin = useFinance()

const code = String(route.params.code ?? '')
const info = ref<{ workspace_name: string; expired: boolean } | null>(null)
const state = ref<'loading' | 'ready' | 'invalid' | 'joining'>('loading')

async function load() {
  if (!auth.user.value) return
  state.value = 'loading'
  try {
    info.value = await fin.inviteInfo(code)
    state.value = info.value && !info.value.expired ? 'ready' : 'invalid'
  } catch {
    state.value = 'invalid'
  }
}
onMounted(load)
watch(() => auth.user.value?.id, load)

async function join() {
  state.value = 'joining'
  try {
    await fin.acceptInvite(code)
    router.replace('/financas')
  } catch {
    state.value = 'invalid'
  }
}
</script>

<template>
  <div class="min-h-screen">
    <div class="backdrop" aria-hidden="true" />
    <main class="relative max-w-md mx-auto px-4 py-8 space-y-6">
      <RouterLink
        to="/financas"
        class="inline-flex items-center gap-2 text-sm text-muted hover:text-[var(--text)]"
      >
        <ArrowLeftIcon class="w-4 h-4" /> {{ t('fin.title') }}
      </RouterLink>

      <div v-if="!financeEnabled" class="panel p-6 text-sm text-muted">{{ t('fin.disabled') }}</div>
      <template v-else-if="auth.ready.value">
        <AuthPanel v-if="!auth.user.value" :context="t('fin.invite.loginFirst')" />
        <div v-else class="panel p-6 text-center space-y-4">
          <UserGroupIcon class="w-12 h-12 mx-auto text-accent" />
          <template v-if="state === 'invalid'">
            <p class="font-semibold">{{ t('fin.invite.invalid') }}</p>
            <p class="text-sm text-muted">{{ t('fin.invite.invalidHint') }}</p>
          </template>
          <template v-else-if="info">
            <p class="text-sm text-muted">{{ t('fin.invite.youAreInvited') }}</p>
            <p class="text-xl font-bold">{{ info.workspace_name }}</p>
            <p class="text-sm text-muted">{{ t('fin.invite.explain') }}</p>
            <button
              type="button"
              class="btn w-full py-2.5"
              :disabled="state === 'joining'"
              @click="join"
            >
              {{ state === 'joining' ? t('sending') : t('fin.invite.join') }}
            </button>
          </template>
          <div v-else class="skeleton h-16 w-full" />
        </div>
      </template>
    </main>
  </div>
</template>
