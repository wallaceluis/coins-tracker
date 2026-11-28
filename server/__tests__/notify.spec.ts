// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../../api/finance/notify'

const TOKEN = 'fin_' + 'a'.repeat(48)
const call = (body: string, init: RequestInit = {}, token = TOKEN) =>
  POST(
    new Request('http://localhost/api/finance/notify', {
      method: 'POST',
      body,
      ...init,
      headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
    }),
  )

describe('POST /api/finance/notify', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    fetchMock.mockReset()
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_PUBLISHABLE_KEY
  })

  it('rejects a malformed token without calling the database', async () => {
    const res = await call('Compra de R$ 10,00 em LOJA', {}, 'nope')
    expect(res.status).toBe(401)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ignores notifications that are not transactions', async () => {
    const res = await call('Seu código é 123456')
    expect(await res.json()).toEqual({ status: 'ignored' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends the parsed purchase to the RPC', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify('created')))
    const res = await call(
      JSON.stringify({ title: 'Nubank', text: 'Compra de R$ 45,90 APROVADA em PADARIA X' }),
      {
        headers: { 'content-type': 'application/json' },
      },
    )
    expect(res.status).toBe(201)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://example.supabase.co/rest/v1/rpc/ingest_notification')
    expect(JSON.parse(init.body)).toMatchObject({
      p_token: TOKEN,
      p_kind: 'expense',
      p_amount: 45.9,
      p_description: 'PADARIA X',
      p_raw: 'Nubank – Compra de R$ 45,90 APROVADA em PADARIA X',
    })
  })

  it('maps an unknown token from the database to 401', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify('invalid_token')))
    const res = await call('Compra de R$ 10,00 em LOJA')
    expect(res.status).toBe(401)
  })
})
