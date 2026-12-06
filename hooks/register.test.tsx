import { expect, test } from 'claude-code/testing'

const INPUT = { model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['desktop'], tools: [], outputStyle: null, traits: [] } as const

const BAND = {
  plugin: 'ponytail-ui',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false },
} as const

test('pulsar Ultra añade las reglas al prompt; Off las quita', async ($, on) => {
  on('ui.toast', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'x', scope: 'shared' }] }))

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  let out = await $.prompt.compose(INPUT)
  expect(out.sections.length).toBe(1)

  await ui.press({ key: 'ponytail-ultra' })
  out = await $.prompt.compose(INPUT)
  expect(out.sections.at(-1)?.text).toContain('ULTRA')

  await ui.press({ key: 'ponytail-off' })
  out = await $.prompt.compose(INPUT)
  expect(out.sections.length).toBe(1)
  await ui.unmount()
})
