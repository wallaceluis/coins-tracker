import { computed, ref } from 'vue'
import type { Session } from '@supabase/supabase-js'
import { financeEnabled, supabase } from './supabase'

const session = ref<Session | null>(null)
const ready = ref(false)
let started = false

function start() {
  if (started || !financeEnabled) {
    ready.value = true
    return
  }
  started = true
  const auth = supabase().auth
  auth.getSession().then(({ data }) => {
    session.value = data.session
    ready.value = true
  })
  auth.onAuthStateChange((_event, next) => {
    session.value = next
    ready.value = true
  })
}

/** Sessão do Supabase Auth, compartilhada pelo app inteiro. */
export function useAuth() {
  start()
  const user = computed(() => session.value?.user ?? null)

  async function signIn(email: string, password: string) {
    const { error } = await supabase().auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  /** Devolve true quando o projeto exige confirmar o e-mail antes de entrar. */
  async function signUp(email: string, password: string, displayName: string) {
    const { data, error } = await supabase().auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
        emailRedirectTo: window.location.href,
      },
    })
    if (error) throw error
    return !data.session
  }

  async function resetPassword(email: string) {
    const { error } = await supabase().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/financas`,
    })
    if (error) throw error
  }

  async function updatePassword(password: string) {
    const { error } = await supabase().auth.updateUser({ password })
    if (error) throw error
  }

  async function signOut() {
    await supabase().auth.signOut()
  }

  return { session, user, ready, signIn, signUp, signOut, resetPassword, updatePassword }
}
