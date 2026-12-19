import type { ComponentProps } from 'react'
import { MobileMarkdown } from '../../../../components/markdown/MobileMarkdown'
import { useMobileNativeChatOpenFile } from '../../links/mobile-native-chat-open-file-context'
import { withoutServerCitationMarkersInMarkdown } from '../../../../../../src/shared/markdown/server-citation-markers'

/** Chat markdown: generic markdown with the chat's file opener, so file paths in any chat text open,
 *  and desktop chat's math delimiters. */
export function MobileNativeChatMarkdown({
  content,
  sanitizeServerCitations = false,
  ...props
}: Omit<ComponentProps<typeof MobileMarkdown>, 'onOpenFile' | 'chatMath'> & {
  /** Agent prose drops provider-only server citation markers before parsing; user text opts out. */
  sanitizeServerCitations?: boolean
}): React.JSX.Element {
  return (
    <MobileMarkdown
      {...props}
      content={
        sanitizeServerCitations && content !== undefined
          ? withoutServerCitationMarkersInMarkdown(content)
          : content
      }
      chatMath
      onOpenFile={useMobileNativeChatOpenFile()}
    />
  )
}
