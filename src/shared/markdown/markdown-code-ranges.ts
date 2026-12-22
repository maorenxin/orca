import type { Nodes, Root } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

const MASK_CHAR = '\uE000'
const INLINE_PARENTS = new Set([
  'paragraph',
  'heading',
  'link',
  'linkReference',
  'strong',
  'emphasis',
  'delete',
  'tableCell',
  'footnoteReference'
])
const HTML_CODE_OPEN = /^<(pre|code|script|style|textarea)(?=[\s>])/i
const HTML_CODE_CLOSE = /^<\/(pre|code|script|style|textarea)\s*>$/i
const markdown = unified().use(remarkParse).use(remarkGfm, { singleTilde: false })

export function parseMarkdownAst(source: string): Root {
  return markdown.parse(source)
}

type CodeRange = readonly [number, number]

function mergeRanges(ranges: readonly CodeRange[]): CodeRange[] {
  const sorted = [...ranges].sort((left, right) => left[0] - right[0])
  const merged: [number, number][] = []
  for (const [start, end] of sorted) {
    const previous = merged.at(-1)
    if (previous && start <= previous[1]) {
      previous[1] = Math.max(previous[1], end)
    } else {
      merged.push([start, end])
    }
  }
  return merged
}

function collectCodeRanges(
  node: Nodes,
  parentType: Nodes['type'] | null,
  markdownLength: number,
  ranges: CodeRange[]
): void {
  const start = node.position?.start.offset
  const end = node.position?.end.offset
  if (
    (node.type === 'code' || node.type === 'inlineCode') &&
    start !== undefined &&
    end !== undefined
  ) {
    ranges.push([start, end])
    return
  }
  if (
    node.type === 'html' &&
    parentType !== null &&
    !INLINE_PARENTS.has(parentType) &&
    start !== undefined &&
    end !== undefined
  ) {
    ranges.push([start, end])
    return
  }
  if (!('children' in node)) {
    return
  }
  let openHtmlCode: { tag: string; start: number } | null = null
  for (const child of node.children) {
    if (child.type === 'html' && typeof child.value === 'string') {
      const open = child.value.endsWith('/>') ? null : HTML_CODE_OPEN.exec(child.value)
      const close = HTML_CODE_CLOSE.exec(child.value)
      const childStart = child.position?.start.offset
      const childEnd = child.position?.end.offset
      if (open && childStart !== undefined && openHtmlCode === null) {
        openHtmlCode = { tag: open[1].toLowerCase(), start: childStart }
      } else if (
        close &&
        openHtmlCode !== null &&
        close[1].toLowerCase() === openHtmlCode.tag &&
        childEnd !== undefined
      ) {
        ranges.push([openHtmlCode.start, childEnd])
        openHtmlCode = null
      }
    }
    collectCodeRanges(child, node.type, markdownLength, ranges)
  }
  if (openHtmlCode !== null) {
    ranges.push([openHtmlCode.start, end ?? markdownLength])
  }
}

/** Same-length Markdown with block, inline, and HTML code spans masked as U+E000. */
export function maskMarkdownCode(source: string): string {
  const tree = parseMarkdownAst(source)
  const ranges: CodeRange[] = []
  collectCodeRanges(tree, null, source.length, ranges)
  if (ranges.length === 0) {
    return source
  }
  const merged = mergeRanges(ranges)
  let output = ''
  let cursor = 0
  for (const [start, end] of merged) {
    if (start > cursor) {
      output += source.slice(cursor, start)
    }
    output += source.slice(start, end).replace(/[^\r\n]/g, MASK_CHAR)
    cursor = end
  }
  return output + source.slice(cursor)
}
