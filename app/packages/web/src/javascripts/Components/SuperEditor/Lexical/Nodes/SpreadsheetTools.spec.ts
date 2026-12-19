import { runSheetTool } from './SpreadsheetTools'
const untouched = { type: 'custom', payload: { keep: true } }
const note = JSON.stringify({ root: { children: [untouched] } })
function run(name: string, text: string, args: Record<string, unknown> = {}) {
  return runSheetTool(
    name,
    text,
    { uuid: 'id', changeTitle: 'March sales', revision: 'rev', sheetId: 'sales', ...args },
    'rev',
  )
}
const sheet = run('spreadsheet.create', note, {
  columns: ['Region', 'Amount'],
  values: [
    ['North', '4'],
    ['West', '=B1+B1'],
    ['Total', '=SUM(B1:B2)'],
  ],
}).nextText!
const axes = { label: 0, value: 1, chartType: 'pie', endRow: 2 }
it('edits cells, recalculates and validates a chart without including totals', () => {
  const edit = run('spreadsheet.updateRange', sheet, { range: 'B1', values: [['5']] }).nextText!
  expect(run('spreadsheet.readRange', edit, { range: 'B1:B3' }).result.values).toEqual([['5'], ['10'], ['15']])
  const preview = run('charts.validate', edit, axes).result.source
  expect(preview).toContain('"West": 10')
  expect(preview).not.toContain('Total')
  const linked = run('charts.create', edit, axes).nextText!
  const next = run('spreadsheet.setFormula', linked, { range: 'B2', formula: '=B1' }).nextText!
  expect(run('charts.inspect', next).result.charts).toMatchObject([
    { valid: true, tableLink: { id: 'sales', endRow: 2 } },
  ])
  const updated = run('charts.update', next, { ...axes, chartType: 'xychart', chartIndex: 0 }).nextText!
  const unlinked = run('charts.unlink', updated, { chartIndex: 0 }).nextText!
  const blocks = JSON.parse(unlinked).root.children
  expect(blocks[0]).toEqual(untouched)
  expect(blocks[2].tableLink).toBeUndefined()
  expect(run('charts.linkData', unlinked, { ...axes, chartIndex: 0 }).nextText).toBeTruthy()
})
it('previews errors and rejects stale, ambiguous, malformed and untitled writes', () => {
  const args = { range: 'B1', formula: '=B2' }
  expect(run('spreadsheet.evaluate', sheet, args).result.value).toBe('#CYCLE!')
  for (const invalid of [
    args,
    { ...args, formula: '=B6' },
    { ...args, revision: 'old' },
    { ...args, changeTitle: ' ' },
  ])
    expect(() => run('spreadsheet.setFormula', sheet, invalid)).toThrow()
  expect(() => run('spreadsheet.updateRange', sheet, { range: 'A1:B1', values: [['x']] })).toThrow()
  expect(() => run('charts.create', sheet, { ...axes, value: 0 })).toThrow()
  const doc = JSON.parse(sheet)
  doc.root.children.push(doc.root.children[1])
  expect(() => run('spreadsheet.readRange', JSON.stringify(doc), { range: 'B1' })).toThrow(/ambiguous/)
})
