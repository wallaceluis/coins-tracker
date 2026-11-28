import { appUrl, env, requireEnv } from '../../server/env.js'
import { bearerAuthorized, json } from '../../server/http.js'
import { callTelegram } from '../../server/telegram/bot.js'

/**
 * POST /api/telegram/setup com `Authorization: Bearer $CRON_SECRET`.
 * Rodar uma vez depois do deploy: registra o webhook e o menu de comandos do bot.
 */
export async function POST(req: Request): Promise<Response> {
  if (!bearerAuthorized(req, env('CRON_SECRET'))) return json({ error: 'unauthorized' }, 401)

  try {
    await callTelegram('setWebhook', {
      url: `${appUrl()}/api/telegram/webhook`,
      secret_token: requireEnv('TELEGRAM_WEBHOOK_SECRET'),
      allowed_updates: ['message'],
      drop_pending_updates: true,
    })
    await callTelegram('setMyCommands', {
      commands: [
        { command: 'alertas', description: 'Ver meus alertas ativos' },
        { command: 'parar', description: 'Parar de receber alertas aqui' },
      ],
    })
  } catch (err) {
    return json({ error: (err as Error).message }, 502)
  }
  return json({ ok: true, webhook: `${appUrl()}/api/telegram/webhook` })
}
