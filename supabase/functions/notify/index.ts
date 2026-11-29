// Edge Function do Supabase: o mesmo endpoint de /api/finance/notify, mas sem depender da Vercel.
// URL: https://<projeto>.supabase.co/functions/v1/notify
// Publicada com verify_jwt = false: quem autentica é o token fin_... de cada celular.
import { parseNotification } from '../../../shared/notification.ts'
import { handleNotify } from '../../../shared/notify-handler.ts'

Deno.serve((req: Request) =>
  handleNotify(req, {
    // Variáveis que o Supabase injeta em toda Edge Function
    supabaseUrl: Deno.env.get('SUPABASE_URL'),
    supabaseKey: Deno.env.get('SUPABASE_ANON_KEY'),
    parse: parseNotification,
  }),
)
