import { extendRange, fillRange } from './SheetFill'
import { calculatedRows } from './DataTableFormulas'
import { buildSankey } from './DataTableSankey'
import { linkedMermaidSource, validTableLink } from './MermaidTableSource'

it('continues numeric sequences and translates relative formulas in each lane', () => {
  const rows = [
    ['2', '=A1+1'],
    ['4', '=A2+1'],
    ['', ''],
    ['', ''],
  ]
  const source = { first: { row: 0, col: 0 }, last: { row: 1, col: 1 } }
  expect(fillRange(rows, source, extendRange(source, { row: 3, col: 1 }))).toBe(true)
  expect(rows.slice(2)).toEqual([
    ['6', '=A3+1'],
    ['8', '=A4+1'],
  ])
  expect(calculatedRows(rows)[3]).toEqual(['8', '9'])
})
it('can fill left across columns, repeat text and preserve ranges in formulas', () => {
  const rows = [
    ['', '', 'Alpha', 'Beta'],
    ['', '', '=SUM(B1:C1)', '=SUM(C1:D1)'],
  ]
  const source = { first: { row: 0, col: 2 }, last: { row: 1, col: 3 } }
  fillRange(rows, source, extendRange(source, { row: 1, col: 0 }))
  expect(rows[0]).toEqual(['Alpha', 'Beta', 'Alpha', 'Beta'])
  expect(rows[1].slice(0, 2)).toEqual(['=SUM(#REF!:A1)', '=SUM(A1:B1)'])
})
it('ignores zero-weight edges before checking labels, aggregating and testing for cycles', () => {
  const rows = [
    ['A', 'B', '3'],
    ['B', 'A', '0'],
    ['', '', '-0.00'],
    ['A', 'B', '0'],
  ]
  const config = { type: 'sankey' as const, xColumn: 0, targetColumn: 1, yColumns: [2] }
  expect(buildSankey(rows, ['text', 'text', 'number'], config)).toMatchObject({
    links: [{ source: 'A', target: 'B', value: 3 }],
  })
  expect(buildSankey(rows.slice(1), ['text', 'text', 'number'], config)).toBe('dataTableNoRows')
  const link = { id: 'dt', label: 0, extra: 1, value: 2, hideGrid: true }
  expect(validTableLink(link)).toMatchObject({ hideGrid: true })
  expect(linkedMermaidSource('sankey-beta', { columns: ['From', 'To', 'Amount'], rows }, link)).toBe(
    'sankey-beta\nA,B,3',
  )
  expect(
    linkedMermaidSource(
      'pie',
      {
        columns: ['Name', 'Value'],
        rows: [
          ['A', '0'],
          ['B', '3'],
        ],
      },
      { id: 'dt', label: 0, value: 1 },
    ),
  ).not.toContain('"A"')
})
