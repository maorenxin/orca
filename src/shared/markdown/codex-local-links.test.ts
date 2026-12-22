import { expect, it } from 'vitest'
import {
  embedStandaloneLocalImageLinks,
  normalizeCodexLocalLinks,
  repairUnclosedLocalLinkDestinations
} from './codex-local-links'

const imagePath = '/Users/mao/code/PolyArb/reports/boxing-depth-cancel-price-20261222.png'

it('repairs Codex angle-bracket destinations that omit the closing >', () => {
  const answer = `## 结论\n\n[Boxing 综合图表](<${imagePath})\n\n正文`
  expect(repairUnclosedLocalLinkDestinations(answer)).toBe(
    `## 结论\n\n[Boxing 综合图表](<${imagePath}>)\n\n正文`
  )
})

it('repairs multiple local links and does not corrupt valid links with parens in their paths', () => {
  const answer = [
    '- [a](</Users/mao/a.ts:30>) 和 [b](</Users/mao/b.ts:14>)，[c](</Users/mao/chart (1).png)',
    '[win](<C:\\Users\\mao\\chart.png)',
    '[draft](</Users/mao/chart (draft.png)',
    '[draft-note](</Users/mao/chart (draft.png) and note',
    '[valid](</Users/mao/chart).png>)',
    '[valid-title](</tmp/a> (title))',
    '[unicode](</Users/mao/图表(1)最终.png)',
    '[spaced](</tmp/chart) final.png)',
    '[query](</tmp/chart).png?raw=1)',
    '[unmatched](</tmp/chart).png)'
  ].join('\n')
  const repaired = repairUnclosedLocalLinkDestinations(answer)
  expect(repaired).toContain('[a](</Users/mao/a.ts:30>) 和 [b](</Users/mao/b.ts:14>)')
  expect(repaired).toContain('[c](</Users/mao/chart (1).png>)')
  expect(repaired).toContain('[win](<C:\\Users\\mao\\chart.png>)')
  expect(repaired).toContain('[draft](</Users/mao/chart (draft.png>)')
  expect(repaired).toContain('[draft-note](</Users/mao/chart (draft.png>) and note')
  expect(repaired).toContain('[valid](</Users/mao/chart).png>)')
  expect(repaired).toContain('[valid-title](</tmp/a> (title))')
  expect(repaired).toContain('[unicode](</Users/mao/图表(1)最终.png>)')
  expect(repaired).toContain('[spaced](</tmp/chart) final.png>)')
  expect(repaired).toContain('[query](</tmp/chart).png?raw=1>)')
  expect(repaired).toContain('[unmatched](</tmp/chart).png>)')
})

it('repairs a malformed link before later links, arrows, or HTML on the same line', () => {
  expect(repairUnclosedLocalLinkDestinations('[a](</tmp/a) and [b](</tmp/b>)')).toBe(
    '[a](</tmp/a>) and [b](</tmp/b>)'
  )
  expect(repairUnclosedLocalLinkDestinations('[a](</tmp/a) -> note')).toBe('[a](</tmp/a>) -> note')
  expect(repairUnclosedLocalLinkDestinations('[a](</tmp/a) <span>note</span>')).toBe(
    '[a](</tmp/a>) <span>note</span>'
  )
  expect(repairUnclosedLocalLinkDestinations('[a](</tmp/a) -> "note"')).toBe(
    '[a](</tmp/a>) -> "note"'
  )
})

it('does not rewrite escaped or non-link prose that merely contains ](<', () => {
  for (const text of ['\\[x](</tmp/a)', 'foo](</tmp/a)', '`[x](</tmp/a)`']) {
    expect(repairUnclosedLocalLinkDestinations(text)).toBe(text)
  }
})

it('leaves every code context verbatim', () => {
  const codeContexts = [
    `\`\`\`md\n[Boxing](<${imagePath})\n\`\`\``,
    `\`\`\`md\n[Boxing](<${imagePath}>)\n\`\`\``,
    `> \`\`\`md\n> [Boxing](<${imagePath})\n> \`\`\``,
    `    [Boxing](<${imagePath})`,
    `\t[Boxing](<${imagePath})`,
    `<pre>\n[Boxing](<${imagePath})\n</pre>`,
    `<code>[Boxing](<${imagePath})</code>`,
    `\`[Boxing](<${imagePath})\``,
    `\`multi\nline [Boxing](<${imagePath})\nend\``
  ]
  for (const context of codeContexts) {
    expect(repairUnclosedLocalLinkDestinations(context)).toBe(context)
    expect(embedStandaloneLocalImageLinks(context)).toBe(context)
    expect(normalizeCodexLocalLinks(context)).toBe(context)
  }
})

it('ignores HTML code tags inside code and still repairs links after them', () => {
  expect(
    repairUnclosedLocalLinkDestinations(`\`\`\`html\n<script>\n\`\`\`\n\n[Boxing](<${imagePath})`)
  ).toBe(`\`\`\`html\n<script>\n\`\`\`\n\n[Boxing](<${imagePath}>)`)
  expect(
    repairUnclosedLocalLinkDestinations(`Use \`<script>\` tag\n\n[Boxing](<${imagePath})`)
  ).toBe(`Use \`<script>\` tag\n\n[Boxing](<${imagePath}>)`)
  expect(
    repairUnclosedLocalLinkDestinations(
      `- item\n\n      \`\`\`\n      [x](</tmp/a)\n      \`\`\`\n\n[ok](</tmp/a)`
    )
  ).toBe(`- item\n\n      \`\`\`\n      [x](</tmp/a)\n      \`\`\`\n\n[ok](</tmp/a>)`)
  expect(
    repairUnclosedLocalLinkDestinations(
      `> > \`\`\`\n> > [x](</tmp/a)\n> > \`\`\`\n> \`\`\`\n> [y](</tmp/a)\n> \`\`\`\n\n[ok](</tmp/a)`
    )
  ).toBe(
    `> > \`\`\`\n> > [x](</tmp/a)\n> > \`\`\`\n> \`\`\`\n> [y](</tmp/a)\n> \`\`\`\n\n[ok](</tmp/a>)`
  )
})

it('embeds only standalone absolute raster image links that mobile can load', () => {
  expect(
    embedStandaloneLocalImageLinks(`## 结论\n\n[Boxing 综合图表](<${imagePath}>)\n\n正文`)
  ).toBe(`## 结论\n\n![Boxing 综合图表](<${imagePath}>)\n\n正文`)
  expect(embedStandaloneLocalImageLinks(`[图表](<file://${imagePath}>)`)).toBe(
    `![图表](<file://${imagePath}>)`
  )
  expect(embedStandaloneLocalImageLinks(`[图表](<sandbox:${imagePath}>)`)).toBe(
    `![图表](<sandbox:${imagePath}>)`
  )
  expect(embedStandaloneLocalImageLinks('[图表](<C:\\Users\\mao\\chart.png>)')).toBe(
    '![图表](<C:\\Users\\mao\\chart.png>)'
  )
  expect(embedStandaloneLocalImageLinks(`[plain](${imagePath})`)).toBe(`![plain](<${imagePath}>)`)
  expect(embedStandaloneLocalImageLinks(`[file](file://${imagePath})`)).toBe(
    `![file](<file://${imagePath}>)`
  )
  expect(embedStandaloneLocalImageLinks(`[sandbox](sandbox:${imagePath})`)).toBe(
    `![sandbox](<sandbox:${imagePath}>)`
  )
  expect(embedStandaloneLocalImageLinks(`正文 [查看](<${imagePath}>)`)).toBe(
    `正文 [查看](<${imagePath}>)`
  )
  expect(embedStandaloneLocalImageLinks('[报告](</Users/mao/report.md>)')).toBe(
    '[报告](</Users/mao/report.md>)'
  )
  for (const unembeddable of [
    '[remote](<file://server/share/chart.png>)',
    '[relative](<./chart.png>)',
    '[home](<~/chart.png>)',
    '[svg](</Users/mao/chart.svg>)',
    '[plain-relative](./chart.png)',
    '[plain-home](~/chart.png)',
    '[web](https://example.com/chart.png)',
    '[remote](file://server/share/chart.png)'
  ]) {
    expect(embedStandaloneLocalImageLinks(unembeddable)).toBe(unembeddable)
  }
})

it('normalizes the exact malformed Codex image link idempotently and skips streaming snapshots', () => {
  const raw = `[Boxing 综合图表](<${imagePath})`
  const normalized = normalizeCodexLocalLinks(raw)
  expect(normalized).toBe(`![Boxing 综合图表](<${imagePath}>)`)
  expect(normalizeCodexLocalLinks(normalized)).toBe(normalized)
  expect(normalizeCodexLocalLinks(raw, true)).toBe(raw)
  expect(normalizeCodexLocalLinks(`![已嵌入](<${imagePath}>)`)).toBe(`![已嵌入](<${imagePath}>)`)
  expect(normalizeCodexLocalLinks('示例 `[Boxing](</Users/...png)`')).toBe(
    '示例 `[Boxing](</Users/...png)`'
  )
})
