// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseAmount, parseNotification } from '../../shared/notification'

const now = new Date(2026, 10, 28, 12, 0)
const parse = (text: string) => parseNotification(text, now)

describe('parseAmount', () => {
  it('reads Brazilian and plain formats', () => {
    expect(parseAmount('45,90')).toBe(45.9)
    expect(parseAmount('1.234,56')).toBe(1234.56)
    expect(parseAmount('1.234')).toBe(1234)
    expect(parseAmount('45.90')).toBe(45.9)
    expect(parseAmount('12')).toBe(12)
    expect(parseAmount('0')).toBeNull()
  })
})

describe('parseNotification', () => {
  it('reads card purchases', () => {
    expect(
      parse('Compra de R$ 45,90 APROVADA em PADARIA SAO JOAO para o cartão com final 1234.'),
    ).toEqual({
      kind: 'expense',
      amount: 45.9,
      description: 'PADARIA SAO JOAO',
    })
    expect(
      parse('Compra aprovada: R$ 1.234,56 em MAGAZINE LUIZA no cartão final 9876'),
    ).toMatchObject({
      kind: 'expense',
      amount: 1234.56,
      description: 'MAGAZINE LUIZA',
    })
  })

  it('reads the date and the store after a comma', () => {
    expect(
      parse(
        'Compra aprovada no seu cartão final 1234 de R$ 89,00 em 27/11 às 10:20, SUPERMERCADO BOM PRECO.',
      ),
    ).toEqual({
      kind: 'expense',
      amount: 89,
      description: 'SUPERMERCADO BOM PRECO',
      date: '2026-11-27',
    })
  })

  it('puts a date without year in the past', () => {
    expect(parse('Compra de R$ 10,00 em 31/12 LOJA X')?.date).toBe('2025-12-31')
  })

  it('reads Pix sent and bill payments', () => {
    expect(parse('Você enviou um Pix de R$ 50,00 para Maria Souza.')).toMatchObject({
      kind: 'expense',
      amount: 50,
      description: 'Maria Souza',
    })
    expect(parse('Pagamento de R$ 150,00 para ENEL realizado com sucesso')).toMatchObject({
      kind: 'expense',
      description: 'ENEL',
    })
  })

  it('reads money received', () => {
    expect(parse('Você recebeu uma transferência de R$ 100,00 de JOAO SILVA')).toEqual({
      kind: 'income',
      amount: 100,
      description: 'JOAO SILVA',
    })
    expect(parse('Pix recebido: R$ 2.500,00 de EMPRESA LTDA via Pix')).toMatchObject({
      kind: 'income',
      amount: 2500,
      description: 'EMPRESA LTDA',
    })
  })

  it('ignores what is not a transaction', () => {
    expect(parse('Compra de R$ 45,90 recusada em LOJA X')).toBeNull()
    expect(parse('Sua fatura de R$ 1.200,00 fechou')).toBeNull()
    expect(parse('Seu código de acesso é 123456')).toBeNull()
    expect(parse('Promoção imperdível! Ganhe R$ 20 de desconto')).toBeNull()
    expect(parse('')).toBeNull()
  })

  it('keeps going when the store is unknown', () => {
    expect(parse('Compra no débito de R$ 12,00')).toEqual({
      kind: 'expense',
      amount: 12,
      description: '',
    })
    expect(parse('UBER TRIP: compra de R$ 23,40 no débito')).toMatchObject({
      description: 'UBER TRIP',
    })
  })
})
