import { atom, read, update } from 'claude-code'
import type { Hook, Register } from 'claude-code'

import type { Level, Omitted, Rate, Stats } from '../types'
import {
  FALLBACK_EUR_PER_USD, addUsage, compact, emptyStats, estimateSaving, eur, parseRate, ponytailOf, tokensOf, totalOf,
} from './usage'
import type { Usage } from './usage'

type $T = Parameters<Hook<'session.start'>>[0]

const PANE = 'ponytail-omitted'
const STATS_PANE = 'ponytail-stats'
const RATE_URL = 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR'
const DAY_MS = 24 * 60 * 60 * 1000

const level = atom({ plugin: 'ponytail-ui', key: 'level' } as const, 'off' as Level)
const isCollapsed = atom({ plugin: 'ponytail-ui', key: 'isCollapsed' } as const, false)
const omitted = atom({ plugin: 'ponytail-ui', key: 'omitted' } as const, [] as Omitted[], {
  shape: 'omitted-1',
})
const version = atom({ plugin: 'ponytail-ui', key: 'version' } as const, '')
const stats = atom({ plugin: 'ponytail-ui', key: 'stats' } as const, emptyStats() as Stats, { shape: 'stats-1' })
const statsAll = atom({ plugin: 'ponytail-ui', key: 'statsAll' } as const, emptyStats() as Stats, { shape: 'stats-1' })
const rate = atom(
  { plugin: 'ponytail-ui', key: 'rate' } as const,
  { rate: FALLBACK_EUR_PER_USD, date: '', isLive: false } as Rate,
  { shape: 'rate-1' },
)

const LEVELS: { id: Level; label: string; hint: string }[] = [
  { id: 'off', label: 'Off', hint: 'Claude trabaja con normalidad, sin reglas de Ponytail.' },
  { id: 'lite', label: 'Lite', hint: 'Construye lo que pides y propone en una línea una alternativa más pequeña.' },
  { id: 'full', label: 'Full', hint: 'Escribe el mínimo código que resuelve la tarea completa, con tests donde importa.' },
  { id: 'ultra', label: 'Ultra', hint: 'Cuestiona la petición antes de construir y recorta lo que no esté justificado.' },
]

const LEVEL_TEXT: Record<Exclude<Level, 'off'>, string> = {
  lite: 'Nivel activo: LITE. Construye lo que se pidió y menciona en una línea una opción más pequeña para que el usuario elija.',
  full: 'Nivel activo: FULL. Aplica todas las reglas de arriba.',
  ultra: 'Nivel activo: ULTRA. Además, cuestiona la petición antes de construir y discute cualquier parte que la necesidad real no justifique.',
}

const isLevel = (v: unknown): v is Level => LEVELS.some(l => l.id === v)
const labelOf = (id: Level) => LEVELS.find(l => l.id === id)!.label
// shortcut: una entrada por carpeta que nunca se poda; limpiar si el store crece mucho
type Levels = Record<string, Level>

/** Saca la línea `Omitido: ...` del final de una respuesta; null si no hay o dice "nada". */
export function parseOmitted(answer: string): string | null {
  for (const line of answer.split(/\r?\n/).reverse()) {
    const m = line.match(/^\s*[*_>-]*\s*\**Omitido\**:\**\s*(.+)$/i)
    if (m) {
      const text = (m[1] ?? '').replace(/\*+$/, '').trim()
      return text === '' || /^nada\.?$/i.test(text) ? null : text.slice(0, 500)
    }
  }
  return null
}

/** Nivel pedido en un mensaje: `/ponytail <nivel>`, "stop ponytail", "be lazy"... */
export function levelFromPrompt(
  text: string,
  command: { name: string; args: string } | undefined,
  current: Level,
): Level | null {
  if (command && command.name.split(':').pop() === 'ponytail') {
    const arg = command.args.trim().toLowerCase()
    return isLevel(arg) ? arg : null
  }
  const t = text.trim()
  const slash = t.match(/^\/(?:ponytail:)?ponytail\s+(off|lite|full|ultra)\b/i)
  if (slash) return (slash[1] ?? '').toLowerCase() as Level
  if (/\b(stop ponytail|modo normal)\b/i.test(t)) return 'off'
  if (current === 'off' && /\b(be lazy|yagni|la soluci[oó]n m[aá]s simple)\b/i.test(t)) return 'full'
  return null
}

// Se rellenan en session.start; un recargado del mod los vuelve a leer.
let rules = ''
let cwd = ''
const omittedKey = () => `omitted:${cwd}`

async function loadFiles($: $T) {
  try {
    rules = await $.fs.read(`${$.plugin.root}/rules.md`)
    const manifest = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))
    await update($, version, () => String(manifest.version ?? ''))
  } catch {
    $.ui.toast('Ponytail: no se pudieron leer las reglas del mod')
  }
}

async function setLevel($: $T, id: Level, note = '') {
  await update($, level, () => id)
  const levels = ((await $.store.get('levels')) ?? {}) as Levels
  await $.store.set('levels', { ...levels, [cwd || (await $.session.cwd())]: id })
  await $.store.set('default', id)
  $.ui.status(id === 'off' ? undefined : `Ponytail: ${labelOf(id)}`)
  $.ui.toast(id === 'off' ? `Ponytail desactivado${note}` : `Ponytail: ${labelOf(id)}${note}`)
}

// Uso de subagentes acumulado hasta que termina el turno principal que los lanzó.
let pendingSub: Usage[] = []
const statsKey = () => `stats:${cwd}`

const isStats = (v: unknown): v is Stats =>
  typeof v === 'object' && v !== null && ['off', 'lite', 'full', 'ultra'].every(k => typeof (v as any)[k]?.usd === 'number')

/** Tipo de cambio USD→EUR del BCE, como mucho una consulta al día; si falla, el último guardado. */
async function loadRate($: $T) {
  const saved = (await $.store.get('rate')) as (Rate & { at?: number }) | undefined
  const now = await $.clock.now()
  if (saved && saved.rate > 0) await update($, rate, () => ({ rate: saved.rate, date: saved.date, isLive: saved.isLive }))
  if (saved?.at && now - saved.at < DAY_MS) return
  try {
    const res = await $.http.fetch(RATE_URL, { timeoutMs: 8000 })
    const parsed = res.ok ? parseRate(res.text) : null
    if (parsed) {
      await update($, rate, () => ({ ...parsed, isLive: true }))
      await $.store.set('rate', { ...parsed, isLive: true, at: now })
    }
  } catch {
    // sin red: se queda la tasa guardada o la aproximada
  }
}

async function recordTurn($: $T, usages: Usage[], lvl: Level, isTurn: boolean) {
  const add = (s: Stats): Stats => {
    let b = s[lvl]
    usages.forEach((u, i) => { b = addUsage(b, u, isTurn && i === 0) })
    return { ...s, [lvl]: b }
  }
  const project = add(await read($, stats))
  const all = add(await read($, statsAll))
  await update($, stats, () => project)
  await update($, statsAll, () => all)
  await $.store.set(statsKey(), project)
  await $.store.set('stats:all', all)
}

async function saveOmitted($: $T, list: Omitted[]) {
  await update($, omitted, () => list)
  await $.store.set(omittedKey(), list)
}

export const register: Register = on => {
  // Cada chat arranca con el nivel y los omitidos de su carpeta.
  on('session.start', async ($, e, next) => {
    cwd = e.cwd
    await loadFiles($)
    const levels = ((await $.store.get('levels')) ?? {}) as Levels
    const fallback = await $.store.get('default')
    const own = levels[e.cwd]
    const saved: Level = isLevel(own) ? own : isLevel(fallback) ? fallback : 'off'
    await update($, level, () => saved)
    const collapsed = await $.store.get('isCollapsed')
    await update($, isCollapsed, () => collapsed === true)
    const list = await $.store.get(omittedKey())
    await update($, omitted, () => (Array.isArray(list) ? (list as Omitted[]) : []))
    const project = await $.store.get(statsKey())
    const all = await $.store.get('stats:all')
    await update($, stats, () => (isStats(project) ? project : emptyStats()))
    await update($, statsAll, () => (isStats(all) ? all : emptyStats()))
    pendingSub = []
    void loadRate($)
    $.ui.status(saved === 'off' ? undefined : `Ponytail: ${labelOf(saved)}`)
    return next(e)
  })

  // Mantiene la barra al día cuando el nivel se pide escribiendo.
  on('prompt.submit', async ($, e, next) => {
    const current = await read($, level)
    const wanted = levelFromPrompt(e.text, e.command, current)
    if (wanted && wanted !== current) await setLevel($, wanted, ' (desde tu mensaje)')
    return next(e)
  })

  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    const current = await read($, level)
    if (current === 'off') return result
    if (!rules) await loadFiles($)
    if (!rules) return result
    return {
      sections: [
        ...result.sections,
        { id: 'ponytail-ui:rules', text: `${rules.trim()}\n\n${LEVEL_TEXT[current]}`, scope: 'session' as const },
      ],
    }
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId) {
      if (e.usage) pendingSub.push(e.usage)
    } else {
      const usages = [...(e.usage ? [e.usage] : []), ...pendingSub]
      pendingSub = []
      // Un turno sin uso propio (interrumpido, error) suma lo de sus subagentes sin contar como turno.
      if (usages.length) await recordTurn($, usages, await read($, level), Boolean(e.usage))
    }
    if (!e.agentId && !e.isAborted && (await read($, level)) !== 'off') {
      const text = parseOmitted(e.answer)
      if (text) {
        const at = await $.clock.now()
        const list = await read($, omitted)
        await saveOmitted($, [...list, { id: `${at}`, text, at }].slice(-100))
      }
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const current = await read($, level)
    const collapsed = await read($, isCollapsed)
    const pending = (await read($, omitted)).length
    const v = await read($, version)
    const fx = (await read($, rate)).rate
    const total = totalOf(await read($, stats))
    const { Box, Button, Text } = $.ui.resolve(e)

    const setCollapsed = async (value: boolean) => {
      await update($, isCollapsed, () => value)
      await $.store.set('isCollapsed', value)
    }
    const openPane = () => $.ui.open({ id: PANE, title: 'Ponytail · Omitidos', focus: true })
    const openStats = () => $.ui.open({ id: STATS_PANE, title: 'Ponytail · Consumo y ahorro', focus: true })

    if (collapsed) {
      return (
        <Box flexDirection="row" alignItems="center" gap="sm" paddingX="md">
          <Text dimColor size="footnote">Ponytail · {labelOf(current)}</Text>
          <Button key="ponytail-expand" label="Mostrar" plain onPress={() => setCollapsed(false)} />
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap="sm" paddingX="md" paddingY="sm" borderStyle="round" borderColor="subtle">
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Box flexDirection="row" alignItems="center" gap="sm">
            <Text weight="semibold">Ponytail</Text>
            {v !== '' && <Text dimColor size="caption">v{v}</Text>}
          </Box>
          <Box flexDirection="row" alignItems="center" gap="md">
            <Button key="ponytail-stats" label="Ahorro" plain onPress={openStats} />
            <Button key="ponytail-omitted" label={pending ? `Omitidos (${pending})` : 'Omitidos'} plain onPress={openPane} />
            <Button key="ponytail-collapse" label="Ocultar" plain onPress={() => setCollapsed(true)} />
          </Box>
        </Box>
        <Box flexDirection="row" gap="sm">
          {LEVELS.map(l => (
            <Button
              key={`ponytail-${l.id}`}
              label={l.label}
              variant={l.id === current ? 'primary' : 'secondary'}
              onPress={() => setLevel($, l.id)}
            />
          ))}
        </Box>
        <Text dimColor size="footnote">{LEVELS.find(l => l.id === current)!.hint}</Text>
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Button
            key="ponytail-tokens"
            label={`Tokens totales · ${compact(tokensOf(total))}`}
            variant="secondary"
            onPress={openStats}
          />
          <Button
            key="ponytail-cost"
            label={`Coste equivalente · ${eur(total.usd, fx)}`}
            variant="secondary"
            onPress={openStats}
          />
        </Box>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: STATS_PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const project = await read($, stats)
    const all = await read($, statsAll)
    const fx = await read($, rate)
    const total = totalOf(project)
    const saving = estimateSaving(project, all)
    const pon = ponytailOf(project)

    const row = (k: string, label: string, value: string) => (
      <Box key={k} flexDirection="row" justifyContent="space-between">
        <Text dimColor>{label}</Text>
        <Text tabular>{value}</Text>
      </Box>
    )
    const card = (k: string, title: string, children: unknown[]) => (
      <Box key={k} flexDirection="column" gap="xs" padding="sm" borderStyle="round" borderColor="subtle">
        <Text weight="semibold">{title}</Text>
        {children as any}
      </Box>
    )
    const avg = (usd: number, n: number) => (n ? eur(usd / n, fx.rate) : '—')

    const savingRows = !saving.ok
      ? [
          <Text key="s-need" dimColor wrap="wrap">
            Faltan datos para comparar: {saving.needOff} turnos más con Off y {saving.needPonytail} con Ponytail (en cualquier proyecto).
          </Text>,
        ]
      : saving.usd > 0
        ? [
            row('s-eur', 'Dinero', eur(saving.usd, fx.rate)),
            row('s-tok', 'Tokens', compact(Math.max(0, saving.tokens))),
            row('s-turn', 'Por turno con Ponytail', eur(saving.perTurnUsd, fx.rate)),
          ]
        : [
            <Text key="s-none" dimColor wrap="wrap">
              Sin ahorro medible todavía: tus turnos con Ponytail cuestan de media lo mismo o más que con Off.
            </Text>,
          ]

    return (
      <Box flexDirection="column" gap="md" padding="md">
        {card('project', 'Este proyecto', [
          row('turns', 'Turnos', total.turns.toLocaleString('es-ES')),
          row('tokens', 'Tokens totales', compact(tokensOf(total))),
          row('out', 'Generados (salida)', compact(total.output)),
          row('cache', 'Leídos de caché', compact(total.cacheRead)),
          row('cost', 'Coste equivalente', eur(total.usd, fx.rate)),
          row('pon', 'Turnos con Ponytail', `${pon.turns} de ${total.turns}`),
        ])}
        {card('saving', 'Ahorro estimado gracias a Ponytail', [
          ...savingRows,
          <Text key="s-how" dimColor size="caption" wrap="wrap">
            Media por turno con Off menos media con Ponytail (todos tus proyectos), por los turnos con Ponytail de este. Es
            orientativo: depende de qué tareas hiciste con cada nivel.
          </Text>,
        ])}
        {card('levels', 'Coste medio por turno · todos los proyectos', [
          row('l-off', `Off (${all.off.turns} turnos)`, avg(all.off.usd, all.off.turns)),
          row('l-lite', `Lite (${all.lite.turns} turnos)`, avg(all.lite.usd, all.lite.turns)),
          row('l-full', `Full (${all.full.turns} turnos)`, avg(all.full.usd, all.full.turns)),
          row('l-ultra', `Ultra (${all.ultra.turns} turnos)`, avg(all.ultra.usd, all.ultra.turns)),
        ])}
        <Text dimColor size="caption" wrap="wrap">
          Precios de la API de Anthropic en USD, convertidos a EUR a {fx.rate.toLocaleString('es-ES', { maximumFractionDigits: 4 })}
          {fx.isLive ? ` (BCE, ${fx.date})` : ' (aproximado, sin conexión)'}. Con un plan Pro o Max no pagas por token: es el valor equivalente de lo consumido.
        </Text>
        <Button
          key="ponytail-reset-stats"
          label="Reiniciar estadísticas de este proyecto"
          plain
          onPress={async () => {
            await update($, stats, () => emptyStats())
            await $.store.set(statsKey(), emptyStats())
          }}
        />
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const list = await read($, omitted)

    return (
      <Box flexDirection="column" gap="md" padding="md">
        <Text dimColor size="footnote">
          Lo que Ponytail dejó fuera o no comprobó en esta carpeta. Márcalo como resuelto cuando lo atiendas.
        </Text>
        {list.length === 0 && <Text dimColor>Nada pendiente.</Text>}
        {[...list].reverse().map(item => (
          <Box key={`row-${item.id}`} flexDirection="column" gap="xs" padding="sm" borderStyle="round" borderColor="subtle">
            <Text wrap="wrap">{item.text}</Text>
            <Box flexDirection="row" justifyContent="space-between" alignItems="center">
              <Text dimColor size="caption">{new Date(item.at).toLocaleString('es-ES')}</Text>
              <Button
                key={`done-${item.id}`}
                label="Resuelto"
                plain
                onPress={() => saveOmitted($, list.filter(one => one.id !== item.id))}
              />
            </Box>
          </Box>
        ))}
        {list.length > 1 && (
          <Button key="ponytail-clear" label="Marcar todo como resuelto" onPress={() => saveOmitted($, [])} />
        )}
      </Box>
    )
  })
}
