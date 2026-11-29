import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** A área de finanças só aparece quando o projeto Supabase está configurado. */
export const financeEnabled = Boolean(url && key)

let client: SupabaseClient | null = null

export function supabase(): SupabaseClient {
  if (!financeEnabled) throw new Error('finance_disabled')
  client ??= createClient(url!, key!)
  return client
}
