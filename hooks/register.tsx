import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const note = atom({ plugin: 'you-could-simplify', key: 'note' } as const, null)
const told = atom({ plugin: 'you-could-simplify', key: 'told' } as const, [])

const QUESTION = `This message comes from the "you could simplify" reviewer, not from the user. Stop working on the task: you have no tools here, and your reply is not added to the conversation. It is shown to the user as a short note above their prompt, or dropped.

Review the work of the turn that just ended the way a senior engineer who has been burned by over-engineering would review a colleague's diff. Do not defend it. One question: is what was built, or what the turn committed to building, materially more complex than the user's request needs?

Look for, in this order:
1. Things that need not exist: features, options, configuration, layers, files, fallbacks or compatibility paths that nobody asked for.
2. Reinvention: hand-written code where the standard library, the platform, the framework already in use or an installed dependency does the job; a new dependency for what a few lines do.
3. Speculative structure: an abstraction with one implementation, generality for cases that do not exist, caching, state, concurrency or indirection with no demonstrated need.
4. A fundamentally simpler route to the same result.

The bar is high, and most turns deserve no note. Speak up only when acting on it would remove something a maintainer would notice: a file, a class or module, a dependency, a mechanism, a concept. Stay silent about line-level tightening, style, naming, shorter spellings of the same logic, and anything a careful reviewer would call a nit. Never suggest removing what the user explicitly asked for, validation at a trust boundary, error handling that prevents data loss, security or accessibility measures, or tests.

Reply with exactly NONE, or with one note of at most two plain sentences, written to the user in the language they write in. Name the specific thing that is more complex than needed and the specific simpler alternative (the function, feature or approach by name). No preamble, no formatting, no hedging, no praise.`

const MAY_WRITE = ['Edit', 'Write', 'NotebookEdit', 'Bash'] as const
const NOTE_LIMIT = 500
const TOLD_KEPT = 20

const quoted = (text: string) =>
  `A side reviewer wrote this about the last turn:\n${text
    .split('\n')
    .map(line => `> ${line}`)
    .join('\n')}\n\n`

const ask = async ($: EngineInterface, signal: AbortSignal) => {
  const earlier = await read($, told)
  const prompt =
    earlier.length === 0
      ? QUESTION
      : `${QUESTION}\n\nThe user has already been told the following in this session; do not repeat any of it:\n${earlier.map(one => `- ${one}`).join('\n')}`
  const reply = await $.model.fork({ prompt }, { signal })

  if (signal.aborted) {
    return
  }

  if (!reply.isAnswered) {
    $.ui.log(`you-could-simplify: no review (${reply.reason})`, { to: 'debug' })

    return
  }

  const text = reply.text.trim().slice(0, NOTE_LIMIT)

  if (text === '' || /^none\b/i.test(text)) {
    return
  }

  await update($, told, list => [...list, text].slice(-TOLD_KEPT))
  await update($, note, () => text)
}

export const register: Register = on => {
  let isInteractive = false
  let mayHaveChangedFiles = false
  let review = new AbortController()

  on('session.start', ($, e, next) => {
    isInteractive = e.isInteractive

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId !== undefined) {
      return next(e)
    }

    review.abort()
    mayHaveChangedFiles = false
    await update($, note, () => null)

    return next(e)
  })

  on('tool.call', { tool: MAY_WRITE }, async ($, e, next) => {
    const ran = await next(e)

    if (ran.deny === undefined && ran.isReadOnly !== true) {
      mayHaveChangedFiles = true
    }

    return ran
  })

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    const isWorthAsking =
      e.agentId === undefined &&
      e.reason === 'answer' &&
      isInteractive &&
      mayHaveChangedFiles

    if (isWorthAsking) {
      review = new AbortController()
      ask($, review.signal).catch(error =>
        $.ui.log(`you-could-simplify: ${String(error)}`, { to: 'debug' }),
      )
    }

    return done
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const text = await read($, note)

    if (text === null || e.props.hasSurvey) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box flexDirection="column">
        <Text>
          <Text bold color="warning">
            You could simplify
          </Text>{' '}
          {text}
        </Text>
        <Box gap="sm">
          <Button
            key="tell"
            label="Tell Claude"
            hotkey="t"
            onPress={async () => {
              const { isFilled } = await $.prompt.fill({
                text: quoted(text),
                mode: 'append',
              })

              if (isFilled) {
                await update($, note, () => null)
              }
            }}
          />
          <Button
            key="dismiss"
            label="Dismiss"
            hotkey="d"
            role="dismiss"
            onPress={() => update($, note, () => null)}
          />
        </Box>
      </Box>
    )
  })
}
