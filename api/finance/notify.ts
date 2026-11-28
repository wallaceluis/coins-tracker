import { env } from '../../server/env.js'
import { parseNotification } from '../../shared/notification.js'
import { handleNotify } from '../../shared/notify-handler.js'

/**
 * POST /api/finance/notify
 * O celular (MacroDroid, Tasker, Atalhos do iPhone) manda aqui o texto de cada notificação do banco.
 * A mesma lógica roda como Edge Function do Supabase (supabase/functions/notify).
 */
export function POST(req: Request): Promise<Response> {
  return handleNotify(req, {
    supabaseUrl: env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL'),
    supabaseKey: env('SUPABASE_PUBLISHABLE_KEY') ?? env('VITE_SUPABASE_PUBLISHABLE_KEY'),
    parse: parseNotification,
  })
}
