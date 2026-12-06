import { expect, test } from 'claude-code/testing'

const INPUT = { model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as const

const BAND = {
  plugin: 'ponytail-ui',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 3, bodyColumns: 120, scroll: { offset: 0, bodyRows: 3 }, view: {} },
} as const

// Un store en memoria, una carpeta de sesión y una línea de estado observables.
function engine(on: any, cwd: { now: string }, statuses: (string | undefined)[], store = new Map<string, unknown>()) {
  on('store.get', (_: unknown, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_: unknown, e: any) => { store.set(e.key, e.value); return { value: undefined } })
  on('session.cwd', () => ({ value: cwd.now }))
  on('ui.status', (_: unknown, e: any) => { statuses.push(e.text); return { value: undefined } })
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'x', scope: 'shared' }] }))
  return store
}

test('pulsar Ultra añade las reglas, muestra la pista y la línea de estado; Off lo quita', async ($, on) => {
  const statuses: (string | undefined)[] = []
  engine(on, { now: '/a' }, statuses)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  expect((await $.prompt.compose(INPUT)).sections.length).toBe(1)

  await ui.press({ key: 'ponytail-ultra' })
  expect((await $.prompt.compose(INPUT)).sections.at(-1)?.text).toContain('ULTRA')
  expect((await ui.find({ type: 'Text', text: /cuestiona/ }))?.text).toContain('cuestiona')
  expect(statuses.at(-1)).toBe('Ponytail: ultra')

  await ui.press({ key: 'ponytail-off' })
  expect((await $.prompt.compose(INPUT)).sections.length).toBe(1)
  expect(statuses.at(-1)).toBe(undefined)
  await ui.unmount()
})

test('cada carpeta recuerda su nivel; una carpeta nueva usa el último elegido', async ($, on) => {
  const statuses: (string | undefined)[] = []
  const cwd = { now: '/proyecto-a' }
  const store = engine(on, cwd, statuses, new Map<string, unknown>([
    ['levels', { '/proyecto-a': 'lite' }],
    ['default', 'ultra'],
  ]))

  await $.session.start({ cwd: '/proyecto-a', surface: 'desktop', isInteractive: true })
  expect((await $.prompt.compose(INPUT)).sections.at(-1)?.text).toContain('LITE')
  expect(statuses.at(-1)).toBe('Ponytail: lite')

  await $.session.start({ cwd: '/otra', surface: 'desktop', isInteractive: true })
  expect((await $.prompt.compose(INPUT)).sections.at(-1)?.text).toContain('ULTRA')

  cwd.now = '/otra'
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'ponytail-full' })
  expect(store.get('levels')).toEqual({ '/proyecto-a': 'lite', '/otra': 'full' })
  await ui.unmount()
})
