/**
 * Lê o texto de uma notificação de banco ou cartão ("Compra de R$ 45,90 aprovada em PADARIA")
 * e devolve o lançamento que ela representa. Devolve null quando não é uma movimentação
 * (código de acesso, fatura fechada, compra recusada etc.).
 */
export interface ParsedNotification {
  kind: 'expense' | 'income'
  amount: number
  /** Estabelecimento ou pessoa; vazio quando o texto não diz */
  description: string
  /** AAAA-MM-DD quando a notificação traz a data */
  date?: string
}

const MONEY = /(?:R\$|BRL)\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/i

// Avisos que citam valores mas não são uma movimentação
const IGNORE =
  /\b(recusad[ao]|negad[ao]|n[ãa]o (?:foi )?aprovad[ao]|n[ãa]o autorizad[ao]|cancelad[ao]|fatura|limite dispon[ií]vel|c[óo]digo|token|senha|agendad[ao]|boleto (?:gerado|dispon[ií]vel)|vence (?:hoje|amanh[ãa]|em))\b/i

const INCOME =
  /\b(recebe(?:u|mos)|recebid[ao]|recebimento|dep[óo]sito|cr[ée]dito em conta|caiu na (?:sua )?conta|estorno|reembols[oa]|cashback|rendimento)\b/i

const EXPENSE =
  /\b(compra|pagamento|pag[oa]u?|d[ée]bito|pix enviado|enviou|enviad[ao]|transferiu|transfer[êe]ncia (?:enviada|realizada)|saque|aprovad[ao]|gast[oa]u?)\b/i

/** "1.234,56" -> 1234.56; "45.9" -> 45.9 */
export function parseAmount(raw: string): number | null {
  const clean = /,\d{1,2}$/.test(raw)
    ? raw.replace(/\./g, '').replace(',', '.')
    : /\.\d{3}(?:\.|$)/.test(raw)
      ? raw.replace(/\./g, '')
      : raw
  const value = Number(clean)
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null
}

function parseDate(text: string, now: Date): string | undefined {
  const m = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
  if (!m) return undefined
  const day = Number(m[1])
  const month = Number(m[2])
  let year = m[3] ? Number(m[3]) : now.getFullYear()
  if (year < 100) year += 2000
  if (day < 1 || day > 31 || month < 1 || month > 12) return undefined
  // Sem ano e no futuro (ex.: 31/12 lido em janeiro): é do ano anterior
  if (!m[3] && new Date(year, month - 1, day) > now) year -= 1
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// Trechos que não fazem parte do nome do estabelecimento
const NOISE = [
  /\b(?:em|no dia|dia)\s+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/gi,
  /\b(?:[àa]s|as)\s+\d{1,2}[:h]\d{2}(?::\d{2})?/gi,
  /\b\d{1,2}:\d{2}(?::\d{2})?\b/g,
  /\b(?:no|com o|pelo|para o|do)\s+(?:seu\s+)?cart[ãa]o(?:\s+(?:de cr[ée]dito|de d[ée]bito|virtual))?(?:\s+(?:com\s+)?final\s+\d{3,4})?/gi,
  /\bfinal\s+\d{3,4}\b/gi,
  /\b(?:no|na|em|à|a)\s+(?:fun[çc][ãa]o\s+)?(?:d[ée]bito|cr[ée]dito|vista)\b/gi,
  /\b(?:foi\s+)?(?:aprovad[ao]|realizad[ao]|confirmad[ao]|efetuad[ao])(?:\s+com sucesso)?\b/gi,
  /\bcom sucesso\b/gi,
  /\bvia pix\b/gi,
]

function cleanName(name: string): string {
  return name
    .replace(/\s+/g, ' ')
    .replace(/^[\s:,.\-–]+|[\s:,.\-–!]+$/g, '')
    .slice(0, 120)
}

function describe(after: string, kind: ParsedNotification['kind']): string {
  let rest = after
  for (const re of NOISE) rest = rest.replace(re, ' ')
  rest = rest.replace(/\s+/g, ' ').trim()

  const stop = String.raw`(?=\s+(?:em|no|na|via|com|pelo|pela|foi)\s|[.;!]|,\s|$)`
  const patterns =
    kind === 'income'
      ? [new RegExp(String.raw`\b(?:de|do|da)\s+(.+?)${stop}`, 'i')]
      : [
          new RegExp(String.raw`\b(?:para|pra)\s+(.+?)${stop}`, 'i'),
          new RegExp(
            String.raw`\b(?:em|no estabelecimento|no|na|loja)\s+(.+?)(?=[.;!]|,\s|$)`,
            'i',
          ),
        ]
  for (const re of patterns) {
    const name = cleanName(rest.match(re)?.[1] ?? '')
    if (name.length >= 2) return name
  }
  // Formato "..., NOME DA LOJA." (ex.: Itaú): o último trecho depois da vírgula
  const tail = cleanName(rest.split(',').pop() ?? '')
  return tail.length >= 2 && !/R\$/.test(tail) ? tail : ''
}

export function parseNotification(text: string, now = new Date()): ParsedNotification | null {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized || IGNORE.test(normalized)) return null

  const money = normalized.match(MONEY)
  if (!money || money.index === undefined) return null
  const amount = parseAmount(money[1]!)
  if (amount === null) return null

  const kind = INCOME.test(normalized) ? 'income' : EXPENSE.test(normalized) ? 'expense' : null
  if (!kind) return null

  const after = normalized.slice(money.index + money[0].length)
  const before = normalized.slice(0, money.index)
  // Alguns bancos põem o nome antes do valor ("PADARIA X: compra de R$ 10")
  const description =
    describe(after, kind) ||
    cleanName(before.match(/^(.{2,60}?)\s*[:–-]\s*(?:compra|pagamento|pix)\b/i)?.[1] ?? '')

  const result: ParsedNotification = { kind, amount, description }
  const date = parseDate(normalized, now)
  if (date) result.date = date
  return result
}
