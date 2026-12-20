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
it('round trips category column zero and validates grouped Sankey labels and distinct columns', () => {
  const mapping = { ...link, categoryColumn: 0, label: 1, extra: 2, value: 3, hideGrid: true }
  const flows = {
    columns: ['Category', 'From', 'To', 'Amount'],
    rows: [
      ['Home', 'Income', 'Rent', '4'],
      ['Home', 'Income', 'Rent', '6'],
      ['', 'Income', 'Skip', '0'],
    ],
  }
  expect(validTableLink(JSON.parse(JSON.stringify(mapping)))).toEqual(mapping)
  expect(linkedMermaidSource('sankey-beta', flows, mapping)).toBe('sankey-beta\nIncome,Home,10\nHome,Rent,10')
  expect(linkedMermaidSource('xychart', flows, mapping)).toBeUndefined()
  for (const categoryColumn of [1, 2, 3, 4, -1, 0.5]) {
    expect(linkedMermaidSource('sankey', flows, { ...mapping, categoryColumn })).toBeUndefined()
  }
  for (const category of ['', 'A,B', 'A\n%% directive', 'x'.repeat(101)]) {
    expect(
      linkedMermaidSource('sankey', { ...flows, rows: [[category, 'Income', 'Rent', '5']] }, mapping),
    ).toBeUndefined()
  }
})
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
