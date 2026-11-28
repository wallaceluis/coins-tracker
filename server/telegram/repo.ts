import type { Sql } from '../db.js'
import { newToken, type AlertRow } from '../alerts/repo.js'

/** Quanto tempo o link t.me/<bot>?start=... vale. */
export const LINK_TTL_MINUTES = 30

/** Gera um token de uso único para conectar o Telegram ao e-mail dono do token de gestão. */
export async function createLinkToken(sql: Sql, manageToken: string): Promise<string | null> {
  const [row] = await sql<{ telegram_link_token: string }[]>`
    UPDATE subscribers SET
      telegram_link_token = ${newToken()},
      telegram_link_expires_at = now() + make_interval(mins => ${LINK_TTL_MINUTES})
    WHERE manage_token = ${manageToken}
    RETURNING telegram_link_token
  `
  return row?.telegram_link_token ?? null
}

/** Consome o token do /start e grava o chat. Devolve o e-mail e o token de gestão. */
export async function linkChat(
  sql: Sql,
  linkToken: string,
  chatId: string,
): Promise<{ email: string; manageToken: string } | null> {
  const [row] = await sql<{ email: string; manage_token: string }[]>`
    UPDATE subscribers SET
      telegram_chat_id = ${chatId},
      telegram_link_token = NULL,
      telegram_link_expires_at = NULL
    WHERE telegram_link_token = ${linkToken} AND telegram_link_expires_at > now()
    RETURNING email, manage_token
  `
  return row ? { email: row.email, manageToken: row.manage_token } : null
}

/** /parar no bot, ou o usuário bloqueou o bot (403 no envio). */
export async function unlinkChat(sql: Sql, chatId: string): Promise<number> {
  const rows = await sql`UPDATE subscribers SET telegram_chat_id = NULL WHERE telegram_chat_id = ${chatId} RETURNING email`
  return rows.length
}

export async function unlinkByManageToken(sql: Sql, manageToken: string): Promise<boolean> {
  const rows = await sql`
    UPDATE subscribers SET telegram_chat_id = NULL, telegram_link_token = NULL, telegram_link_expires_at = NULL
    WHERE manage_token = ${manageToken} RETURNING email
  `
  return rows.length > 0
}

/** Alertas ativos de todos os e-mails conectados a este chat (/alertas). */
export async function alertsForChat(sql: Sql, chatId: string): Promise<AlertRow[] | null> {
  const subs = await sql`SELECT email FROM subscribers WHERE telegram_chat_id = ${chatId}`
  if (!subs.length) return null
  const rows = await sql`
    SELECT a.* FROM alerts a JOIN subscribers s ON s.email = lower(a.email)
    WHERE s.telegram_chat_id = ${chatId} AND a.confirmed_at IS NOT NULL
    ORDER BY a.created_at DESC
  `
  return rows.map((r) => ({ ...(r as unknown as AlertRow), target: Number(r.target) }))
}
