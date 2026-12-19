import type { ComponentProps } from 'react'
import { NativeChatCodeBlock } from '../markdown/code/NativeChatCodeBlock'
import { NativeChatMarkdown } from '../markdown/NativeChatMarkdown'
import { withoutServerCitationMarkersInMarkdown } from '../../../../../shared/markdown/server-citation-markers'

type QuestionTextProps = Pick<
  ComponentProps<typeof NativeChatMarkdown>,
  'content' | 'className' | 'renderImages'
>

export function NativeChatQuestionText({ ...props }: QuestionTextProps): React.JSX.Element {
  return (
    <NativeChatMarkdown
      {...props}
      content={withoutServerCitationMarkersInMarkdown(props.content)}
      variant="document"
      renderCodeBlock={NativeChatCodeBlock}
      linkifyFilePaths
    />
  )
}
