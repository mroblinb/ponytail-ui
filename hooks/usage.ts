import type { Bucket, Level, Stats } from '../types'

// Precios de la API de Anthropic en USD por millón de tokens (tabla de la skill claude-api, 2026-11).
// shortcut: tabla fija; actualizarla cuando cambien los precios o salgan modelos nuevos
const PRICES: [prefix: string, input: number, output: number, cacheRead?: number][] = [
  ['claude-fable-5-2', 8, 40, 0.2],
  ['claude-mythos-5-2', 8, 40, 0.2],
  ['claude-fable-5-1', 10, 50],
  ['claude-mythos-5-1', 10, 50],
  ['claude-fable-5', 10, 50],
  ['claude-opus-5-5', 4, 20, 0.2],
  ['claude-opus-5', 5, 25],
  ['claude-opus-4', 5, 25],
  ['claude-sonnet-5-5', 2, 10, 0.1],
  ['claude-sonnet-5', 2, 10],
  ['claude-sonnet-4', 3, 15],
  ['claude-haiku-5-5', 0.1, 0.5],
  ['claude-haiku-4', 1, 5],
]

export type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
  ephemeral_1h_input_tokens?: number
  model: string
}

export const FALLBACK_EUR_PER_USD = 0.93
export const MIN_TURNS = 5
export const PONYTAIL_LEVELS: Level[] = ['lite', 'full', 'ultra']

export const emptyBucket = (): Bucket => ({ turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 })
export const emptyStats = (): Stats => ({
  off: emptyBucket(), lite: emptyBucket(), full: emptyBucket(), ultra: emptyBucket(),
})

/** Coste en USD de un uso, a precio de API; un modelo desconocido se cobra como Opus 5.5. */
export function costUsd(u: Usage): number {
  const id = u.model.toLowerCase()
  const [, inp, out, read] = PRICES.find(([p]) => id.includes(p)) ?? PRICES[5]!
  const oneHour = u.ephemeral_1h_input_tokens ?? 0
  const fiveMin = Math.max(0, u.cache_creation_input_tokens - oneHour)
  return (
    u.input_tokens * inp +
    u.output_tokens * out +
    u.cache_read_input_tokens * (read ?? inp * 0.1) +
    fiveMin * inp * 1.25 +
    oneHour * inp * 2
  ) / 1_000_000
}

export function addUsage(b: Bucket, u: Usage, isTurn: boolean): Bucket {
  return {
    turns: b.turns + (isTurn ? 1 : 0),
    input: b.input + u.input_tokens,
    output: b.output + u.output_tokens,
    cacheRead: b.cacheRead + u.cache_read_input_tokens,
    cacheWrite: b.cacheWrite + u.cache_creation_input_tokens,
    usd: b.usd + costUsd(u),
  }
}

export const tokensOf = (b: Bucket) => b.input + b.output + b.cacheRead + b.cacheWrite

export function merge(buckets: Bucket[]): Bucket {
  return buckets.reduce(
    (a, b) => ({
      turns: a.turns + b.turns, input: a.input + b.input, output: a.output + b.output,
      cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite, usd: a.usd + b.usd,
    }),
    emptyBucket(),
  )
}

export const ponytailOf = (s: Stats) => merge(PONYTAIL_LEVELS.map(l => s[l]))
export const totalOf = (s: Stats) => merge([s.off, ponytailOf(s)])

export type Saving =
  | { ok: true; usd: number; tokens: number; perTurnUsd: number }
  | { ok: false; needOff: number; needPonytail: number }

/**
 * Ahorro estimado del proyecto: (media por turno con Off − media con Ponytail), ambas medias de
 * todos tus proyectos, por los turnos con Ponytail de este proyecto. Puede salir negativo.
 */
export function estimateSaving(project: Stats, all: Stats): Saving {
  const off = all.off
  const pon = ponytailOf(all)
  if (off.turns < MIN_TURNS || pon.turns < MIN_TURNS) {
    return { ok: false, needOff: Math.max(0, MIN_TURNS - off.turns), needPonytail: Math.max(0, MIN_TURNS - pon.turns) }
  }
  const n = ponytailOf(project).turns
  const perTurnUsd = off.usd / off.turns - pon.usd / pon.turns
  const perTurnTokens = tokensOf(off) / off.turns - tokensOf(pon) / pon.turns
  return { ok: true, usd: perTurnUsd * n, tokens: Math.round(perTurnTokens * n), perTurnUsd }
}

export function eur(usd: number, rate: number): string {
  return (usd * rate).toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function compact(n: number): string {
  const a = Math.abs(n)
  if (a >= 1_000_000) return `${(n / 1_000_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M`
  if (a >= 1_000) return `${(n / 1_000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} k`
  return n.toLocaleString('es-ES')
}

/** Lee la tasa USD→EUR del JSON de frankfurter.dev (BCE); null si no se entiende. */
export function parseRate(text: string): { rate: number; date: string } | null {
  try {
    const j = JSON.parse(text)
    const rate = Number(j?.rates?.EUR)
    return rate > 0 && rate < 10 ? { rate, date: String(j.date ?? '') } : null
  } catch {
    return null
  }
}
