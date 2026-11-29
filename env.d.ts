/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'false' esconde o botão de alertas (ex.: deploy sem banco configurado) */
  readonly VITE_ALERTS_ENABLED?: string
  /** Projeto Supabase das finanças (login e dados) */
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}
