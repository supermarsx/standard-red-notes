/** @jest-environment jsdom */
import { createHeadlessEditor } from '@lexical/headless'
import { HeadingNode, QuoteNode } from '@lexical/rich-text'
import { LinkNode } from '@lexical/link'
import { ListNode, ListItemNode } from '@lexical/list'
import { TableNode, TableCellNode, TableRowNode } from '@lexical/table'
import { STYLED_BLOCK_NODE_OVERRIDES } from './StyledBlockNodes'
import { runSheetTool } from './SpreadsheetTools'
const empty = JSON.stringify({
  root: { type: 'root', version: 1, direction: null, indent: 0, format: '', children: [] },
})
function run(text: string, name: string, args: Record<string, unknown>) {
  return runSheetTool(
    'format.' + name,
    text,
    { uuid: 'id', revision: 'current', changeTitle: 'Style sales report', ...args },
    'current',
  )
}
function append(text: string, blockType: string, args: Record<string, unknown> = {}) {
  return run(text, 'insert', { blockType, ...args }).nextText!
}
const paragraph = append(empty, 'paragraph', { text: 'Hello world' })
it('reopens styled blocks, links, lists and tables in a real Lexical editor', () => {
  const list = append(paragraph, 'list', { items: ['one', 'two'], settings: { listType: 'check' } })
  const table = append(list, 'table', {
    values: [
      ['Label', 'Count'],
      ['West', '2'],
    ],
    settings: { rowStriping: true, colWidths: [120, 80] },
  })
  const next = run(table, 'apply', {
    edits: [
      { path: [0], settings: { level: 2, alignment: 'center', styles: { 'line-height': '1.5' } } },
      {
        path: [0, 0],
        expectedText: 'world',
        settings: {
          addMarks: ['bold', 'underline', 'highlight'],
          styles: { 'font-size': '16px', color: '#abcdef' },
          link: 'https://example.org',
        },
      },
      { path: [1, 0], settings: { checked: true, pinned: true } },
      { path: [2, 1, 1], settings: { backgroundColor: '#ccddee', verticalAlign: 'middle' } },
    ],
  }).nextText!
  const editor = createHeadlessEditor({
    nodes: [
      HeadingNode,
      QuoteNode,
      LinkNode,
      ListNode,
      ListItemNode,
      TableNode,
      TableCellNode,
      TableRowNode,
      ...STYLED_BLOCK_NODE_OVERRIDES,
    ],
    onError: (e) => {
      throw e
    },
  })
  const document = editor.parseEditorState(next).toJSON()
  const [title, checklist, grid] = document.root.children
  expect(title).toMatchObject({
    tag: 'h2',
    format: 'center',
    style: 'line-height: 1.5',
    children: [{ text: 'Hello ' }, { type: 'link', children: [{ text: 'world', format: 137 }] }],
  })
  expect(JSON.stringify(checklist)).toContain('"checked":true')
  expect(JSON.stringify(grid)).toContain('#ccddee')
  expect(run(next, 'inspect', { path: [0, 1] }).result.nodes).toMatchObject([
    { type: 'link' },
    { marks: ['bold', 'underline', 'highlight'] },
  ])
})
it('styles every run in a numbered list while retaining the marker', () => {
  const list = append(empty, 'list', { items: ['a', 'b'], settings: { marker: 'upper-roman', listType: 'number' } })
  const changed = run(list, 'apply', {
    edits: [{ path: [0], textRuns: true, settings: { addMarks: ['italic'] } }],
  }).nextText!
  const nodes = run(changed, 'inspect', { path: [0] }).result.nodes as { marks?: string[]; listStyle?: string }[]
  expect(nodes[0].listStyle).toContain('upper-roman')
  expect(nodes.filter((n) => n.marks?.includes('italic'))).toHaveLength(2)
})
it('refuses stale, ambiguous, unsafe or incompatible edits atomically', () => {
  const repeated = append(paragraph, 'quote', { text: 'x x' })
  for (const edit of [
    { path: [1, 0], expectedText: 'x', settings: { marks: ['bold'] } },
    { path: [0, 0], settings: { styles: { color: 'url(a)' } } },
    { path: [0, 0], settings: { link: 'javascript:alert(1)' } },
    { path: [0], settings: { level: 9 } },
    { path: [0], settings: { type: 'root' } },
  ]) {
    expect(() => run(repeated, 'apply', { edits: [{ path: [0], settings: { indent: 1 } }, edit] })).toThrow()
  }
  expect(() => run(repeated, 'delete', { revision: 'old', path: [0], blockType: 'paragraph-styled' })).toThrow('Stale')
  expect(() => run(repeated, 'delete', { path: [0], blockType: 'quote' })).toThrow()
})
it('preserves opaque siblings and existing settings when updating widgets and moving blocks', () => {
  const section = append(empty, 'page-break', {
    settings: { breakKind: 'section-next', sectionLayout: { orientation: 'landscape', columns: 2 } },
  })
  const chart = append(section, 'mermaid', { text: 'pie\n "A": 1', settings: { theme: 'dark', fitMode: 'fitBoth' } })
  const next = run(chart, 'apply', {
    edits: [
      { path: [1], settings: { zoomPan: false } },
      { path: [0], settings: { sectionLayout: { marginId: 'wide' } } },
    ],
  }).nextText!
  const moved = run(next, 'move', { path: [1], position: 0 }).nextText!
  expect(JSON.parse(moved).root.children).toMatchObject([
    { theme: 'dark', zoomPan: false },
    { sectionLayout: { orientation: 'landscape', columns: 2, marginId: 'wide' } },
  ])
  const removed = run(moved, 'delete', { path: [0], blockType: 'mermaid' }).nextText!
  expect(JSON.parse(removed).root.children).toHaveLength(1)
})
