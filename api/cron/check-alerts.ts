import { db } from '../../server/db.js'
import { env } from '../../server/env.js'
import { runCheck } from '../../server/alerts/check.js'
import { bearerAuthorized, json } from '../../server/http.js'

/**
 * Chamado a cada 15 min pelo GitHub Actions (.github/workflows/alerts-cron.yml)
 * com `Authorization: Bearer $CRON_SECRET`.
 */
export async function POST(req: Request): Promise<Response> {
  if (!bearerAuthorized(req, env('CRON_SECRET'))) return json({ error: 'unauthorized' }, 401)
  const summary = await runCheck(await db())
  console.log('[cron] check-alerts', JSON.stringify(summary))
  return json(summary)
}

export const GET = POST
