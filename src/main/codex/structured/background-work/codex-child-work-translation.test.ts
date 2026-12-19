import { expect, it } from 'vitest'
import { codexChildMessageText } from './codex-child-work-translation'

const marker = '\u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'

it('removes server citation markers from subagent final messages', () => {
  expect(
    codexChildMessageText({ type: 'agentMessage', id: 'child-1', text: `Checked it. ${marker}` })
  ).toBe('Checked it. ')
})
