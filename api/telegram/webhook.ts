import { db } from '../../server/db.js'
import { appUrl, env } from '../../server/env.js'
import { json, sameSecret } from '../../server/http.js'
import { sendMessagePayload, type TelegramMessage } from '../../server/telegram/bot.js'
import {
  alertListMessage,
  helpMessage,
  invalidLinkMessage,
  linkedMessage,
  notLinkedMessage,
  unlinkedMessage,
  welcomeMessage,
} from '../../server/telegram/messages.js'
import { alertsForChat, linkChat, unlinkChat } from '../../server/telegram/repo.js'

interface Update {
  message?: { text?: string; chat?: { id?: number; type?: string } }
}

const LINK_TOKEN = /^[A-Za-z0-9_-]{16,64}$/

async function handle(chatId: string, text: string): Promise<TelegramMessage> {
  const [rawCommand = '', arg = ''] = text.trim().split(/\s+/, 2)
  const command = rawCommand.toLowerCase().replace(/@\w+$/, '') // /start@MeuBot em grupos
  const sql = await db()

  switch (command) {
    case '/start': {
      if (!arg) return welcomeMessage(appUrl())
      const linked = LINK_TOKEN.test(arg) ? await linkChat(sql, arg, chatId) : null
      return linked ? linkedMessage(linked.email, `${appUrl()}/alertas?token=${linked.manageToken}`) : invalidLinkMessage()
    }
    case '/alertas':
    case '/alerts': {
      const alerts = await alertsForChat(sql, chatId)
      return alerts ? alertListMessage(alerts) : notLinkedMessage()
    }
    case '/parar':
    case '/stop':
      return (await unlinkChat(sql, chatId)) ? unlinkedMessage() : notLinkedMessage()
    default:
      return helpMessage()
  }
}

/**
 * POST /api/telegram/webhook: atualizações do bot. O Telegram manda o segredo
 * configurado no setWebhook no cabeçalho abaixo. A resposta é o próprio
 * sendMessage (o Telegram executa o método devolvido no corpo do webhook).
 */
export async function POST(req: Request): Promise<Response> {
  if (!sameSecret(req.headers.get('x-telegram-bot-api-secret-token'), env('TELEGRAM_WEBHOOK_SECRET'))) {
    return json({ error: 'unauthorized' }, 401)
  }

  const update = (await req.json().catch(() => null)) as Update | null
  const chat = update?.message?.chat
  const text = update?.message?.text
  // Só conversas privadas: em grupo, qualquer membro veria os alertas
  if (!chat?.id || chat.type !== 'private' || !text) return json({ ok: true })

  try {
    const reply = await handle(String(chat.id), text)
    return json({ method: 'sendMessage', ...sendMessagePayload(chat.id, reply) })
  } catch (err) {
    // 200 mesmo assim: um erro aqui faria o Telegram reenviar a mesma mensagem sem parar
    console.error('[telegram] webhook failed', err)
    return json({ ok: true })
  }
}
