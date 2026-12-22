import { expect, it } from 'vitest'
import { codexMessageBlocks, codexStreamingMessageBody } from './codex-structured-item-translation'

const imagePath = '/Users/mao/code/PolyArb/reports/boxing-depth-cancel-price-20261222.png'

it('normalizes malformed Codex local image links in final and history assistant prose', () => {
  const raw = `## 结论\n\n[Boxing 综合图表](<${imagePath})\n\n正文`
  const expected = `## 结论\n\n![Boxing 综合图表](<${imagePath}>)\n\n正文`
  expect(codexMessageBlocks({ type: 'agentMessage', id: 'm1', text: raw })).toEqual([
    { type: 'text', text: expected }
  ])
  expect(
    codexMessageBlocks({
      type: 'agentMessage',
      id: 'm2',
      content: [{ type: 'output_text', text: `[图表](<${imagePath})` }]
    })
  ).toEqual([{ type: 'text', text: `![图表](<${imagePath}>)` }])
})

it('leaves streaming snapshots and user-authored text unchanged', () => {
  const raw = `[Boxing 综合图表](<${imagePath})`
  expect(codexStreamingMessageBody(raw)).toEqual({
    kind: 'message',
    role: 'assistant',
    blocks: [{ type: 'text', text: raw }]
  })
  expect(codexMessageBlocks({ type: 'userMessage', id: 'u1', text: raw })).toEqual([
    { type: 'text', text: raw }
  ])
})

it('repairs malformed local file links in assistant prose', () => {
  const raw = '[源码](</Users/mao/a.ts:30)'
  expect(codexMessageBlocks({ type: 'agentMessage', id: 'm3', text: raw })).toEqual([
    { type: 'text', text: '[源码](</Users/mao/a.ts:30>)' }
  ])
})
