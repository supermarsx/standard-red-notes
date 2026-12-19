import { runSheetTool } from './SpreadsheetTools'
const source = JSON.stringify({
  sheets: [
    {
      name: 'Report',
      rows: [
        {
          index: 1,
          height: 26,
          cells: [
            { index: 1, value: 8 },
            { index: 2, formula: 'SUM(A2:B2)', value: 8 },
          ],
        },
      ],
    },
    { name: 'Archive', rows: [] },
  ],
  columns: 10,
  rows: 100,
})
const args = {
  uuid: 'id',
  revision: 'rev',
  sheetIndex: 0,
  range: 'A2:C2',
  changeTitle: 'Highlight sales',
  settings: { bold: true, background: '#223344' },
}
it('styles sparse cells without disturbing existing values or formulas', () => {
  const next = runSheetTool('workbook.format', source, args, 'rev').nextText!
  expect(JSON.parse(next).sheets[1]).toEqual(JSON.parse(source).sheets[1])
  const result = runSheetTool('workbook.inspect', next, args, 'new').result
  expect(result.cells).toMatchObject([
    { address: 'A2', settings: { bold: true } },
    { address: 'B2', value: 8 },
    { address: 'C2', formula: 'SUM(A2:B2)', settings: { background: '#223344' } },
  ])
})
it('refuses disabled cells, value writes, stale revisions and invalid ranges', () => {
  for (const patch of [
    { range: 'A2:Z2' },
    { revision: 'old' },
    { settings: { formula: '1' } },
    { settings: { background: 'url(x)' } },
  ])
    expect(() => runSheetTool('workbook.format', source, { ...args, ...patch }, 'rev')).toThrow()
  expect(() =>
    runSheetTool('workbook.format', source.replace('"value":8', '"value":8,"enable":false'), args, 'rev'),
  ).toThrow('disabled')
})
