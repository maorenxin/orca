import type { Link, Nodes } from 'mdast'
import { isRuntimePathAbsolute } from '../file-access/cross-platform-path'
import { routeNativeChatHref } from '../native-chat/file-access/native-chat-href-routing'
import { isRasterImagePath } from '../file-preview/file-preview-kind'
import { maskMarkdownCode, parseMarkdownAst } from './markdown-code-ranges'

const LOCAL_DESTINATION_PREFIX =
  /^(?:\/(?!\/)|~[\\/]|\.{1,2}[\\/]|[A-Za-z]:[\\/]|file:\/{1,3}|sandbox:\/)/i
const NETWORK_PATH_PREFIX = /^[\\/]{2}/

function isEscaped(text: string, index: number): boolean {
  let backslashes = 0
  for (let i = index - 1; i >= 0 && text.charCodeAt(i) === 92; i -= 1) {
    backslashes += 1
  }
  return backslashes % 2 === 1
}

function hasLinkLabelEndingAt(text: string, closeBracket: number): boolean {
  let depth = 0
  for (let i = closeBracket - 1; i >= 0; i -= 1) {
    const code = text.charCodeAt(i)
    if (code === 10 || code === 13) {
      return false
    }
    if (isEscaped(text, i)) {
      continue
    }
    if (code === 93) {
      depth += 1
    } else if (code === 91) {
      if (depth === 0) {
        return true
      }
      depth -= 1
    }
  }
  return false
}

function isLocalLinkDestination(destination: string): boolean {
  return destination.length > 0 && LOCAL_DESTINATION_PREFIX.test(destination)
}

function lineEndFrom(text: string, start: number): number {
  for (let i = start; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code === 10 || code === 13) {
      return i
    }
  }
  return text.length
}

function hasValidTitleClose(text: string, afterAngle: number, limit: number): boolean {
  let index = afterAngle + 1
  while (index < limit && (text.charCodeAt(index) === 32 || text.charCodeAt(index) === 9)) {
    index += 1
  }
  if (index >= limit) {
    return false
  }
  const code = text.charCodeAt(index)
  if (code === 41) {
    return true
  }
  if (code === 34 || code === 39) {
    const quote = code
    index += 1
    let closed = false
    while (index < limit) {
      const current = text.charCodeAt(index)
      if (current === 92) {
        index += 2
        continue
      }
      index += 1
      if (current === quote) {
        closed = true
        break
      }
    }
    if (!closed) {
      return false
    }
  } else if (code === 40) {
    index += 1
    let depth = 1
    while (index < limit && depth > 0) {
      const current = text.charCodeAt(index)
      if (current === 92) {
        index += 2
        continue
      }
      if (current === 40) {
        depth += 1
      } else if (current === 41) {
        depth -= 1
      }
      index += 1
    }
    if (depth !== 0) {
      return false
    }
  } else {
    return false
  }
  while (index < limit && (text.charCodeAt(index) === 32 || text.charCodeAt(index) === 9)) {
    index += 1
  }
  return index < limit && text.charCodeAt(index) === 41
}

function hasValidAngleClose(text: string, start: number, limit: number): boolean {
  for (let i = start; i < limit; i += 1) {
    if (text.charCodeAt(i) === 62 && hasValidTitleClose(text, i, limit)) {
      return true
    }
  }
  return false
}

const FILE_LIKE_DESTINATION_SUFFIX = /(?:\.[A-Za-z0-9]{1,12})(?::\d+(?::\d+)?)?(?:[?#][^\s()]*)?$/

function preferLaterFileClose(text: string, start: number, close: number, limit: number): boolean {
  for (
    let next = text.indexOf(')', close + 1);
    next !== -1 && next < limit;
    next = text.indexOf(')', next + 1)
  ) {
    const destination = text.slice(start, next)
    const tail = text.slice(close + 1, next)
    if (
      isLocalLinkDestination(destination) &&
      FILE_LIKE_DESTINATION_SUFFIX.test(destination) &&
      !/[()<>]/.test(tail) &&
      !tail.includes('[') &&
      !tail.includes(']')
    ) {
      return true
    }
  }
  return false
}

/** Index of the `)` closing an unclosed local `](<path)` destination, or -1 when nothing should change. */
function unclosedLocalDestinationClose(text: string, start: number): number {
  let limit = lineEndFrom(text, start)
  const nextAngle = text.indexOf('<', start)
  if (nextAngle !== -1 && nextAngle < limit) {
    limit = nextAngle
  }
  if (hasValidAngleClose(text, start, limit)) {
    return -1
  }
  let parenDepth = 0
  for (let i = start; i < limit; i += 1) {
    const code = text.charCodeAt(i)
    if (code === 40) {
      parenDepth += 1
      continue
    }
    if (code !== 41) {
      continue
    }
    if (parenDepth > 0) {
      parenDepth -= 1
      if (parenDepth === 0) {
        if (text.charCodeAt(i + 1) === 41 || preferLaterFileClose(text, start, i, limit)) {
          continue
        }
        return isLocalLinkDestination(text.slice(start, i)) ? i : -1
      }
      continue
    }
    if (preferLaterFileClose(text, start, i, limit)) {
      continue
    }
    return isLocalLinkDestination(text.slice(start, i)) ? i : -1
  }
  return -1
}

/** Repairs Codex's occasional `[label](</local/path)` typo (missing `>`) outside code. */
export function repairUnclosedLocalLinkDestinations(markdown: string): string {
  if (!markdown.includes('](<')) {
    return markdown
  }
  const masked = maskMarkdownCode(markdown)
  const insertions: number[] = []
  for (let searchFrom = 0; ;) {
    const closeBracket = masked.indexOf('](<', searchFrom)
    if (closeBracket === -1) {
      break
    }
    searchFrom = closeBracket + 1
    if (isEscaped(masked, closeBracket) || !hasLinkLabelEndingAt(masked, closeBracket)) {
      continue
    }
    const close = unclosedLocalDestinationClose(masked, closeBracket + 3)
    if (close !== -1) {
      insertions.push(close)
      searchFrom = close + 1
    }
  }
  if (insertions.length === 0) {
    return markdown
  }
  let output = ''
  let cursor = 0
  for (const insertion of insertions) {
    output += `${markdown.slice(cursor, insertion)}>`
    cursor = insertion
  }
  return output + markdown.slice(cursor)
}

function isLocalRasterImageDestination(destination: string): boolean {
  if (NETWORK_PATH_PREFIX.test(destination)) {
    return false
  }
  const route = routeNativeChatHref(destination)
  return (
    route.kind === 'file' &&
    !NETWORK_PATH_PREFIX.test(route.pathText) &&
    isRuntimePathAbsolute(route.pathText) &&
    isRasterImagePath(route.pathText)
  )
}

function standaloneLinkInParagraph(node: Nodes): Link | null {
  if (node.type !== 'paragraph') {
    return null
  }
  let link: Link | null = null
  for (const child of node.children) {
    if (child.type === 'text' && child.value.trim() === '') {
      continue
    }
    if (child.type !== 'link' || link !== null) {
      return null
    }
    link = child
  }
  return link
}

function linkLabelSource(link: Link, source: string): string | null {
  const first = link.children[0]
  const last = link.children.at(-1)
  const start = first?.position?.start.offset
  const end = last?.position?.end.offset
  if (
    start === undefined ||
    end === undefined ||
    link.children.some((child) => child.type === 'image')
  ) {
    return null
  }
  return source.slice(start, end)
}

function collectStandaloneImageReplacements(
  node: Nodes,
  source: string,
  replacements: { start: number; end: number; text: string }[]
): void {
  const link = standaloneLinkInParagraph(node)
  if (link) {
    const start = link.position?.start.offset
    const end = link.position?.end.offset
    const label = linkLabelSource(link, source)
    if (
      start !== undefined &&
      end !== undefined &&
      label !== null &&
      !/[<>\r\n]/.test(link.url) &&
      isLocalRasterImageDestination(link.url)
    ) {
      replacements.push({ start, end, text: `![${label}](<${link.url}>)` })
    }
  }
  if ('children' in node) {
    for (const child of node.children) {
      collectStandaloneImageReplacements(child, source, replacements)
    }
  }
}

/** Embeds a standalone local image link so desktop and mobile draw it. */
export function embedStandaloneLocalImageLinks(markdown: string): string {
  if (!markdown.includes('](')) {
    return markdown
  }
  const replacements: { start: number; end: number; text: string }[] = []
  collectStandaloneImageReplacements(parseMarkdownAst(markdown), markdown, replacements)
  if (replacements.length === 0) {
    return markdown
  }
  replacements.sort((left, right) => left.start - right.start)
  let output = ''
  let cursor = 0
  for (const replacement of replacements) {
    if (replacement.start < cursor) {
      continue
    }
    output += markdown.slice(cursor, replacement.start) + replacement.text
    cursor = replacement.end
  }
  return output + markdown.slice(cursor)
}

/** Normalizes final Codex assistant Markdown; streaming waits for the complete link. */
export function normalizeCodexLocalLinks(markdown: string, streaming = false): string {
  if (streaming || !markdown.includes('](')) {
    return markdown
  }
  return embedStandaloneLocalImageLinks(repairUnclosedLocalLinkDestinations(markdown))
}
