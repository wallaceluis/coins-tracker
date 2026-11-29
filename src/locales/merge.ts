type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Junta dois objetos de textos, entrando nos grupos (ex.: `tx`, `kind`): assim os textos
 * novos de uma seção ficam em outro arquivo sem apagar os que já existiam.
 */
export function deepMerge<A extends Obj, B extends Obj>(a: A, b: B): A & B {
  const out: Obj = { ...a }
  for (const [key, value] of Object.entries(b)) {
    out[key] = isObj(value) && isObj(out[key]) ? deepMerge(out[key] as Obj, value) : value
  }
  return out as A & B
}
