import { calculatedRows, columnLetter } from './DataTableFormulas'
import { buildSankey, sankeyConfig } from './DataTableSankey'

it('resolves original coordinates, text, chained references and rectangular sums without rewriting formulas', () => {
  const rows = [
    ['1', '2', 'North'],
    ['3', '4', '=C1'],
    ['=SUM(A1:B2)', '=A3+B1', '=sum(A1,A2)'],
  ]
  expect(calculatedRows(rows)).toEqual([rows[0], ['3', '4', 'North'], ['10', '12', '4']])
  rows[0][0] = '5'
  expect(calculatedRows(rows)[2]).toEqual(['14', '16', '8'])
  expect(rows[2][0]).toBe('=SUM(A1:B2)')
  expect(calculatedRows([['=' + 'A'.repeat(2048)]])).toEqual([['#LIMIT!']])
  expect(columnLetter(26)).toBe('AA')
})

it('rejects cycles, invalid references, huge ranges and unsupported expressions', () => {
  expect(calculatedRows([['=B1', '=A1', '=ZZ999', '=SUM(A1:B999999999)', '=alert(1)']])[0]).toEqual([
    '#CYCLE!',
    '#CYCLE!',
    '#REF!',
    '#REF!',
    '#REF!',
  ])
})

const types = ['text', 'text', 'number'] as const
it('groups flows in category appearance order, summing repeats and ignoring zeros', () => {
  const columns = ['text', 'text', 'number', 'text'] as const
  const grouped = { ...sankeyConfig([...columns]), categoryColumn: 3 }
  const graph = buildSankey(
    [
      ['Account', 'Rent', '10', 'Housing'],
      ['Account', 'Groceries', '100', 'Food'],
      ['Account', 'Rent', '5', 'Housing'],
      ['Account', 'Unused', '0', ''],
    ],
    [...columns],
    grouped,
  )
  expect(graph).toEqual({
    data: ['Account', 'Housing', 'Food', 'Rent', 'Groceries'].map((name) => ({ name })),
    links: [
      { source: 'Account', target: 'Housing', value: 15 },
      { source: 'Account', target: 'Food', value: 100 },
      { source: 'Housing', target: 'Rent', value: 15 },
      { source: 'Food', target: 'Groceries', value: 100 },
    ],
  })
  expect(buildSankey([['A', 'B', '1', '']], [...columns], grouped)).toBe('dataTableSankeyCategoryMissing')
  expect(buildSankey([], [...columns], { ...grouped, categoryColumn: 1 })).toBe('dataTableSankeyCategoryColumn')
  expect(buildSankey([['A', 'A', '1', 'A']], [...columns], grouped)).toMatchObject({
    data: [{ name: 'A' }, { name: 'A (2)' }, { name: 'A (3)' }],
  })
})

const config = sankeyConfig([...types], 'other')
it('groups duplicate routes, ignores empty rows and uses recalculated values', () => {
  const rows = calculatedRows([
    [' A ', 'B', '4'],
    ['A', 'B', '3'],
    ['B', 'C', '=SUM(C1:C2)'],
    ['', '', ''],
  ])
  expect(config.tableId).toBe('other')
  expect(buildSankey(rows, [...types], config)).toMatchObject({
    links: [
      { source: 'A', target: 'B', value: 7 },
      { source: 'B', target: 'C', value: 7 },
    ],
  })
})
it('prevents partial and cyclic diagrams before layout', () => {
  expect(
    buildSankey(
      [
        ['A', 'B', '1'],
        ['B', 'A', '1'],
      ],
      [...types],
      config,
    ),
  ).toBe('dataTableSankeyCycle')
  expect(buildSankey([['A', 'B', '-1']], [...types], config)).toBe('dataTableSankeyRows')
  expect(buildSankey([], [...types], { ...config, targetColumn: 0 })).toBe('dataTableSankeyColumns')
})
