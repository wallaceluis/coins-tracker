import { computed, ref, shallowRef } from 'vue'
import { useStorage } from '@vueuse/core'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { installmentDates, splitInstallments } from './ledger'
import type {
  Account,
  Category,
  Goal,
  Holding,
  IngestToken,
  Invite,
  Member,
  Recurrence,
  Settlement,
  Transaction,
  Workspace,
} from './types'

const workspaces = ref<Workspace[]>([])
const currentId = useStorage<string>('fin:workspace', '')
const members = ref<Member[]>([])
const accounts = ref<Account[]>([])
const categories = ref<Category[]>([])
const transactions = ref<Transaction[]>([])
const holdings = ref<Holding[]>([])
const settlements = ref<Settlement[]>([])
const tokens = ref<IngestToken[]>([])
const invites = ref<Invite[]>([])
const recurrences = ref<Recurrence[]>([])
const goals = ref<Goal[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const channel = shallowRef<RealtimeChannel | null>(null)

const PAGE = 1000

// numeric do Postgres pode chegar como string em alguns caminhos; normaliza para number
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
const normTx = (t: Transaction): Transaction => ({ ...t, amount: Number(t.amount) })
const normCat = (c: Category): Category => ({ ...c, monthly_budget: num(c.monthly_budget) })
const normHolding = (h: Holding): Holding => ({
  ...h,
  quantity: Number(h.quantity),
  avg_price: Number(h.avg_price),
  manual_value: num(h.manual_value),
})
const normSettlement = (s: Settlement): Settlement => ({ ...s, amount: Number(s.amount) })
const normAccount = (a: Account): Account => ({
  ...a,
  opening_balance: Number(a.opening_balance ?? 0),
  credit_limit: num(a.credit_limit),
})
const normRecurrence = (r: Recurrence): Recurrence => ({ ...r, amount: Number(r.amount) })
const normGoal = (g: Goal): Goal => ({
  ...g,
  target_amount: Number(g.target_amount),
  saved_amount: Number(g.saved_amount),
})

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

/** O PostgREST devolve no máximo 1000 linhas por chamada: busca em páginas. */
async function fetchAllTransactions(ws: string): Promise<Transaction[]> {
  const all: Transaction[] = []
  for (let from = 0; ; from += PAGE) {
    const page = check(
      await supabase()
        .from('transactions')
        .select('*')
        .eq('workspace_id', ws)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, from + PAGE - 1),
    ) as Transaction[]
    all.push(...page.map(normTx))
    if (page.length < PAGE) return all
  }
}

async function loadMembers(ws: string) {
  const rows = check(
    await supabase().from('workspace_members').select('user_id, role').eq('workspace_id', ws),
  ) as Pick<Member, 'user_id' | 'role'>[]
  const profiles = check(
    await supabase()
      .from('profiles')
      .select('id, display_name, email')
      .in(
        'id',
        rows.map((r) => r.user_id),
      ),
  ) as { id: string; display_name: string; email: string | null }[]
  members.value = rows
    .map((r) => {
      const p = profiles.find((x) => x.id === r.user_id)
      return { ...r, display_name: p?.display_name || p?.email || '?', email: p?.email ?? null }
    })
    .sort((a, b) =>
      a.role === b.role
        ? a.display_name.localeCompare(b.display_name)
        : a.role === 'owner'
          ? -1
          : 1,
    )
}

const loaders = {
  transactions: async (ws: string) => (transactions.value = await fetchAllTransactions(ws)),
  holdings: async (ws: string) =>
    (holdings.value = (
      check(
        await supabase().from('holdings').select('*').eq('workspace_id', ws).order('created_at'),
      ) as Holding[]
    ).map(normHolding)),
  settlements: async (ws: string) =>
    (settlements.value = (
      check(
        await supabase()
          .from('settlements')
          .select('*')
          .eq('workspace_id', ws)
          .order('date', { ascending: false }),
      ) as Settlement[]
    ).map(normSettlement)),
  accounts: async (ws: string) =>
    (accounts.value = (
      check(
        await supabase().from('accounts').select('*').eq('workspace_id', ws).order('created_at'),
      ) as Account[]
    ).map(normAccount)),
  recurrences: async (ws: string) =>
    (recurrences.value = (
      check(
        await supabase()
          .from('recurrences')
          .select('*')
          .eq('workspace_id', ws)
          .order('day_of_month'),
      ) as Recurrence[]
    ).map(normRecurrence)),
  goals: async (ws: string) =>
    (goals.value = (
      check(
        await supabase().from('goals').select('*').eq('workspace_id', ws).order('created_at'),
      ) as Goal[]
    ).map(normGoal)),
  categories: async (ws: string) =>
    (categories.value = (
      check(
        await supabase().from('categories').select('*').eq('workspace_id', ws).order('name'),
      ) as Category[]
    ).map(normCat)),
  tokens: async (ws: string) =>
    (tokens.value = check(
      await supabase()
        .from('ingest_tokens')
        .select('id, workspace_id, label, account_id, last_used_at, created_at')
        .eq('workspace_id', ws)
        .order('created_at'),
    ) as IngestToken[]),
  invites: async (ws: string) =>
    (invites.value = check(
      await supabase()
        .from('invites')
        .select('code, workspace_id, expires_at')
        .eq('workspace_id', ws)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
    ) as Invite[]),
  members: loadMembers,
}
type Table = keyof typeof loaders

async function reload(...tables: Table[]) {
  const ws = currentId.value
  if (!ws) return
  await Promise.all(tables.map((t) => loaders[t](ws)))
}

/** Escuta as mudanças que outros membros fazem e recarrega a tabela afetada. */
function subscribe(ws: string) {
  if (channel.value) supabase().removeChannel(channel.value)
  const timers: Partial<Record<Table, ReturnType<typeof setTimeout>>> = {}
  const later = (table: Table) => {
    clearTimeout(timers[table])
    timers[table] = setTimeout(() => reload(table).catch(() => {}), 300)
  }
  // Nome único a cada assinatura: o Supabase reaproveita canais com o mesmo nome e
  // não deixa adicionar escutas num canal que já foi assinado
  channel.value = supabase()
    .channel(`ws:${ws}:${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'transactions', filter: `workspace_id=eq.${ws}` },
      () => later('transactions'),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'holdings', filter: `workspace_id=eq.${ws}` },
      () => later('holdings'),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'settlements', filter: `workspace_id=eq.${ws}` },
      () => later('settlements'),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'goals', filter: `workspace_id=eq.${ws}` },
      () => later('goals'),
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'accounts', filter: `workspace_id=eq.${ws}` },
      () => later('accounts'),
    )
    .subscribe()
}

async function openWorkspace(id: string) {
  currentId.value = id
  loading.value = true
  error.value = null
  try {
    // Cria os lançamentos do mês das contas fixas (aluguel, salário...) antes de carregar.
    // Se falhar (ex.: sem rede), segue com o que já existe.
    try {
      await supabase().rpc('materialize_recurrences', { p_workspace: id })
    } catch {
      /* segue sem gerar */
    }
    await reload(...(Object.keys(loaders) as Table[]))
    subscribe(id)
  } catch (err) {
    error.value = (err as Error).message
  } finally {
    loading.value = false
  }
}

/** Carrega os espaços da pessoa; na primeira vez cria um espaço pessoal. */
async function init(preferred?: string) {
  loading.value = true
  error.value = null
  try {
    workspaces.value = check(
      await supabase().from('workspaces').select('id, name, created_by').order('created_at'),
    ) as Workspace[]
    if (!workspaces.value.length) {
      const id = check(
        await supabase().rpc('create_workspace', { p_name: 'Minhas finanças' }),
      ) as string
      workspaces.value = [{ id, name: 'Minhas finanças', created_by: '' }]
    }
    const pick =
      [preferred, currentId.value].find((id) => id && workspaces.value.some((w) => w.id === id)) ??
      workspaces.value[0]!.id
    await openWorkspace(pick)
  } catch (err) {
    error.value = (err as Error).message
    loading.value = false
  }
}

function reset() {
  if (channel.value) supabase().removeChannel(channel.value)
  channel.value = null
  workspaces.value = []
  members.value = []
  accounts.value = []
  categories.value = []
  transactions.value = []
  holdings.value = []
  settlements.value = []
  tokens.value = []
  invites.value = []
  recurrences.value = []
  goals.value = []
}

// ---------- Escrita ----------
const ws = () => currentId.value

/** Campos que a tela preenche; os de parcelamento e recorrência têm valor padrão no banco. */
export type TxInput = Omit<
  Transaction,
  | 'id'
  | 'workspace_id'
  | 'created_at'
  | 'source'
  | 'raw_text'
  | 'installment_group'
  | 'installment_no'
  | 'installment_total'
  | 'recurrence_id'
>

async function addTransaction(input: TxInput) {
  check(
    await supabase()
      .from('transactions')
      .insert({ ...input, workspace_id: ws() }),
  )
  await reload('transactions')
}

/**
 * Compra parcelada: cria as N parcelas de uma vez, uma por mês, ligadas pelo mesmo grupo.
 * `invoiceOf(i)` devolve a fatura da parcela i (0 = primeira) quando a conta é um cartão,
 * ou null fora dele.
 */
async function addInstallments(
  input: TxInput,
  count: number,
  invoiceOf: (index: number) => string | null,
) {
  const group = crypto.randomUUID()
  const amounts = splitInstallments(input.amount, count)
  const dates = installmentDates(input.date, count)
  const rows = amounts.map((amount, i) => {
    const invoice = invoiceOf(i)
    return {
      ...input,
      workspace_id: ws(),
      amount,
      date: dates[i]!,
      // No cartão cada parcela já é dívida da fatura dela; fora do cartão, as futuras ficam a pagar
      paid: i === 0 || invoice !== null ? input.paid : false,
      invoice_month: invoice,
      installment_group: group,
      installment_no: i + 1,
      installment_total: count,
    }
  })
  check(await supabase().from('transactions').insert(rows))
  await reload('transactions')
}

/** Apaga esta parcela e as seguintes (ex.: compra cancelada no meio). */
async function deleteInstallmentsFrom(tx: Transaction) {
  if (!tx.installment_group || !tx.installment_no) return deleteTransaction(tx.id)
  check(
    await supabase()
      .from('transactions')
      .delete()
      .eq('installment_group', tx.installment_group)
      .gte('installment_no', tx.installment_no),
  )
  await reload('transactions')
}

/** Marca como pago/recebido, ou volta para em aberto. */
async function setPaid(id: string, paid: boolean) {
  check(await supabase().from('transactions').update({ paid }).eq('id', id))
  transactions.value = transactions.value.map((t) => (t.id === id ? { ...t, paid } : t))
}

type RecurrenceInput = Omit<Recurrence, 'id' | 'workspace_id'>
async function saveRecurrence(input: RecurrenceInput, id?: string) {
  if (id) check(await supabase().from('recurrences').update(input).eq('id', id))
  else
    check(
      await supabase()
        .from('recurrences')
        .insert({ ...input, workspace_id: ws() }),
    )
  // Gera na hora os meses que já passaram desde o início
  check(await supabase().rpc('materialize_recurrences', { p_workspace: ws() }))
  await reload('recurrences', 'transactions')
}
/** Para de gerar meses novos; os lançamentos já criados continuam. */
async function deleteRecurrence(id: string) {
  check(await supabase().from('recurrences').delete().eq('id', id))
  await reload('recurrences', 'transactions')
}

type GoalInput = Omit<Goal, 'id' | 'workspace_id'>
async function saveGoal(input: GoalInput, id?: string) {
  if (id) check(await supabase().from('goals').update(input).eq('id', id))
  else
    check(
      await supabase()
        .from('goals')
        .insert({ ...input, workspace_id: ws() }),
    )
  await reload('goals')
}
async function deleteGoal(id: string) {
  check(await supabase().from('goals').delete().eq('id', id))
  goals.value = goals.value.filter((g) => g.id !== id)
}
async function updateTransaction(id: string, patch: Partial<TxInput>) {
  check(await supabase().from('transactions').update(patch).eq('id', id))
  await reload('transactions')
}
async function deleteTransaction(id: string) {
  check(await supabase().from('transactions').delete().eq('id', id))
  transactions.value = transactions.value.filter((t) => t.id !== id)
}

type HoldingInput = Omit<Holding, 'id' | 'workspace_id'>
async function saveHolding(input: HoldingInput, id?: string) {
  if (id) check(await supabase().from('holdings').update(input).eq('id', id))
  else
    check(
      await supabase()
        .from('holdings')
        .insert({ ...input, workspace_id: ws() }),
    )
  await reload('holdings')
}
async function deleteHolding(id: string) {
  check(await supabase().from('holdings').delete().eq('id', id))
  holdings.value = holdings.value.filter((h) => h.id !== id)
}

async function addSettlement(input: Omit<Settlement, 'id' | 'workspace_id'>) {
  check(
    await supabase()
      .from('settlements')
      .insert({ ...input, workspace_id: ws() }),
  )
  await reload('settlements')
}
async function deleteSettlement(id: string) {
  check(await supabase().from('settlements').delete().eq('id', id))
  settlements.value = settlements.value.filter((s) => s.id !== id)
}

async function saveCategory(input: Omit<Category, 'id' | 'workspace_id'>, id?: string) {
  if (id) check(await supabase().from('categories').update(input).eq('id', id))
  else
    check(
      await supabase()
        .from('categories')
        .insert({ ...input, workspace_id: ws() }),
    )
  await reload('categories')
}
async function deleteCategory(id: string) {
  check(await supabase().from('categories').delete().eq('id', id))
  await reload('categories', 'transactions')
}

async function saveAccount(input: Omit<Account, 'id' | 'workspace_id'>, id?: string) {
  if (id) check(await supabase().from('accounts').update(input).eq('id', id))
  else
    check(
      await supabase()
        .from('accounts')
        .insert({ ...input, workspace_id: ws() }),
    )
  await reload('accounts')
}
async function deleteAccount(id: string) {
  check(await supabase().from('accounts').delete().eq('id', id))
  await reload('accounts', 'transactions')
}

async function createWorkspace(name: string) {
  const id = check(await supabase().rpc('create_workspace', { p_name: name })) as string
  await init(id)
}
async function renameWorkspace(name: string) {
  check(await supabase().from('workspaces').update({ name }).eq('id', ws()))
  workspaces.value = workspaces.value.map((w) => (w.id === ws() ? { ...w, name } : w))
}
async function deleteWorkspace() {
  check(await supabase().from('workspaces').delete().eq('id', ws()))
  currentId.value = ''
  await init()
}

async function createInvite(): Promise<Invite> {
  const invite = check(
    await supabase()
      .from('invites')
      .insert({ workspace_id: ws() })
      .select('code, workspace_id, expires_at')
      .single(),
  ) as Invite
  await reload('invites')
  return invite
}
async function deleteInvite(code: string) {
  check(await supabase().from('invites').delete().eq('code', code))
  await reload('invites')
}
async function inviteInfo(code: string) {
  const rows = check(await supabase().rpc('invite_info', { p_code: code })) as {
    workspace_name: string
    expired: boolean
  }[]
  return rows[0] ?? null
}
async function acceptInvite(code: string) {
  const id = check(await supabase().rpc('accept_invite', { p_code: code })) as string
  await init(id)
}
async function removeMember(userId: string) {
  check(
    await supabase()
      .from('workspace_members')
      .delete()
      .eq('workspace_id', ws())
      .eq('user_id', userId),
  )
  await reload('members')
}
async function leaveWorkspace(userId: string) {
  check(
    await supabase()
      .from('workspace_members')
      .delete()
      .eq('workspace_id', ws())
      .eq('user_id', userId),
  )
  currentId.value = ''
  await init()
}

async function createToken(label: string, accountId: string | null): Promise<string> {
  const token = check(
    await supabase().rpc('create_ingest_token', {
      p_workspace: ws(),
      p_label: label,
      p_account: accountId,
    }),
  ) as string
  await reload('tokens')
  return token
}
async function deleteToken(id: string) {
  check(await supabase().from('ingest_tokens').delete().eq('id', id))
  await reload('tokens')
}

async function updateProfileName(userId: string, displayName: string) {
  check(await supabase().from('profiles').update({ display_name: displayName }).eq('id', userId))
  await reload('members')
}

/** Estado e ações do espaço de finanças aberto (compartilhado entre as telas). */
export function useFinance() {
  const current = computed(() => workspaces.value.find((w) => w.id === currentId.value) ?? null)
  const pending = computed(() => transactions.value.filter((t) => t.status === 'pending'))
  /** Contas e cartões não arquivados (os que aparecem nos formulários) */
  const activeAccounts = computed(() => accounts.value.filter((a) => !a.archived))
  const memberName = (id: string | null) =>
    members.value.find((m) => m.user_id === id)?.display_name ?? '—'

  return {
    workspaces,
    current,
    currentId,
    members,
    accounts,
    categories,
    transactions,
    pending,
    holdings,
    settlements,
    tokens,
    invites,
    recurrences,
    goals,
    activeAccounts,
    loading,
    error,
    memberName,
    init,
    reset,
    openWorkspace,
    reload,
    addTransaction,
    addInstallments,
    deleteInstallmentsFrom,
    setPaid,
    saveRecurrence,
    deleteRecurrence,
    saveGoal,
    deleteGoal,
    updateTransaction,
    deleteTransaction,
    saveHolding,
    deleteHolding,
    addSettlement,
    deleteSettlement,
    saveCategory,
    deleteCategory,
    saveAccount,
    deleteAccount,
    createWorkspace,
    renameWorkspace,
    deleteWorkspace,
    createInvite,
    deleteInvite,
    inviteInfo,
    acceptInvite,
    removeMember,
    leaveWorkspace,
    createToken,
    deleteToken,
    updateProfileName,
  }
}
