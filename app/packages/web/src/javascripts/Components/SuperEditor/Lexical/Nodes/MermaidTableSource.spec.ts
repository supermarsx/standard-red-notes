import { linkedMermaidSource, validTableLink } from './MermaidTableSource'
const table = {
  columns: ['Region', 'Units', 'Target'],
  rows: [
    ['North', '4', '7'],
    ['South', '5', '9'],
    ['East', '6', '8'],
  ],
}
const link = { id: 'budget', label: 0, value: 1 }
it('maps a primary and optional line series and ignores unused columns', () => {
  expect(linkedMermaidSource('xychart-beta', table, { ...link, extra: 2 })).toContain('bar [4, 5, 6]\n  line [7, 9, 8]')
  expect(linkedMermaidSource('radar-beta', table, link)).toContain('curve c0["Units"]{4, 5, 6}')
  expect(linkedMermaidSource('treemap-beta', table, link)).toContain('"North": 4')
})
it('checks diagram-specific values and never interprets cells as Mermaid statements', () => {
  expect(linkedMermaidSource('quadrantChart', table, { ...link, extra: 2 })).toBeUndefined()
  expect(linkedMermaidSource('journey', table, link)).toBeUndefined()
  expect(linkedMermaidSource('pie', { ...table, rows: [['North"\n%% directive', '1']] }, link)).toBeUndefined()
  expect(linkedMermaidSource('pie', table, { ...link, value: 0 })).toBeUndefined()
  expect(validTableLink({ ...link, label: -1 })).toBeUndefined()
})
it('maps Venn intersections and merges repeated Sankey flows', () => {
  expect(
    linkedMermaidSource(
      'venn-beta',
      {
        ...table,
        rows: [
          ['A', '8'],
          ['B', '5'],
          ['A & B', '2'],
        ],
      },
      link,
    ),
  ).toContain('union s0, s1: 2')
  expect(
    linkedMermaidSource(
      'sankey-beta',
      {
        ...table,
        rows: [
          ['A', '8', 'B'],
          ['A', '5', 'B'],
        ],
      },
      { ...link, extra: 2 },
    ),
  ).toBe('sankey-beta\nA,B,13')
})
