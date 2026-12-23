import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

type Engine = Parameters<TestBody>[0]

const BAND = {
  plugin: 'you-could-simplify',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 6,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 6 },
    view: {},
  },
} as const

const USAGE = {
  input_tokens: 1,
  output_tokens: 1,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 0,
}

const NOTE = 'The retry class wraps one call; functools.cache does it.'
const INTERACTIVE = { cwd: '/', surface: 'terminal', isInteractive: true } as const

const engine = (on: On, reply: string) => {
  const asked: string[] = []
  const clock = mock.clock(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', (_, e) =>
    e.tool === 'Bash' && e.command === 'ls'
      ? { result: {}, isReadOnly: true }
      : { result: {} },
  )
  on('model.fork', (_, e) => {
    asked.push(e.prompt)

    return { value: { isAnswered: true, text: reply, usage: USAGE } }
  })

  return { asked, reviewed: clock.settle }
}

const finish = ($: Engine, turnId: string) =>
  $.turn.complete({
    answer: 'Done.',
    durationMs: 1,
    isAborted: false,
    turnId,
    reason: 'answer',
  })

const editingTurn = async ($: Engine, turnId: string) => {
  await $.turn.start({ text: 'do it', turnId })
  await $.tool.call({
    tool: 'Edit',
    file_path: '/a.py',
    old_string: 'a',
    new_string: 'b',
  })
  await finish($, turnId)
}

const drawnNote = async ($: Engine) => {
  const band = await $.ui.mount(BAND)
  const row = await band.find({ type: 'Text', text: /retry class/ })
  const button = await band.find({ type: 'Button' })
  await band.unmount()

  return { text: row?.text, hasButtons: button !== undefined }
}

test('a turn that edited files gets its note above the prompt', async ($, on) => {
  const { asked, reviewed } = engine(on, NOTE)
  await $.session.start(INTERACTIVE)
  await editingTurn($, 't1')
  await reviewed()

  expect((await drawnNote($)).text).toContain(NOTE)
  expect(asked).toHaveLength(1)
})

test('a turn that changed nothing asks nothing', async ($, on) => {
  const { asked, reviewed } = engine(on, NOTE)
  await $.session.start(INTERACTIVE)
  await $.turn.start({ text: 'look', turnId: 't1' })
  await $.tool.call({ tool: 'Read', file_path: '/a.py' })
  await finish($, 't1')
  await reviewed()

  expect(asked).toHaveLength(0)
  expect((await drawnNote($)).hasButtons).toBe(false)
})

test('a Bash command that may write counts as a change', async ($, on) => {
  const { asked, reviewed } = engine(on, NOTE)
  await $.session.start(INTERACTIVE)
  await $.turn.start({ text: 'do it', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: "sed -i '' s/a/b/ a.py" })
  await finish($, 't1')
  await reviewed()

  expect(asked).toHaveLength(1)
})

test('a Bash command the engine held read-only asks nothing', async ($, on) => {
  const { asked, reviewed } = engine(on, NOTE)
  await $.session.start(INTERACTIVE)
  await $.turn.start({ text: 'look', turnId: 't1' })
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await finish($, 't1')
  await reviewed()

  expect(asked).toHaveLength(0)
})

test('a refused edit asks nothing', async ($, on) => {
  on('tool.call', { tool: 'Edit' }, () => ({ deny: 'not here' }))
  const { asked, reviewed } = engine(on, NOTE)
  await $.session.start(INTERACTIVE)
  await editingTurn($, 't1')
  await reviewed()

  expect(asked).toHaveLength(0)
})

test('a headless run asks nothing', async ($, on) => {
  const { asked, reviewed } = engine(on, NOTE)
  await $.session.start({ cwd: '/', surface: null, isInteractive: false })
  await editingTurn($, 't1')
  await reviewed()

  expect(asked).toHaveLength(0)
})

test('NONE draws no row', async ($, on) => {
  const { asked, reviewed } = engine(on, 'NONE')
  await $.session.start(INTERACTIVE)
  await editingTurn($, 't1')
  await reviewed()

  expect(asked).toHaveLength(1)
  expect((await drawnNote($)).hasButtons).toBe(false)
})

test('the next turn clears the note and is told what was said', async ($, on) => {
  const { asked, reviewed } = engine(on, NOTE)
  await $.session.start(INTERACTIVE)
  await editingTurn($, 't1')
  await reviewed()

  await $.turn.start({ text: 'next', turnId: 't2' })
  expect((await drawnNote($)).hasButtons).toBe(false)

  await $.tool.call({ tool: 'Write', file_path: '/b.py', content: 'x = 1\n' })
  await finish($, 't2')
  await reviewed()

  expect(asked).toHaveLength(2)
  expect(asked[0]).not.toContain(NOTE)
  expect(asked[1]).toContain(NOTE)
})

test('a review that answers after the next turn began is dropped', async ($, on) => {
  const { reviewed } = engine(on, NOTE)
  await $.session.start(INTERACTIVE)
  await editingTurn($, 't1')
  await $.turn.start({ text: 'next', turnId: 't2' })
  await reviewed()

  expect((await drawnNote($)).hasButtons).toBe(false)
})

test('Tell Claude puts the note in the prompt box', async ($, on) => {
  const { reviewed } = engine(on, NOTE)
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push(e.text)

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  await $.session.start(INTERACTIVE)
  await editingTurn($, 't1')
  await reviewed()

  const band = await $.ui.mount(BAND)
  await band.press({ key: 'tell' })

  expect(filled).toEqual([
    `A side reviewer wrote this about the last turn:\n> ${NOTE}\n\n`,
  ])
  expect(await band.find({ type: 'Button' })).toBeUndefined()
  await band.unmount()
})

test('every line of a note is quoted', async ($, on) => {
  const { reviewed } = engine(on, 'The cache is unused.\nDrop cache.py.')
  const filled: string[] = []
  on('prompt.fill', (_, e) => {
    filled.push(e.text)

    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  await $.session.start(INTERACTIVE)
  await editingTurn($, 't1')
  await reviewed()

  const band = await $.ui.mount(BAND)
  await band.press({ key: 'tell' })

  expect(filled).toEqual([
    'A side reviewer wrote this about the last turn:\n> The cache is unused.\n> Drop cache.py.\n\n',
  ])
  await band.unmount()
})
