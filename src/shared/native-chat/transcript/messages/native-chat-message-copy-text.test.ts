import { expect, it } from 'vitest'
import { nativeChatMessageCopyText } from './native-chat-message-copy-text'

const marker = '\u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'

it('preserves a human-authored message exactly as written', () => {
  const text = `Explain ${marker} literally`
  expect(nativeChatMessageCopyText({ role: 'user', blocks: [{ type: 'text', text }] })).toBe(text)
})

it('removes server citation markers from an assistant message', () => {
  expect(
    nativeChatMessageCopyText({
      role: 'assistant',
      blocks: [{ type: 'text', text: `Done. ${marker}` }]
    })
  ).toBe('Done. ')
})
