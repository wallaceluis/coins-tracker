import { env, requireEnv } from '../env.js'

/** Telegram ligado quando há token do bot e o @username (para montar o link t.me). */
export const telegramEnabled = () => Boolean(env('TELEGRAM_BOT_TOKEN') && env('TELEGRAM_BOT_USERNAME'))

export const botUsername = () => (env('TELEGRAM_BOT_USERNAME') ?? '').replace(/^@/, '')

export class TelegramError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export interface InlineButton {
  text: string
  url: string
}

export interface TelegramMessage {
  text: string
  buttons?: InlineButton[]
}

/** Corpo de um sendMessage (também usado como resposta direta do webhook). */
export function sendMessagePayload(chatId: string | number, message: TelegramMessage) {
  // O Telegram recusa botões com URL que não seja https pública (ex.: localhost no dev)
  const buttons = message.buttons?.filter((b) => b.url.startsWith('https://')) ?? []
  return {
    chat_id: chatId,
    text: message.text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(buttons.length ? { reply_markup: { inline_keyboard: [buttons] } } : {}),
  }
}

/** Chama um método da Bot API (sem SDK). */
export async function callTelegram(method: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  const res = await fetchImpl(`https://api.telegram.org/bot${requireEnv('TELEGRAM_BOT_TOKEN')}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: unknown }
  if (!res.ok || !data.ok) {
    throw new TelegramError(`Telegram ${method} responded ${res.status}: ${data.description ?? ''}`.trim(), res.status)
  }
  return data.result
}

export const sendTelegram = (chatId: string, message: TelegramMessage, fetchImpl: typeof fetch = fetch) =>
  callTelegram('sendMessage', sendMessagePayload(chatId, message), fetchImpl)
