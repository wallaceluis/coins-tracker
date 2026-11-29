<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ClipboardDocumentIcon,
  DevicePhoneMobileIcon,
  LinkIcon,
  PlusIcon,
  TrashIcon,
  UsersIcon,
} from '@heroicons/vue/24/outline'
import { useFinance } from '@/finance/useFinance'
import { useAuth } from '@/finance/useAuth'
import { formatPrice } from '@/utils/formatters'
import type { Category, TxKind } from '@/finance/types'

const { t, locale } = useI18n()
const fin = useFinance()
const { user } = useAuth()

const me = computed(() => fin.members.value.find((m) => m.user_id === user.value?.id) ?? null)
const isOwner = computed(() => me.value?.role === 'owner')
const origin = window.location.origin

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = text
    setTimeout(() => (copied.value = null), 2000)
  } catch {
    window.prompt(t('fin.set.copyManually'), text)
  }
}
const copied = ref<string | null>(null)

// ---------- Espaço ----------
const wsName = ref(fin.current.value?.name ?? '')
watch(
  () => fin.current.value?.name,
  (n) => (wsName.value = n ?? ''),
)
const myName = ref(me.value?.display_name ?? '')
watch(
  () => me.value?.display_name,
  (n) => (myName.value = n ?? ''),
)
async function saveNames() {
  if (isOwner.value && wsName.value.trim() && wsName.value !== fin.current.value?.name)
    await fin.renameWorkspace(wsName.value.trim())
  if (user.value && myName.value.trim() && myName.value !== me.value?.display_name)
    await fin.updateProfileName(user.value.id, myName.value.trim())
}

const newWsName = ref('')
async function createWs() {
  if (!newWsName.value.trim()) return
  await fin.createWorkspace(newWsName.value.trim())
  newWsName.value = ''
}

async function leave() {
  if (!user.value) return
  if (isOwner.value) {
    if (window.confirm(t('fin.set.confirmDeleteWs', { name: fin.current.value?.name })))
      await fin.deleteWorkspace()
  } else if (window.confirm(t('fin.set.confirmLeave', { name: fin.current.value?.name }))) {
    await fin.leaveWorkspace(user.value.id)
  }
}

async function removeMember(id: string, name: string) {
  if (window.confirm(t('fin.set.confirmRemove', { name }))) await fin.removeMember(id)
}

const inviteUrl = (code: string) => `${origin}/financas/convite/${code}`
async function newInvite() {
  const invite = await fin.createInvite()
  copy(inviteUrl(invite.code))
}

// ---------- Categorias ----------
const catKind = ref<TxKind>('expense')
const cats = computed(() => fin.categories.value.filter((c) => c.kind === catKind.value))
const newCat = ref('')
const newColor = ref('#6366f1')
async function addCategory() {
  if (!newCat.value.trim()) return
  await fin.saveCategory({
    name: newCat.value.trim(),
    kind: catKind.value,
    color: newColor.value,
    monthly_budget: null,
  })
  newCat.value = ''
}
async function saveBudget(c: Category, raw: string) {
  const value = raw === '' ? null : Number(raw)
  if (value !== null && (!Number.isFinite(value) || value < 0)) return
  if (value === c.monthly_budget) return
  const { id, name, kind, color } = c
  await fin.saveCategory({ name, kind, color, monthly_budget: value }, id)
}
async function removeCategory(c: Category) {
  if (window.confirm(t('fin.set.confirmDeleteCat', { name: c.name })))
    await fin.deleteCategory(c.id)
}

// ---------- Captura de notificações ----------
const tokenLabel = ref('')
const tokenAccount = ref('')
const freshToken = ref<string | null>(null)
// Edge Function do Supabase: funciona em qualquer hospedagem do site (sem depender da Vercel)
const endpoint = `${(import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')}/functions/v1/notify`
// ---------- App Android (APK) ----------
// Dentro do APK existe window.FinancasAndroid (ponte com o app nativo que lê as notificações)
type AndroidBridge = { setToken(t: string): boolean; status(): string; openSettings(): void }
const android = (window as unknown as { FinancasAndroid?: AndroidBridge }).FinancasAndroid ?? null
const isAndroidBrowser = !android && /android/i.test(navigator.userAgent)
const APK_URL =
  'https://github.com/wallaceluis/coins-tracker/releases/download/android-latest/financas.apk'
const androidStatus = ref<{ token: boolean; access: boolean; apps: number } | null>(null)
function readAndroidStatus() {
  try {
    androidStatus.value = android ? JSON.parse(android.status()) : null
  } catch {
    androidStatus.value = null
  }
}
readAndroidStatus()
/** Gera um token para este celular e entrega direto ao app nativo (sem copiar e colar) */
async function enableOnThisPhone() {
  if (!android) return
  const token = await fin.createToken(t('fin.apk.deviceLabel'), tokenAccount.value || null)
  android.setToken(token) // abre a tela de configuração da captura no celular
  readAndroidStatus()
}

async function createToken() {
  freshToken.value = await fin.createToken(
    tokenLabel.value.trim() || t('fin.set.phone'),
    tokenAccount.value || null,
  )
  tokenLabel.value = ''
}
async function removeToken(id: string) {
  if (window.confirm(t('fin.set.confirmDeleteToken'))) await fin.deleteToken(id)
}
const accountName = (id: string | null) => fin.accounts.value.find((a) => a.id === id)?.name
const curl = computed(
  () =>
    `curl -X POST ${endpoint} \\\n  -H "Authorization: Bearer ${freshToken.value ?? 'SEU_TOKEN'}" \\\n  -H "Content-Type: text/plain" \\\n  --data "Compra de R$ 45,90 aprovada em PADARIA"`,
)
</script>

<template>
  <div class="grid grid-cols-1 gap-6 lg:grid-cols-2 items-start">
    <!-- Espaço e pessoas -->
    <section class="panel p-5 space-y-4">
      <h2 class="font-semibold flex items-center gap-2">
        <UsersIcon class="w-5 h-5" /> {{ t('fin.set.sharing') }}
      </h2>
      <form class="grid grid-cols-1 gap-3 sm:grid-cols-2" @submit.prevent="saveNames">
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.set.wsName') }}</span>
          <input
            v-model="wsName"
            :disabled="!isOwner"
            maxlength="60"
            class="field mt-1 py-2"
            @blur="saveNames"
          />
        </label>
        <label class="block">
          <span class="text-xs text-muted">{{ t('fin.set.myName') }}</span>
          <input v-model="myName" maxlength="40" class="field mt-1 py-2" @blur="saveNames" />
        </label>
      </form>

      <ul class="divide-y divide-[var(--line)]">
        <li
          v-for="m in fin.members.value"
          :key="m.user_id"
          class="flex items-center gap-3 py-2 text-sm"
        >
          <span class="flex-1 min-w-0">
            <span class="font-medium">{{ m.display_name }}</span>
            <span v-if="m.user_id === user?.id" class="text-muted"> ({{ t('fin.set.you') }})</span>
            <span class="block text-xs text-muted truncate">{{ m.email }}</span>
          </span>
          <span class="text-xs text-muted">{{ t(`fin.set.role.${m.role}`) }}</span>
          <button
            v-if="isOwner && m.user_id !== user?.id"
            type="button"
            class="icon-btn !w-8 !h-8"
            :aria-label="t('fin.set.remove')"
            @click="removeMember(m.user_id, m.display_name)"
          >
            <TrashIcon class="w-4 h-4" />
          </button>
        </li>
      </ul>

      <div class="rounded-xl border border-line p-3 space-y-2">
        <p class="text-sm font-medium flex items-center gap-2">
          <LinkIcon class="w-4 h-4" /> {{ t('fin.set.inviteTitle') }}
        </p>
        <p class="text-xs text-muted">{{ t('fin.set.inviteHint') }}</p>
        <ul v-if="fin.invites.value.length" class="space-y-1">
          <li v-for="i in fin.invites.value" :key="i.code" class="flex items-center gap-2 text-xs">
            <code class="flex-1 truncate">{{ inviteUrl(i.code) }}</code>
            <button
              type="button"
              class="icon-btn !w-7 !h-7"
              :aria-label="t('fin.set.copy')"
              @click="copy(inviteUrl(i.code))"
            >
              <ClipboardDocumentIcon class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              class="icon-btn !w-7 !h-7"
              :aria-label="t('fin.delete')"
              @click="fin.deleteInvite(i.code)"
            >
              <TrashIcon class="w-3.5 h-3.5" />
            </button>
          </li>
        </ul>
        <button type="button" class="btn text-xs" @click="newInvite">
          {{ t('fin.set.newInvite') }}
        </button>
        <p v-if="copied?.includes('/convite/')" class="text-xs text-up" role="status">
          {{ t('fin.set.copied') }}
        </p>
      </div>

      <div class="border-t border-line pt-4 space-y-3">
        <form class="flex gap-2" @submit.prevent="createWs">
          <input
            v-model="newWsName"
            maxlength="60"
            class="field py-2 text-sm"
            :placeholder="t('fin.set.newWsPlaceholder')"
          />
          <button type="submit" class="btn shrink-0 inline-flex items-center gap-1">
            <PlusIcon class="w-4 h-4" /> {{ t('fin.set.newWs') }}
          </button>
        </form>
        <p class="text-xs text-muted">{{ t('fin.set.newWsHint') }}</p>
        <button type="button" class="text-xs text-down underline" @click="leave">
          {{ t(isOwner ? 'fin.set.deleteWs' : 'fin.set.leave') }}
        </button>
      </div>
    </section>

    <!-- Captura de notificações -->
    <section class="panel p-5 space-y-4">
      <h2 class="font-semibold flex items-center gap-2">
        <DevicePhoneMobileIcon class="w-5 h-5" /> {{ t('fin.set.capture') }}
      </h2>
      <p class="text-sm text-muted">{{ t('fin.set.captureIntro') }}</p>

      <!-- Dentro do APK: liga a captura neste celular com um toque -->
      <div v-if="android" class="rounded-xl border border-accent/50 p-3 space-y-2">
        <p class="text-sm font-semibold">{{ t('fin.apk.thisPhone') }}</p>
        <p v-if="androidStatus" class="text-xs text-muted">
          {{ androidStatus.token ? '● ' : '○ ' }}{{ t('fin.apk.token') }} ·
          {{ androidStatus.access ? '● ' : '○ ' }}{{ t('fin.apk.access') }} ·
          {{ t('fin.apk.apps', { n: androidStatus.apps }) }}
        </p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn" @click="enableOnThisPhone">
            {{ t(androidStatus?.token ? 'fin.apk.renew' : 'fin.apk.enable') }}
          </button>
          <button type="button" class="btn btn-ghost" @click="android.openSettings()">
            {{ t('fin.apk.settings') }}
          </button>
        </div>
      </div>

      <!-- No navegador do Android: oferece o APK que lê as notificações sozinho -->
      <a
        v-else-if="isAndroidBrowser"
        :href="APK_URL"
        class="block rounded-xl border border-accent/50 p-3 text-sm hover:border-accent"
      >
        <span class="font-semibold">{{ t('fin.apk.download') }}</span>
        <span class="block text-xs text-muted mt-0.5">{{ t('fin.apk.downloadHint') }}</span>
      </a>

      <ul v-if="fin.tokens.value.length" class="divide-y divide-[var(--line)]">
        <li
          v-for="tk in fin.tokens.value"
          :key="tk.id"
          class="flex items-center gap-3 py-2 text-sm"
        >
          <span class="flex-1 min-w-0">
            <span class="font-medium">{{ tk.label }}</span>
            <span v-if="accountName(tk.account_id)" class="text-muted">
              · {{ accountName(tk.account_id) }}</span
            >
            <span class="block text-xs text-muted">
              {{
                tk.last_used_at
                  ? t('fin.set.lastUsed', {
                      when: new Date(tk.last_used_at).toLocaleString(locale),
                    })
                  : t('fin.set.neverUsed')
              }}
            </span>
          </span>
          <button
            type="button"
            class="icon-btn !w-8 !h-8"
            :aria-label="t('fin.delete')"
            @click="removeToken(tk.id)"
          >
            <TrashIcon class="w-4 h-4" />
          </button>
        </li>
      </ul>

      <form
        class="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]"
        @submit.prevent="createToken"
      >
        <input
          v-model="tokenLabel"
          maxlength="40"
          class="field py-2 text-sm"
          :placeholder="t('fin.set.tokenLabel')"
        />
        <select v-model="tokenAccount" class="field py-2 text-sm" :aria-label="t('fin.tx.account')">
          <option value="">{{ t('fin.set.noAccount') }}</option>
          <option v-for="a in fin.accounts.value" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
        <button type="submit" class="btn text-sm">{{ t('fin.set.createToken') }}</button>
      </form>

      <div v-if="freshToken" class="rounded-xl border border-accent/50 p-3 space-y-2" role="status">
        <p class="text-sm font-medium">{{ t('fin.set.tokenOnce') }}</p>
        <div class="flex items-center gap-2">
          <code class="flex-1 text-xs break-all">{{ freshToken }}</code>
          <button
            type="button"
            class="icon-btn !w-8 !h-8 shrink-0"
            :aria-label="t('fin.set.copy')"
            @click="copy(freshToken)"
          >
            <ClipboardDocumentIcon class="w-4 h-4" />
          </button>
        </div>
        <p v-if="copied === freshToken" class="text-xs text-up">{{ t('fin.set.copied') }}</p>
      </div>

      <details class="rounded-xl border border-line p-3 text-sm" open>
        <summary class="font-medium cursor-pointer">{{ t('fin.set.howAndroid') }}</summary>
        <ol class="list-decimal pl-5 mt-2 space-y-1 text-muted">
          <li>{{ t('fin.set.android1') }}</li>
          <li>{{ t('fin.set.android2') }}</li>
          <li>
            {{ t('fin.set.android3') }}
            <code class="block mt-1 text-xs break-all text-[var(--text)]">POST {{ endpoint }}</code>
            <code class="block text-xs text-[var(--text)]"
              >Authorization: Bearer {{ freshToken ?? 'fin_…' }}</code
            >
            <code class="block text-xs text-[var(--text)]"
              >{"title": "[notification_title]", "text": "[notification]"}</code
            >
          </li>
          <li>{{ t('fin.set.android4') }}</li>
        </ol>
      </details>
      <details class="rounded-xl border border-line p-3 text-sm">
        <summary class="font-medium cursor-pointer">{{ t('fin.set.howIphone') }}</summary>
        <ol class="list-decimal pl-5 mt-2 space-y-1 text-muted">
          <li>{{ t('fin.set.iphone1') }}</li>
          <li>{{ t('fin.set.iphone2') }}</li>
          <li>{{ t('fin.set.iphone3') }}</li>
        </ol>
      </details>
      <details class="rounded-xl border border-line p-3 text-sm">
        <summary class="font-medium cursor-pointer">{{ t('fin.set.howTest') }}</summary>
        <pre class="mt-2 text-xs overflow-x-auto whitespace-pre">{{ curl }}</pre>
      </details>
      <p class="text-xs text-muted">{{ t('fin.set.captureNote') }}</p>
    </section>

    <!-- Categorias e orçamento -->
    <section class="panel p-5 space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="font-semibold">{{ t('fin.set.categories') }}</h2>
        <div role="radiogroup" class="segmented">
          <button
            v-for="k in ['expense', 'income'] as const"
            :key="k"
            type="button"
            role="radio"
            :aria-checked="catKind === k"
            :class="{ active: catKind === k }"
            @click="catKind = k"
          >
            {{ t(`fin.kind.${k}`) }}
          </button>
        </div>
      </div>
      <p v-if="catKind === 'expense'" class="text-xs text-muted">{{ t('fin.set.budgetHint') }}</p>
      <ul class="space-y-1.5">
        <li v-for="c in cats" :key="c.id" class="flex items-center gap-2 text-sm">
          <span class="w-3 h-3 rounded-full shrink-0" :style="{ background: c.color }" />
          <span class="flex-1 truncate">{{ c.name }}</span>
          <span v-if="catKind === 'expense'" class="relative w-32">
            <input
              type="number"
              min="0"
              step="10"
              inputmode="decimal"
              class="field py-1.5 pr-10 text-sm tabular-nums"
              :value="c.monthly_budget ?? ''"
              :placeholder="t('fin.set.noBudget')"
              :aria-label="t('fin.set.budgetFor', { name: c.name })"
              @change="saveBudget(c, ($event.target as HTMLInputElement).value)"
            />
            <span class="unit">BRL</span>
          </span>
          <button
            type="button"
            class="icon-btn !w-8 !h-8"
            :aria-label="t('fin.delete')"
            @click="removeCategory(c)"
          >
            <TrashIcon class="w-4 h-4" />
          </button>
        </li>
      </ul>
      <form class="flex gap-2" @submit.prevent="addCategory">
        <input
          v-model="newColor"
          type="color"
          class="w-10 h-10 rounded-lg border border-line bg-transparent shrink-0"
          :aria-label="t('fin.set.color')"
        />
        <input
          v-model="newCat"
          maxlength="40"
          class="field py-2 text-sm"
          :placeholder="t('fin.set.newCategory')"
        />
        <button type="submit" class="btn shrink-0">{{ t('fin.add') }}</button>
      </form>
      <p v-if="catKind === 'expense'" class="text-xs text-muted text-right tabular-nums">
        {{
          t('fin.set.budgetTotal', {
            v: formatPrice(
              cats.reduce((s, c) => s + (c.monthly_budget ?? 0), 0),
              'BRL',
              locale,
            ),
          })
        }}
      </p>
    </section>
  </div>
</template>
