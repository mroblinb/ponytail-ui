import { expect, test } from 'claude-code/testing'

import { levelFromPrompt, parseOmitted } from './register'
import { costUsd, emptyStats, estimateSaving, parseRate } from './usage'

const INPUT = { model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as const

const BAND = {
  plugin: 'ponytail-ui',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 6, bodyColumns: 120, scroll: { offset: 0, bodyRows: 6 }, view: {} },
} as const

// Store en memoria, archivos del mod, carpeta de sesión y línea de estado observables.
function engine(on: any, opts: { cwd?: string; store?: Map<string, unknown> } = {}) {
  const store = opts.store ?? new Map<string, unknown>()
  const statuses: (string | undefined)[] = []
  const opened: string[] = []
  on('store.get', (_: unknown, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_: unknown, e: any) => { store.set(e.key, e.value); return { value: undefined } })
  on('session.cwd', () => ({ value: opts.cwd ?? '/a' }))
  on('fs.read', (_: unknown, e: any) => ({
    value: String(e.path).endsWith('plugin.json') ? '{"version":"9.9.9"}' : 'REGLAS PONYTAIL',
  }))
  on('clock.now', () => ({ value: 1_700_000_000_000 }))
  on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: '{"date":"2026-12-04","rates":{"EUR":0.5}}' } }))
  on('ui.status', (_: unknown, e: any) => { statuses.push(e.text); return { value: undefined } })
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', (_: unknown, e: any) => { opened.push(e.id); return { value: { isPlaced: true } } })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'x', scope: 'shared' }] }))
  return { store, statuses, opened }
}

const start = ($: any, cwd = '/a') => $.session.start({ cwd, surface: 'desktop', isInteractive: true })

test('niveles: Ultra inyecta las reglas de rules.md, Off las quita; versión y pista visibles', async ($, on) => {
  const { statuses } = engine(on)
  await start($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  expect((await ui.find({ type: 'Text', text: /v9\.9\.9/ }))?.text).toBe('v9.9.9')
  await ui.press({ key: 'ponytail-ultra' })
  const last = (await $.prompt.compose(INPUT)).sections.at(-1)?.text ?? ''
  expect(last).toContain('REGLAS PONYTAIL')
  expect(last).toContain('ULTRA')
  expect((await ui.find({ type: 'Text', text: /Cuestiona/ }))?.text).toContain('Cuestiona')
  expect(statuses.at(-1)).toBe('Ponytail: Ultra')

  await ui.press({ key: 'ponytail-off' })
  expect((await $.prompt.compose(INPUT)).sections.length).toBe(1)
  expect(statuses.at(-1)).toBe(undefined)
  await ui.unmount()
})

test('ocultar pliega la barra a una línea y se recuerda', async ($, on) => {
  const { store } = engine(on)
  await start($)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'ponytail-collapse' })
  expect(store.get('isCollapsed')).toBe(true)
  expect(await ui.find({ type: 'Button', key: 'ponytail-ultra' })).toBe(undefined)
  await ui.press({ key: 'ponytail-expand' })
  expect(await ui.find({ type: 'Button', key: 'ponytail-ultra' })).not.toBe(undefined)
  await ui.unmount()
})

test('cada carpeta recuerda su nivel; una nueva usa el último elegido', async ($, on) => {
  const { store } = engine(on, {
    cwd: '/otra',
    store: new Map<string, unknown>([['levels', { '/proyecto-a': 'lite' }], ['default', 'ultra']]),
  })
  await start($, '/proyecto-a')
  expect((await $.prompt.compose(INPUT)).sections.at(-1)?.text).toContain('LITE')

  await start($, '/otra')
  expect((await $.prompt.compose(INPUT)).sections.at(-1)?.text).toContain('ULTRA')
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'ponytail-full' })
  expect(store.get('levels')).toEqual({ '/proyecto-a': 'lite', '/otra': 'full' })
  await ui.unmount()
})

test('la línea Omitido de una respuesta llega al panel y se marca resuelta', async ($, on) => {
  const { store, opened } = engine(on, { store: new Map<string, unknown>([['default', 'full']]) })
  await start($)
  await $.turn.complete({ answer: 'Hecho.\n\nOmitido: no probé en Safari.', durationMs: 1, isAborted: false, turnId: 't1', reason: 'end_turn' } as any)
  expect((store.get('omitted:/a') as any[]).map(o => o.text)).toEqual(['no probé en Safari.'])

  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await band.press({ key: 'ponytail-omitted' })
  expect(opened).toEqual(['ponytail-omitted'])
  await band.unmount()

  const pane = await $.ui.mount({
    plugin: 'ponytail-ui', component: 'Pane', requestId: 'ponytail-omitted', surface: 'desktop',
    props: { title: 'Ponytail · Omitidos', isFocused: true, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
  } as any)
  expect((await pane.find({ type: 'Text', text: /Safari/ }))?.text).toBe('no probé en Safari.')
  await pane.press({ key: `done-1700000000000` })
  expect(store.get('omitted:/a')).toEqual([])
  await pane.unmount()
})

test('escribir el nivel sincroniza la barra', async ($, on) => {
  engine(on)
  await start($)
  await $.prompt.submit({ text: '/ponytail ultra' } as any)
  expect((await $.prompt.compose(INPUT)).sections.at(-1)?.text).toContain('ULTRA')
  await $.prompt.submit({ text: 'stop ponytail por favor' } as any)
  expect((await $.prompt.compose(INPUT)).sections.length).toBe(1)
})

test('parseOmitted y levelFromPrompt', () => {
  expect(parseOmitted('ok\n**Omitido:** tests de carga')).toBe('tests de carga')
  expect(parseOmitted('ok\nOmitido: nada')).toBe(null)
  expect(parseOmitted('sin informe')).toBe(null)
  expect(levelFromPrompt('', { name: 'ponytail:ponytail', args: 'lite' }, 'off')).toBe('lite')
  expect(levelFromPrompt('', { name: 'ponytail', args: 'menu' }, 'off')).toBe(null)
  expect(levelFromPrompt('be lazy con esto', undefined, 'off')).toBe('full')
  expect(levelFromPrompt('be lazy con esto', undefined, 'ultra')).toBe(null)
  expect(levelFromPrompt('vuelve al modo normal', undefined, 'full')).toBe('off')
})

const USAGE = (model: string, output: number, extra: Partial<Record<string, number>> = {}) => ({
  model, input_tokens: 0, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, ...extra,
})

test('costUsd usa los precios de cada modelo', () => {
  expect(costUsd(USAGE('claude-opus-5-5', 1_000_000))).toBe(20)
  expect(Math.round(costUsd(USAGE('claude-opus-5-5', 0, { cache_read_input_tokens: 1_000_000 })) * 100)).toBe(20)
  expect(costUsd(USAGE('claude-sonnet-5-5', 1_000_000))).toBe(10)
  expect(costUsd(USAGE('claude-opus-5', 1_000_000))).toBe(25)
  expect(costUsd(USAGE('claude-opus-5-5', 0, { cache_creation_input_tokens: 1_000_000 }))).toBe(5)
  expect(costUsd(USAGE('modelo-raro', 1_000_000))).toBe(20)
  expect(parseRate('{"date":"d","rates":{"EUR":0.9}}')).toEqual({ rate: 0.9, date: 'd' })
  expect(parseRate('<html>')).toBe(null)
})

test('estimateSaving compara medias y pide datos mínimos', () => {
  const all = emptyStats()
  expect(estimateSaving(emptyStats(), all)).toEqual({ ok: false, needOff: 5, needPonytail: 5 })
  all.off = { turns: 5, input: 0, output: 5000, cacheRead: 0, cacheWrite: 0, usd: 5 }
  all.full = { turns: 5, input: 0, output: 2500, cacheRead: 0, cacheWrite: 0, usd: 2 }
  const project = emptyStats()
  project.full = { turns: 2, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 }
  const s = estimateSaving(project, all)
  expect(s.ok && [s.usd, s.tokens, s.perTurnUsd]).toEqual([1.2, 1000, 0.6])
})

test('cada turno suma tokens y coste al nivel activo, con sus subagentes', async ($, on) => {
  const { store } = engine(on, { store: new Map<string, unknown>([['default', 'full']]) })
  await start($)
  await $.turn.complete({ answer: 'x', durationMs: 1, isAborted: false, turnId: 's', agentId: 'sub1', reason: 'end_turn', usage: USAGE('claude-sonnet-5-5', 100_000) } as any)
  await $.turn.complete({ answer: 'x', durationMs: 1, isAborted: false, turnId: 't', reason: 'end_turn', usage: USAGE('claude-opus-5-5', 50_000) } as any)
  const project = store.get('stats:/a') as any
  expect(project.full.turns).toBe(1)
  expect(project.full.output).toBe(150_000)
  expect(Math.round(project.full.usd * 100)).toBe(200)
  expect((store.get('stats:all') as any).full.turns).toBe(1)

  const pane = await $.ui.mount({
    plugin: 'ponytail-ui', component: 'Pane', requestId: 'ponytail-stats', surface: 'desktop',
    props: { title: 'Ponytail · Consumo y ahorro', isFocused: true, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as any)
  // 2 USD a 0,5 EUR/USD (tasa simulada del BCE)
  expect((await pane.find({ type: 'Text', text: /1,00/ }))?.text).toContain('1,00')
  expect((await pane.find({ type: 'Text', text: /Faltan datos/ }))?.text).toContain('Faltan datos')
  await pane.unmount()

  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await band.find({ type: 'Button', key: 'ponytail-tokens' }))?.text).toBe('Tokens totales · 150 k')
  expect((await band.find({ type: 'Button', key: 'ponytail-cost' }))?.text).toContain('1,00')
  await band.unmount()
})
