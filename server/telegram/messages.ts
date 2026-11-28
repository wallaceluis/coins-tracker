import { label, money, ruleText, type AlertSummary } from '../email/templates.js'
import type { TelegramMessage } from './bot.js'

/** Escapa texto para o parse_mode HTML do Telegram. */
export const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

export function triggeredMessage(
  a: AlertSummary,
  price: number,
  urls: { view: string; unsubscribe: string },
): TelegramMessage {
  const up = a.condition === 'above'
  return {
    text: [
      `${up ? '📈' : '📉'} <b>${escapeHtml(label(a))}</b> ${up ? 'subiu para' : 'caiu para'} <b>${money(price, a.currency)}</b>`,
      `Seu alvo era ${up ? 'acima' : 'abaixo'} de ${money(a.target, a.currency)}.`,
      '',
      '<i>Aviso de novo se o preço voltar e cruzar o alvo outra vez. Cotações com atraso; não é recomendação de investimento.</i>',
    ].join('\n'),
    buttons: [
      { text: 'Ver no Market Tracker', url: urls.view },
      { text: 'Remover alerta', url: urls.unsubscribe },
    ],
  }
}

export const linkedMessage = (email: string, manage: string): TelegramMessage => ({
  text: `✅ Pronto! Os alertas de <b>${escapeHtml(email)}</b> agora chegam aqui também.\n\nComandos: /alertas para ver os ativos, /parar para desconectar.`,
  buttons: [{ text: 'Gerenciar alertas', url: manage }],
})

export const invalidLinkMessage = (): TelegramMessage => ({
  text: 'Este link de conexão não é válido ou expirou (vale 30 minutos). Gere outro na página "Meus alertas".',
})

export const welcomeMessage = (app: string): TelegramMessage => ({
  text: [
    '👋 Eu aviso quando uma cripto ou ação da B3 chegar no preço que você quer.',
    '',
    '1. Crie um alerta no Market Tracker e confirme pelo e-mail.',
    '2. Na página "Meus alertas", toque em <b>Receber no Telegram</b>.',
  ].join('\n'),
  buttons: [{ text: 'Abrir o Market Tracker', url: app }],
})

export const helpMessage = (): TelegramMessage => ({
  text: '/alertas: lista seus alertas ativos\n/parar: para de enviar alertas neste chat',
})

export const notLinkedMessage = (): TelegramMessage => ({
  text: 'Este chat não está conectado a nenhum e-mail. Conecte pela página "Meus alertas" do Market Tracker.',
})

export const unlinkedMessage = (): TelegramMessage => ({
  text: 'Desconectado. Os alertas continuam chegando por e-mail. Para voltar, use "Receber no Telegram" em "Meus alertas".',
})

export function alertListMessage(alerts: AlertSummary[]): TelegramMessage {
  if (!alerts.length) return { text: 'Nenhum alerta ativo.' }
  return {
    text: ['<b>Seus alertas</b>', ...alerts.map((a) => `• ${escapeHtml(label(a))}: ${ruleText(a)}`)].join('\n'),
  }
}
