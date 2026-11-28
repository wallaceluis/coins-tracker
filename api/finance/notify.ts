import { json } from '../../server/http.js'
import { env } from '../../server/env.js'
import { parseNotification } from '../../shared/notification.js'

const MAX_TEXT = 1000

/** Texto da notificação: JSON { text } ou { title, body }, ou o corpo em texto puro. */
async function readText(req: Request): Promise<string> {
  const raw = (await req.text()).slice(0, 4000)
  if ((req.headers.get('content-type') ?? '').includes('json')) {
    try {
      const data = JSON.parse(raw) as Record<string, unknown>
      const pick = (k: string) => (typeof data[k] === 'string' ? (data[k] as string) : '')
      return [pick('title'), pick('text') || pick('body') || pick('message')]
        .filter(Boolean)
        .join(' – ')
    } catch {
      return ''
    }
  }
  return raw
}

function tokenOf(req: Request): string {
  const auth = req.headers.get('authorization') ?? ''
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim()
  return new URL(req.url).searchParams.get('token') ?? ''
}

/**
 * POST /api/finance/notify
 * O celular (MacroDroid, Tasker, Atalhos do iPhone) manda aqui o texto de cada notificação do banco.
 * Se for uma compra, Pix ou recebimento, vira um lançamento pendente no espaço do token.
 */
export async function POST(req: Request): Promise<Response> {
  const token = tokenOf(req)
  if (!/^fin_[a-f0-9]{48}$/.test(token)) return json({ error: 'invalid_token' }, 401)

  const url = env('SUPABASE_URL') ?? env('VITE_SUPABASE_URL')
  const key = env('SUPABASE_PUBLISHABLE_KEY') ?? env('VITE_SUPABASE_PUBLISHABLE_KEY')
  if (!url || !key) return json({ error: 'not_configured' }, 503)

  const text = (await readText(req)).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT)
  const parsed = parseNotification(text)
  // 200 para a automação não tentar de novo: só não era uma movimentação
  if (!parsed) return json({ status: 'ignored' })

  const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/ingest_notification`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json' },
    body: JSON.stringify({
      p_token: token,
      p_kind: parsed.kind,
      p_amount: parsed.amount,
      p_description: parsed.description,
      p_raw: text,
      p_date: parsed.date ?? null,
    }),
  })
  if (!res.ok) {
    console.error('[notify]', res.status, await res.text().catch(() => ''))
    return json({ error: 'upstream_error' }, 502)
  }
  const status = (await res.json()) as string
  if (status === 'invalid_token') return json({ error: 'invalid_token' }, 401)
  if (status === 'invalid_payload') return json({ status: 'ignored' })
  return json({ status, ...parsed }, status === 'created' ? 201 : 200)
}
