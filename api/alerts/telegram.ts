import { db } from '../../server/db.js'
import { json, param } from '../../server/http.js'
import { botUsername, telegramEnabled } from '../../server/telegram/bot.js'
import { createLinkToken, unlinkByManageToken } from '../../server/telegram/repo.js'

/** POST /api/alerts/telegram?token=<gestão> → { url: "https://t.me/<bot>?start=<uso único>" } */
export async function POST(req: Request): Promise<Response> {
  if (!telegramEnabled()) return json({ error: 'telegram_disabled' }, 503)
  const token = param(req, 'token')
  const linkToken = token ? await createLinkToken(await db(), token) : null
  if (!linkToken) return json({ error: 'invalid_token' }, 404)
  return json({ url: `https://t.me/${botUsername()}?start=${linkToken}` }, 200, { 'cache-control': 'no-store' })
}

/** DELETE /api/alerts/telegram?token=<gestão> → desconecta o chat. */
export async function DELETE(req: Request): Promise<Response> {
  const token = param(req, 'token')
  const ok = token ? await unlinkByManageToken(await db(), token) : false
  return ok ? json({ ok: true }) : json({ error: 'invalid_token' }, 404)
}
