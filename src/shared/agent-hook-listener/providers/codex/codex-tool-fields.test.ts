import { expect, it } from 'vitest'
import { extractCodexToolFields } from './codex-tool-fields'

it('drops server citation markers from the Codex Stop preview', () => {
  const marker = '\u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'
  expect(extractCodexToolFields('Stop', { last_assistant_message: `Done. ${marker}` })).toEqual({
    lastAssistantMessage: 'Done. '
  })
})
