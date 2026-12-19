import { describe, expect, it } from 'vitest'
import {
  withoutServerCitationMarkers,
  withoutServerCitationMarkersInMarkdown
} from './server-citation-markers'

const CAPTURED_CITATIONS =
  '官方迁移文档确认 Data API v1 已于 2026 年 11 月 2 日退役。 \u{e200}cite\u{e202}turn742765search6\u{e202}turn742765search1\u{e201}'

const MIXED_ANSWER =
  'Latest Deno version: **2.8.1**. \u{e200}cite\u{e202}turn0search0\u{e201}' +
  'Next: \u{e200}cite\u{e202}turn5view0\u{e201}Deno: **2.9.4** ([github.com](https://github.com/x)).'

describe('withoutServerCitationMarkers', () => {
  it('drops a captured multi-reference citation marker and keeps the prose intact', () => {
    expect(withoutServerCitationMarkers(CAPTURED_CITATIONS)).toBe(
      '官方迁移文档确认 Data API v1 已于 2026 年 11 月 2 日退役。 '
    )
    expect(withoutServerCitationMarkers(MIXED_ANSWER)).toBe(
      'Latest Deno version: **2.8.1**. Next: Deno: **2.9.4** ([github.com](https://github.com/x)).'
    )
  })

  it('withholds a marker split across streamed text chunks', () => {
    expect(withoutServerCitationMarkers('Done. \u{e200}cit')).toBe('Done. ')
    expect(withoutServerCitationMarkers('Done. \u{e200}cite\u{e202}turn0')).toBe('Done. ')
    expect(
      withoutServerCitationMarkers('Done. \u{e200}cite\u{e202}turn0search0\u{e201} Next')
    ).toBe('Done.  Next')
  })

  it('drops an unclosed marker without swallowing following prose or links', () => {
    const link = '[Docs](https://example.com/docs)'
    expect(
      withoutServerCitationMarkers(`Done. \u{e200}cite\u{e202}turn0search0 ${link} and **more**.`)
    ).toBe(`Done.  ${link} and **more**.`)
    expect(withoutServerCitationMarkers(`Done. \u{e200}cite\u{e202}${link}`)).toBe(`Done. ${link}`)
    expect(
      withoutServerCitationMarkersInMarkdown(
        `Done. \u{e200}cite\u{e202}turn0search0\n\n\`\`\`ts\nconst x = 1\n\`\`\`\n\nTail`
      )
    ).toBe('Done. \n\n```ts\nconst x = 1\n```\n\nTail')
  })

  it('does not let a malformed closed marker swallow explicit links or code', () => {
    const link = '[Docs](https://example.com/docs)'
    const text = `Done. \u{e200}cite\u{e202}turn0search0 ${link} and \`literal\` \u{e201} tail`
    expect(withoutServerCitationMarkers(text)).toBe(`Done.  ${link} and \`literal\` \u{e201} tail`)
  })

  it('leaves other private-use directives untouched', () => {
    const visualize = '\u{e200}visualize\u{e202}chart.html\u{e201}'
    expect(withoutServerCitationMarkers(`See ${visualize} now`)).toBe(`See ${visualize} now`)
  })
})

describe('withoutServerCitationMarkersInMarkdown', () => {
  it('removes markers from prose but preserves fenced and inline code verbatim', () => {
    const marker = '\u{e200}cite\u{e202}turn0search0\u{e201}'
    const markdown = `Prose ${marker}\n\n\`\`\`md\n${marker}\n\`\`\`\n\nInline \`${marker}\` and ${marker}`
    expect(withoutServerCitationMarkersInMarkdown(markdown)).toBe(
      `Prose \n\n\`\`\`md\n${marker}\n\`\`\`\n\nInline \`${marker}\` and `
    )
  })

  it('preserves indented and blockquote-fenced code examples', () => {
    const marker = '\u{e200}cite\u{e202}turn0search0\u{e201}'
    const markdown = `    ${marker}\n\n> ~~~\n> ${marker}\n> ~~~\n\nProse ${marker}`
    expect(withoutServerCitationMarkersInMarkdown(markdown)).toBe(
      `    ${marker}\n\n> ~~~\n> ${marker}\n> ~~~\n\nProse `
    )
  })

  it('does not mistake a blockquote-looking line inside a top-level fence for a new fence', () => {
    const marker = '\u{e200}cite\u{e202}turn0search0\u{e201}'
    const markdown = `\`\`\`\n> ~~~\n\`\`\`\n\nProse ${marker}`
    expect(withoutServerCitationMarkersInMarkdown(markdown)).toBe(`\`\`\`\n> ~~~\n\`\`\`\n\nProse `)
  })

  it('cleans a four-space paragraph continuation, which is prose rather than code', () => {
    const marker = '\u{e200}cite\u{e202}turn0search0\u{e201}'
    const markdown = `Paragraph line.\n    ${marker}\n\nTail`
    expect(withoutServerCitationMarkersInMarkdown(markdown)).toBe('Paragraph line.\n    \n\nTail')
  })

  it('uses list content indentation when distinguishing continuation prose from code', () => {
    const marker = '\u{e200}cite\u{e202}turn0search0\u{e201}'
    const prose = `- item\n\n    ${marker}`
    const nestedProse = `- item\n  - nested\n\n      ${marker}`
    const code = `- item\n\n      ${marker}`
    expect(withoutServerCitationMarkersInMarkdown(prose)).toBe('- item\n\n    ')
    expect(withoutServerCitationMarkersInMarkdown(nestedProse)).toBe('- item\n  - nested\n\n      ')
    expect(withoutServerCitationMarkersInMarkdown(code)).toBe(code)
  })

  it('resets list indentation after a blockquote before top-level indented code', () => {
    const marker = '\u{e200}cite\u{e202}turn0search0\u{e201}'
    const markdown = `> - item\n\n    ${marker}`
    expect(withoutServerCitationMarkersInMarkdown(markdown)).toBe(markdown)
  })

  it('restores outer list indentation after a nested blockquote', () => {
    const marker = '\u{e200}cite\u{e202}turn0search0\u{e201}'
    const markdown = `> - outer\n>   > - inner\n>\n>     ${marker}`
    expect(withoutServerCitationMarkersInMarkdown(markdown)).toBe(
      `> - outer\n>   > - inner\n>\n>     `
    )
  })
})
