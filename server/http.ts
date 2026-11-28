import { timingSafeEqual } from 'node:crypto'

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  })

export const redirect = (location: string) => new Response(null, { status: 303, headers: { location } })

export const param = (req: Request, name: string) => new URL(req.url).searchParams.get(name)

/** Compara um segredo recebido em tempo constante (sem segredo configurado, sempre nega). */
export function sameSecret(given: string | null, secret: string | undefined): boolean {
  if (!secret || !given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** `Authorization: Bearer <CRON_SECRET>` das rotas internas. */
export const bearerAuthorized = (req: Request, secret: string | undefined) =>
  Boolean(secret) && sameSecret(req.headers.get('authorization'), `Bearer ${secret}`)
