<script setup lang="ts">
/**
 * Convite para instalar o app na tela inicial.
 * - Android/Chrome: usa o evento beforeinstallprompt e instala com um toque.
 * - iPhone/Safari: não existe botão de instalar; mostra o caminho Compartilhar → Tela de Início.
 * Some quando o app já está instalado (display-mode standalone) ou se a pessoa fechar.
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import { ArrowDownTrayIcon, ArrowUpOnSquareIcon, XMarkIcon } from '@heroicons/vue/24/outline'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const { t } = useI18n()
const dismissed = useStorage('fin:install-dismissed', false)
const deferred = ref<BeforeInstallPromptEvent | null>(null)

const standalone =
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true)
const ios = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent)

const visible = computed(() => !standalone && !dismissed.value && (deferred.value !== null || ios))

function onPrompt(e: Event) {
  e.preventDefault() // guarda o evento para instalar quando a pessoa tocar no botão
  deferred.value = e as BeforeInstallPromptEvent
}
onMounted(() => window.addEventListener('beforeinstallprompt', onPrompt))
onUnmounted(() => window.removeEventListener('beforeinstallprompt', onPrompt))

async function install() {
  if (!deferred.value) return
  await deferred.value.prompt()
  const { outcome } = await deferred.value.userChoice
  if (outcome === 'accepted') dismissed.value = true
  deferred.value = null
}
</script>

<template>
  <div
    v-if="visible"
    class="panel p-3 flex items-center gap-3"
    role="region"
    :aria-label="t('fin.install.title')"
  >
    <img src="/pwa-64x64.png" alt="" class="w-10 h-10 rounded-xl shrink-0" />
    <div class="flex-1 min-w-0 text-sm">
      <p class="font-semibold">{{ t('fin.install.title') }}</p>
      <p v-if="deferred" class="text-xs text-muted">{{ t('fin.install.android') }}</p>
      <p v-else class="text-xs text-muted">
        {{ t('fin.install.ios1') }}
        <ArrowUpOnSquareIcon class="inline w-4 h-4 -mt-0.5" aria-hidden="true" />
        {{ t('fin.install.ios2') }}
      </p>
    </div>
    <button
      v-if="deferred"
      type="button"
      class="btn inline-flex items-center gap-1.5 shrink-0"
      @click="install"
    >
      <ArrowDownTrayIcon class="w-4 h-4" /> {{ t('fin.install.button') }}
    </button>
    <button
      type="button"
      class="icon-btn !w-8 !h-8 shrink-0"
      :aria-label="t('close')"
      @click="dismissed = true"
    >
      <XMarkIcon class="w-4 h-4" />
    </button>
  </div>
</template>
