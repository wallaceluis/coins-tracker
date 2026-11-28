<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { WalletIcon } from '@heroicons/vue/24/outline'
import { useAuth } from '@/finance/useAuth'

defineProps<{ context?: string }>()

const { t } = useI18n()
const auth = useAuth()

const mode = ref<'signin' | 'signup' | 'reset'>('signin')
const name = ref('')
const email = ref('')
const password = ref('')
const busy = ref(false)
const message = ref<string | null>(null)
const failure = ref<string | null>(null)

function explain(err: unknown): string {
  const msg = (err as Error).message ?? ''
  if (/invalid login/i.test(msg)) return t('fin.auth.invalid')
  if (/not confirmed/i.test(msg)) return t('fin.auth.notConfirmed')
  if (/already registered/i.test(msg)) return t('fin.auth.exists')
  if (/password/i.test(msg)) return t('fin.auth.weak')
  if (/rate limit/i.test(msg)) return t('fin.auth.rate')
  return msg || t('fin.error')
}

async function submit() {
  busy.value = true
  message.value = failure.value = null
  try {
    if (mode.value === 'signin') await auth.signIn(email.value.trim(), password.value)
    else if (mode.value === 'signup') {
      const needsConfirm = await auth.signUp(email.value.trim(), password.value, name.value.trim())
      if (needsConfirm) message.value = t('fin.auth.checkEmail', { email: email.value.trim() })
    } else {
      await auth.resetPassword(email.value.trim())
      message.value = t('fin.auth.resetSent')
    }
  } catch (err) {
    failure.value = explain(err)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="panel max-w-md mx-auto p-6 sm:p-8">
    <div class="flex items-center gap-3 mb-5">
      <span class="w-10 h-10 rounded-xl bg-accent/15 text-accent grid place-items-center">
        <WalletIcon class="w-5 h-5" />
      </span>
      <div>
        <h2 class="text-lg font-semibold">{{ t('fin.title') }}</h2>
        <p class="text-sm text-muted">{{ context ?? t('fin.auth.pitch') }}</p>
      </div>
    </div>

    <div v-if="mode !== 'reset'" role="tablist" class="tabs tabs-sm w-full mb-4">
      <button
        v-for="m in ['signin', 'signup'] as const"
        :key="m"
        type="button"
        role="tab"
        class="flex-1"
        :aria-selected="mode === m"
        :class="{ active: mode === m }"
        @click="((mode = m), (failure = message = null))"
      >
        {{ t(m === 'signin' ? 'fin.auth.signIn' : 'fin.auth.signUp') }}
      </button>
    </div>

    <form class="space-y-3" @submit.prevent="submit">
      <label v-if="mode === 'signup'" class="block">
        <span class="text-xs text-muted">{{ t('fin.auth.name') }}</span>
        <input
          v-model="name"
          required
          maxlength="40"
          autocomplete="nickname"
          class="field mt-1 py-2.5"
        />
      </label>
      <label class="block">
        <span class="text-xs text-muted">{{ t('email') }}</span>
        <input
          v-model="email"
          type="email"
          required
          autocomplete="email"
          class="field mt-1 py-2.5"
        />
      </label>
      <label v-if="mode !== 'reset'" class="block">
        <span class="text-xs text-muted">{{ t('fin.auth.password') }}</span>
        <input
          v-model="password"
          type="password"
          required
          minlength="6"
          :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'"
          class="field mt-1 py-2.5"
        />
      </label>

      <p v-if="failure" class="text-sm text-down" role="alert">{{ failure }}</p>
      <p v-if="message" class="text-sm text-up" role="status">{{ message }}</p>

      <button type="submit" class="btn w-full py-2.5" :disabled="busy">
        {{
          busy
            ? t('sending')
            : t(
                mode === 'signin'
                  ? 'fin.auth.signIn'
                  : mode === 'signup'
                    ? 'fin.auth.create'
                    : 'fin.auth.sendReset',
              )
        }}
      </button>
    </form>

    <button
      type="button"
      class="mt-4 text-xs text-muted underline"
      @click="((mode = mode === 'reset' ? 'signin' : 'reset'), (failure = message = null))"
    >
      {{ t(mode === 'reset' ? 'fin.auth.back' : 'fin.auth.forgot') }}
    </button>
  </div>
</template>
