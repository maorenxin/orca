import { expect, it } from 'vitest'
import { codexMessageBlocks, codexStreamingMessageBody } from './codex-structured-item-translation'

const marker = '\u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'

it('removes server citation markers from Codex assistant messages and streaming snapshots', () => {
  const answer = `Done. ${marker}`
  expect(codexMessageBlocks({ type: 'agentMessage', id: 'm1', text: answer })).toEqual([
    { type: 'text', text: 'Done. ' }
  ])
  expect(codexStreamingMessageBody(answer)).toEqual({
    kind: 'message',
    role: 'assistant',
    blocks: [{ type: 'text', text: 'Done. ' }]
  })
})

it('keeps literal markers in user messages', () => {
  const message = `Explain ${marker}`
  expect(codexMessageBlocks({ type: 'userMessage', id: 'u1', text: message })).toEqual([
    { type: 'text', text: message }
  ])
})
