/**
 * Recebe o texto de uma notificação de banco (enviado pelo celular) e cria um lançamento
 * pendente no espaço do token. Usado em dois lugares, com o mesmo comportamento:
 * - api/finance/notify.ts (função da Vercel)
 * - supabase/functions/notify/index.ts (Edge Function do Supabase, grátis e sem Vercel)
 *
 * Sem imports de propósito: Node (extensões .js) e Deno (extensões .ts) resolvem caminhos
 * de jeitos diferentes, então quem chama passa o leitor de notificações em `deps.parse`.
 */

export interface ParsedLike {
  kind: 'expense' | 'income'
  amount: number
  description: string
  date?: string
}

export interface NotifyDeps {
  supabaseUrl: string | undefined
  supabaseKey: string | undefined
  parse: (text: string) => ParsedLike | null
}

const MAX_TEXT = 1000
const TOKEN = /^fin_[a-f0-9]{48}$/

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })

/** Texto da notificação: JSON { text } ou { title, text|body|message }, ou o corpo em texto puro. */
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

/** Token no cabeçalho Authorization: Bearer fin_..., ou em ?token= para apps de automação simples. */
function tokenOf(req: Request): string {
  const auth = req.headers.get('authorization') ?? ''
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim()
  return new URL(req.url).searchParams.get('token') ?? ''
}

export async function handleNotify(req: Request, deps: NotifyDeps): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const token = tokenOf(req)
  if (!TOKEN.test(token)) return json({ error: 'invalid_token' }, 401)
  if (!deps.supabaseUrl || !deps.supabaseKey) return json({ error: 'not_configured' }, 503)

  const text = (await readText(req)).replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT)
  const parsed = deps.parse(text)
  // 200 para a automação não tentar de novo: só não era uma movimentação
  if (!parsed) return json({ status: 'ignored' })

  // A função do banco valida o token (pelo hash), evita duplicadas e sugere a categoria
  const res = await fetch(
    `${deps.supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/ingest_notification`,
    {
      method: 'POST',
      headers: {
        apikey: deps.supabaseKey,
        authorization: `Bearer ${deps.supabaseKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        p_token: token,
        p_kind: parsed.kind,
        p_amount: parsed.amount,
        p_description: parsed.description,
        p_raw: text,
        p_date: parsed.date ?? null,
      }),
    },
  )
  if (!res.ok) {
    console.error('[notify]', res.status, await res.text().catch(() => ''))
    return json({ error: 'upstream_error' }, 502)
  }
  const status = (await res.json()) as string
  if (status === 'invalid_token') return json({ error: 'invalid_token' }, 401)
  if (status === 'invalid_payload') return json({ status: 'ignored' })
  return json({ status, ...parsed }, status === 'created' ? 201 : 200)
}
