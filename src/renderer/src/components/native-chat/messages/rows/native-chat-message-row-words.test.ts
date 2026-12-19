import { expect, it } from 'vitest'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { nativeChatAgentRowWords } from './native-chat-message-row-words'

const marker = '\u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'

it('cleans assistant row words so render, copy and reply omit server citation markers', () => {
  const message: NativeChatMessage = {
    id: 'm1',
    role: 'assistant',
    blocks: [{ type: 'text', text: `Done. ${marker}` }],
    timestamp: null,
    source: 'transcript'
  }
  expect(nativeChatAgentRowWords(message)).toBe('Done. ')
})
