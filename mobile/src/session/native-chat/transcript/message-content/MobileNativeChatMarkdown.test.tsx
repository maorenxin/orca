import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('../../../../components/markdown/MobileMarkdown', () => ({
  MobileMarkdown: (props: Record<string, unknown>) => createElement('MobileMarkdown', props)
}))
vi.mock('../../links/mobile-native-chat-open-file-context', () => ({
  useMobileNativeChatOpenFile: () => undefined
}))

import { MobileNativeChatMarkdown } from './MobileNativeChatMarkdown'

let renderer: ReactTestRenderer | null = null
afterEach(() => {
  act(() => renderer?.unmount())
  renderer = null
})

function renderedContent(props: { content: string; sanitizeServerCitations?: boolean }): unknown {
  act(() => {
    renderer = create(createElement(MobileNativeChatMarkdown, props))
  })
  return renderer!.root.findByType('MobileMarkdown' as never).props.content
}

it('drops server citation markers from agent chat markdown when enabled', () => {
  const marker = '\u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'
  expect(
    renderedContent({ content: `官方迁移文档确认。 ${marker}`, sanitizeServerCitations: true })
  ).toBe('官方迁移文档确认。 ')
})

it('preserves human-authored chat text by default', () => {
  const marker = '\u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'
  const content = `Explain ${marker} literally`
  expect(renderedContent({ content })).toBe(content)
})
