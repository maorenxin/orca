import {
  createMarkdownCodeSpanScanner,
  skipMarkdownBacktickRun
} from './markdown-code-span-scanner'
import { forEachMarkdownLine, getMarkdownFenceRanges } from './markdown-fence-scanner'

const SERVER_CITATION_START = '\u{e200}'
const SERVER_CITATION_SEPARATOR = '\u{e202}'
const SERVER_CITATION_PREFIX = `${SERVER_CITATION_START}cite${SERVER_CITATION_SEPARATOR}`
const CITATION_REFERENCE_LIST = /^[A-Za-z0-9_-]+(?:\u{e202}[A-Za-z0-9_-]+)*$/u

type CitationMarkerMatch = { end: number }

function isCitationReferenceCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code === 45
  )
}

/** Match OpenAI's server-side citation marker without letting a malformed marker swallow later prose. */
function serverCitationMarkerAt(text: string, start: number): CitationMarkerMatch | null {
  if (text.length - start < SERVER_CITATION_PREFIX.length) {
    return SERVER_CITATION_PREFIX.startsWith(text.slice(start)) ? { end: text.length } : null
  }
  if (!text.startsWith(SERVER_CITATION_PREFIX, start)) {
    return null
  }
  const bodyStart = start + SERVER_CITATION_PREFIX.length
  const close = text.indexOf('\u{e201}', bodyStart)
  const lineEnd = text.indexOf('\n', bodyStart)
  const nextStart = text.indexOf(SERVER_CITATION_START, bodyStart)
  const boundary = [lineEnd, nextStart]
    .filter((offset) => offset !== -1)
    .reduce((left, right) => Math.min(left, right), text.length)
  if (
    close !== -1 &&
    close < boundary &&
    CITATION_REFERENCE_LIST.test(text.slice(bodyStart, close))
  ) {
    return { end: close + 1 }
  }
  let index = bodyStart
  let end = bodyStart
  while (index < text.length) {
    const code = text.charCodeAt(index)
    if (code === 0xe202) {
      index += 1
      end = index
      continue
    }
    if (!isCitationReferenceCode(code)) {
      break
    }
    while (index < text.length && isCitationReferenceCode(text.charCodeAt(index))) {
      index += 1
    }
    end = index
  }
  return { end }
}

type CodeRange = readonly [number, number]
type BlockquoteFence = { depth: number; marker: string; length: number; start: number }

function splitBlockquotePrefix(line: string): { depth: number; rest: string } {
  let rest = line
  let depth = 0
  for (;;) {
    const match = /^ {0,3}>[ \t]?/.exec(rest)
    if (!match) {
      return { depth, rest }
    }
    depth += 1
    rest = rest.slice(match[0].length)
  }
}

function blockquoteFenceRanges(
  markdown: string,
  topLevelFences: readonly CodeRange[]
): CodeRange[] {
  const ranges: CodeRange[] = []
  const state: { active: BlockquoteFence | null } = { active: null }
  let fenceIndex = 0
  forEachMarkdownLine(markdown, (lineStart, lineEnd, nextLineStart) => {
    while (fenceIndex < topLevelFences.length && lineStart >= topLevelFences[fenceIndex][1]) {
      fenceIndex += 1
    }
    if (fenceIndex < topLevelFences.length && lineStart >= topLevelFences[fenceIndex][0]) {
      return
    }
    const { depth, rest } = splitBlockquotePrefix(markdown.slice(lineStart, lineEnd))
    const active = state.active
    if (active) {
      if (depth < active.depth) {
        ranges.push([active.start, lineStart])
        state.active = null
      } else if (depth === active.depth) {
        const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(rest)
        if (close && close[1][0] === active.marker && close[1].length >= active.length) {
          ranges.push([active.start, nextLineStart])
          state.active = null
        }
      }
      return
    }
    if (depth === 0) {
      return
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(rest)
    if (open && !(open[1][0] === '`' && rest.slice(open[0].length).includes('`'))) {
      state.active = { depth, marker: open[1][0], length: open[1].length, start: lineStart }
    }
  })
  if (state.active) {
    ranges.push([state.active.start, markdown.length])
  }
  return ranges
}

function mergeCodeRanges(ranges: CodeRange[]): CodeRange[] {
  ranges.sort((left, right) => left[0] - right[0])
  const merged: [number, number][] = []
  for (const [start, end] of ranges) {
    const previous = merged.at(-1)
    if (previous && start <= previous[1]) {
      previous[1] = Math.max(previous[1], end)
    } else {
      merged.push([start, end])
    }
  }
  return merged
}

function leadingMarkdownIndent(line: string): { columns: number; index: number } {
  let columns = 0
  let index = 0
  while (index < line.length) {
    const code = line.charCodeAt(index)
    if (code === 32) {
      columns += 1
      index += 1
    } else if (code === 9) {
      columns += 4 - (columns % 4)
      index += 1
    } else {
      break
    }
  }
  return { columns, index }
}

function markdownListContentIndent(line: string): number | null {
  const { columns, index } = leadingMarkdownIndent(line)
  const marker = /^(?:([-+*])|(\d{1,9})([.)]))(?:([ \t]+)|$)/.exec(line.slice(index))
  if (!marker) {
    return null
  }
  const markerColumns = marker[1] ? 1 : marker[2].length + 1
  let spacing = 0
  let column = columns + markerColumns
  for (const character of marker[4] ?? '') {
    if (character === ' ') {
      spacing += 1
      column += 1
    } else {
      const nextStop = column + (4 - (column % 4))
      spacing += nextStop - column
      column = nextStop
    }
  }
  return columns + markerColumns + (spacing > 0 && spacing <= 4 ? spacing : 1)
}

/** Ranges whose Markdown renders as code, including blockquote/list-adjacent fences and indented code. */
function markdownCodeRanges(markdown: string): CodeRange[] {
  const topLevelFences = getMarkdownFenceRanges(markdown)
  const fenced = mergeCodeRanges([
    ...topLevelFences,
    ...blockquoteFenceRanges(markdown, topLevelFences)
  ])
  const indented: CodeRange[] = []
  const listContentIndentsByQuoteDepth = new Map<number, number[]>()
  let rangeIndex = 0
  let previousQuoteDepth = 0
  let previousWasBlank = true
  let inIndentedCode = false
  forEachMarkdownLine(markdown, (lineStart, lineEnd, nextLineStart) => {
    while (rangeIndex < fenced.length && lineStart >= fenced[rangeIndex][1]) {
      rangeIndex += 1
    }
    if (rangeIndex < fenced.length && lineStart >= fenced[rangeIndex][0]) {
      previousWasBlank = true
      inIndentedCode = false
      return
    }
    const { depth: quoteDepth, rest } = splitBlockquotePrefix(markdown.slice(lineStart, lineEnd))
    for (const depth of listContentIndentsByQuoteDepth.keys()) {
      if (depth > quoteDepth) {
        listContentIndentsByQuoteDepth.delete(depth)
      }
    }
    let listContentIndents = listContentIndentsByQuoteDepth.get(quoteDepth)
    if (!listContentIndents) {
      listContentIndents = []
      listContentIndentsByQuoteDepth.set(quoteDepth, listContentIndents)
    }
    if (quoteDepth !== previousQuoteDepth) {
      previousWasBlank = true
      inIndentedCode = false
    }
    previousQuoteDepth = quoteDepth
    if (rest.trim().length === 0) {
      previousWasBlank = true
      return
    }
    const indent = leadingMarkdownIndent(rest)
    while (indent.columns < (listContentIndents.at(-1) ?? -1)) {
      listContentIndents.pop()
    }
    const listContentIndent = markdownListContentIndent(rest)
    if (listContentIndent !== null && indent.columns <= (listContentIndents.at(-1) ?? 0) + 3) {
      listContentIndents.push(listContentIndent)
    }
    const contentIndent = listContentIndents.at(-1) ?? 0
    if (indent.columns - contentIndent >= 4 && (inIndentedCode || previousWasBlank)) {
      indented.push([lineStart, nextLineStart])
      inIndentedCode = true
      previousWasBlank = false
      return
    }
    inIndentedCode = false
    previousWasBlank = false
  })
  return mergeCodeRanges([...fenced, ...indented])
}

/** Drop OpenAI server citation markers, whose search-result references only exist on OpenAI's backend. */
export function withoutServerCitationMarkers(text: string): string {
  if (!text.includes(SERVER_CITATION_START)) {
    return text
  }
  let result = ''
  let keptUntil = 0
  let searchFrom = 0
  while (searchFrom < text.length) {
    const start = text.indexOf(SERVER_CITATION_START, searchFrom)
    if (start === -1) {
      break
    }
    const marker = serverCitationMarkerAt(text, start)
    if (marker === null) {
      searchFrom = start + 1
      continue
    }
    result += text.slice(keptUntil, start)
    keptUntil = marker.end
    searchFrom = marker.end
  }
  return keptUntil === text.length ? result : result + text.slice(keptUntil)
}

/** The same removal for Markdown, keeping fenced and inline code examples verbatim. */
export function withoutServerCitationMarkersInMarkdown(markdown: string): string {
  if (!markdown.includes(SERVER_CITATION_START)) {
    return markdown
  }
  const codeRanges = markdownCodeRanges(markdown)
  const codeSpans = createMarkdownCodeSpanScanner(markdown)
  let result = ''
  let keptUntil = 0
  let rangeIndex = 0
  let index = 0
  while (index < markdown.length) {
    while (rangeIndex < codeRanges.length && index >= codeRanges[rangeIndex][1]) {
      rangeIndex += 1
    }
    const range = codeRanges[rangeIndex]
    if (range && index >= range[0]) {
      index = range[1]
      rangeIndex += 1
      continue
    }
    if (markdown[index] === '`') {
      const codeEnd = codeSpans.findSpanEnd(index)
      index = codeEnd === null ? skipMarkdownBacktickRun(markdown, index) : codeEnd
      continue
    }
    if (markdown.charCodeAt(index) !== 0xe200) {
      index += 1
      continue
    }
    const marker = serverCitationMarkerAt(markdown, index)
    if (marker === null) {
      index += 1
      continue
    }
    result += markdown.slice(keptUntil, index)
    index = marker.end
    keptUntil = index
  }
  return keptUntil === markdown.length ? result : result + markdown.slice(keptUntil)
}
