import { workbookOperation } from './WorkbookFormatting'
import { runFormatting } from './DocumentFormatting'
import type { DataTableData } from './DataTableNode'
import { address, calculatedRows } from './DataTableFormulas'
import { linkedMermaidSource, numericDiagram, validTableLink, type MermaidTableLink } from './MermaidTableSource'

export const chartKinds = ['pie', 'xychart', 'sankey', 'treemap', 'radar', 'quadrantChart', 'venn', 'journey']
function tool(name: string, description: string, mutating = false, required: string[] = [], optional: string[] = []) {
  return {
    name,
    description,
    mutating,
    required: ['uuid', ...required, ...(mutating ? ['revision', 'changeTitle'] : [])],
    optional,
  }
}
const axes = ['sheetId', 'label', 'value']
const extra = ['extra', 'categoryColumn', 'startRow', 'endRow']
const mapping =
  ' Use zero-based label and value columns. extra is target for sankey, Y for quadrantChart or second series for xychart. For sankey only, optional categoryColumn (zero-based integer, distinct from label, extra and value) groups flows from label through category to extra. Row bounds are inclusive from 1.'
export const sheetTools = [
  tool(
    'workbook.inspect',
    'List worksheets and formatting fields for a standalone Spreadsheet note. Supply both sheetIndex and range to read cell values, formulas and settings.',
    false,
    [],
    ['sheetIndex', 'range'],
  ),
  tool(
    'workbook.format',
    'Style an A1 range in a standalone Spreadsheet note using the revision from workbook.inspect. Settings support bold, italic, underline, wrap, fontFamily, fontSize, #rrggbb color and background, textAlign, verticalAlign, number format and borderTop/Left/Bottom/Right with {size,color}. Null removes a setting.',
    true,
    ['sheetIndex', 'range', 'settings'],
  ),
  tool(
    'format.inspect',
    'Inspect Super note formatting, text runs, settings by type and insertable blocks. Use returned paths and revision. Optional path scopes to a subtree, offset pages by 50.',
    false,
    [],
    ['path', 'offset'],
  ),
  tool(
    'format.apply',
    'Apply 1–64 edits in order, each {path, settings, expectedText?, textRuns?}. Set textRuns:true to style all runs inside a block. Read format.inspect for options. Text settings include marks, addMarks, removeMarks, styles (CSS property map, null removes), link and replacement. Use unique expectedText for a substring. Block settings include alignment, direction and blockType. Use latest revision and a changeTitle.',
    true,
    ['edits'],
  ),
  tool(
    'format.insert',
    'Insert a block at zero-based top-level position (default append). See format.inspect for blockType and settings. Supply text for prose, Mermaid source or math, items for lists or values for tables.',
    true,
    ['blockType'],
    ['position', 'settings', 'text', 'items', 'values'],
  ),
  tool('format.move', 'Move one top-level block to its final zero-based position.', true, ['path', 'position']),
  tool('format.delete', 'Remove one top-level block after checking its exact blockType from format.inspect.', true, [
    'path',
    'blockType',
  ]),
  tool(
    'spreadsheet.inspect',
    'List Super note tables, sheet IDs, dimensions and revision. Pass revision and a descriptive changeTitle to writes.',
  ),
  tool(
    'spreadsheet.create',
    'Append a spreadsheet with unique sheetId, columns and rectangular string values including formulas.',
    true,
    ['sheetId', 'columns', 'values'],
  ),
  tool('spreadsheet.readRange', 'Read raw and calculated cells in an A1 range such as B2:C5.', false, [
    'sheetId',
    'range',
  ]),
  tool('spreadsheet.updateRange', 'Replace an exact A1 rectangle with a matching string matrix.', true, [
    'sheetId',
    'range',
    'values',
  ]),
  tool('spreadsheet.setFormula', 'Set one A1 cell to an =A1, =A1+B1 or =SUM(A1:B3) formula.', true, [
    'sheetId',
    'range',
    'formula',
  ]),
  tool(
    'spreadsheet.evaluate',
    'Preview a formula at one destination cell without writing, including reference errors.',
    false,
    ['sheetId', 'range', 'formula'],
  ),
  tool('charts.inspect', 'List Mermaid charts by zero-based chartIndex, mappings, validity and revision.'),
  tool('charts.create', 'Append a live Mermaid chart bound to a sheet.' + mapping, true, ['chartType', ...axes], extra),
  tool(
    'charts.linkData',
    'Bind an existing numeric Mermaid chart to sheet columns.' + mapping,
    true,
    ['chartIndex', ...axes],
    extra,
  ),
  tool(
    'charts.update',
    'Change a linked chart type or mapping. Supply the complete mapping.' + mapping,
    true,
    ['chartIndex', 'chartType', ...axes],
    extra,
  ),
  tool(
    'charts.validate',
    'Preview generated chart source and check mapping before writing.' + mapping,
    false,
    ['chartType', ...axes],
    extra,
  ),
  tool('charts.unlink', 'Restore the original Mermaid source by removing its binding.', true, ['chartIndex']),
]

type Block = {
  type: string
  version: number
  children?: Block[]
  data?: DataTableData
  code?: string
  tableLink?: MermaidTableLink
}
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
function matrix(rows: unknown, width: number): asserts rows is string[][] {
  check(
    Array.isArray(rows) &&
      rows.length > 0 &&
      width > 0 &&
      width <= 256 &&
      rows.length * width <= 50000 &&
      rows.every(
        (row) =>
          Array.isArray(row) &&
          row.length === width &&
          row.every((cell) => typeof cell === 'string' && cell.length <= 8192),
      ),
    'Expected rectangular string cells, up to 256 columns and 50000 cells.',
  )
}
function rangeBounds(range: unknown, sheet: DataTableData) {
  check(typeof range === 'string' && /^[a-z]+[1-9]\d*(?::[a-z]+[1-9]\d*)?$/i.test(range), 'Use an A1 address or range.')
  const [start, end = start] = range.toUpperCase().split(':').map(address)
  check(
    end.row >= start.row &&
      end.col >= start.col &&
      end.row < sheet.rows.length &&
      end.col < sheet.columns.length &&
      (end.row - start.row + 1) * (end.col - start.col + 1) <= 1000,
    'Select up to 1000 cells inside the sheet.',
  )
  return { start, end }
}
export function runSheetTool(
  name: string,
  text: string,
  args: Record<string, unknown>,
  revision: string,
): { result: Record<string, unknown>; nextText?: string } {
  const spec = sheetTools.find((t) => t.name === name)
  check(spec && spec.required.every((k) => args[k] !== undefined), 'Missing required arguments.')
  if (spec.mutating) {
    check(args.revision === revision, 'Stale revision. Inspect the note again.')
    check(
      typeof args.changeTitle === 'string' &&
        args.changeTitle.trim() &&
        args.changeTitle.length <= 120 &&
        !/[\p{Cc}]/u.test(args.changeTitle),
      'Provide a short descriptive changeTitle.',
    )
  }
  if (name.startsWith('workbook.')) return workbookOperation(name, text, args, revision)
  if (name.startsWith('format.')) return runFormatting(name, text, args, revision)
  const rootDoc = JSON.parse(text) as { root: Block }
  check(Array.isArray(rootDoc?.root?.children), 'Expected a Super note.')
  const sheets: DataTableData[] = [],
    charts: Block[] = []
  function visit(node: Block) {
    if (node.type === 'datatable' && node.data) sheets.push(node.data)
    if (node.type === 'mermaid') charts.push(node)
    node.children?.forEach(visit)
  }
  visit(rootDoc.root)
  function sheetFor(id: unknown) {
    const found = sheets.filter((s) => s.id === id)
    check(typeof id === 'string' && id && found.length === 1, 'Missing or ambiguous sheetId.')
    const sheet = found[0]
    matrix(sheet.rows, sheet.columns.length)
    return sheet
  }
  function generate(code: string, link: MermaidTableLink) {
    const sheet = sheetFor(link.id)
    return linkedMermaidSource(
      code,
      { ...sheet, rows: sheet.spreadsheet ? calculatedRows(sheet.rows) : sheet.rows },
      link,
    )
  }
  const read = (result: Record<string, unknown>) => ({ result: { ...result, revision } })
  const write = (result: Record<string, unknown>) => ({ result, nextText: JSON.stringify(rootDoc) })
  if (name === 'spreadsheet.inspect')
    return read({
      sheets: sheets.map((s) => ({
        sheetId: s.id,
        columns: s.columns,
        rowCount: s.rows.length,
        spreadsheet: !!s.spreadsheet,
      })),
    })
  if (name === 'charts.inspect')
    return read({
      charts: charts.map(({ code = '', tableLink }, chartIndex) => {
        let valid: boolean | undefined
        if (tableLink) {
          try {
            valid = !!generate(code, tableLink)
          } catch {
            valid = false
          }
        }
        return { chartIndex, chartType: numericDiagram(code), tableLink, valid }
      }),
    })
  if (name.startsWith('charts.')) {
    const index = name === 'charts.create' ? charts.length : args.chartIndex
    const existing = typeof index === 'number' && Number.isInteger(index) ? charts[index] : undefined
    if (name !== 'charts.create' && name !== 'charts.validate')
      check(existing?.code && numericDiagram(existing.code), 'Select a numeric Mermaid chart.')
    if (name === 'charts.unlink' && existing) {
      delete existing.tableLink
      return write({ chartIndex: index })
    }
    const kind = name === 'charts.linkData' ? numericDiagram(existing!.code!) : args.chartType
    check(typeof kind === 'string' && chartKinds.includes(kind), 'Unsupported chartType.')
    check(args.categoryColumn === undefined || kind === 'sankey', 'categoryColumn is only supported for sankey.')
    const code = existing?.code && numericDiagram(existing.code) === kind ? existing.code : kind
    const link = validTableLink({
      id: args.sheetId,
      label: args.label,
      value: args.value,
      extra: args.extra,
      categoryColumn: args.categoryColumn,
      startRow: args.startRow,
      endRow: args.endRow,
    } as MermaidTableLink)
    check(link, 'Invalid column or row mapping.')
    const source = generate(code, link)
    if (name === 'charts.validate') return read({ valid: !!source, source, tableLink: link })
    check(source, 'Invalid mapping or chart data. Check distinct columns, labels, numeric values and row bounds.')
    if (existing) {
      if (code !== existing.code) existing.code = source
      existing.tableLink = link
    } else rootDoc.root.children.push({ type: 'mermaid', version: 5, code: source, tableLink: link })
    return write({ chartIndex: index, tableLink: link })
  }
  const { sheetId, values, columns, formula } = args
  if (name === 'spreadsheet.create') {
    check(
      typeof sheetId === 'string' && /^[\w-]{1,100}$/.test(sheetId) && !sheets.some((s) => s.id === sheetId),
      'Choose a unique alphanumeric sheetId.',
    )
    check(Array.isArray(columns) && columns.every((s) => typeof s === 'string' && s.length <= 128), 'Invalid columns.')
    matrix(values, columns.length)
    rootDoc.root.children.push({
      type: 'datatable',
      version: 1,
      data: { id: sheetId, columns, rows: values, spreadsheet: true },
    })
    return write({ sheetId })
  }
  const sheet = sheetFor(sheetId)
  const { start, end } = rangeBounds(args.range, sheet)
  const slice = (rows: string[][]) => rows.slice(start.row, end.row + 1).map((row) => row.slice(start.col, end.col + 1))
  const result = { sheetId, range: args.range }
  if (name === 'spreadsheet.readRange') {
    const raw = slice(sheet.rows)
    return read({ ...result, raw, values: sheet.spreadsheet ? slice(calculatedRows(sheet.rows)) : raw })
  }
  if (name === 'spreadsheet.updateRange') {
    matrix(values, end.col - start.col + 1)
    check(values.length === end.row - start.row + 1, 'Row count mismatch.')
    values.forEach((row, i) => sheet.rows[start.row + i].splice(start.col, row.length, ...row))
  } else {
    check(
      sheet.spreadsheet &&
        start.row === end.row &&
        start.col === end.col &&
        typeof formula === 'string' &&
        formula.startsWith('='),
      'Choose one spreadsheet cell and an = formula.',
    )
    sheet.rows[start.row][start.col] = formula
    const value = calculatedRows(sheet.rows)[start.row][start.col]
    if (name === 'spreadsheet.evaluate') return read({ ...result, value, references: formulaReferences(formula) })
    check(!/^#(REF|LIMIT|CYCLE|VALUE)!$/.test(value), value)
  }
  return write(result)
}

export function formulaReferences(value: string) {
  return value.startsWith('=')
    ? (value
        .toUpperCase()
        .match(/[A-Z]+[1-9]\d*(?:\s*:\s*[A-Z]+[1-9]\d*)?/g)
        ?.map((s) => s.replace(/\s/g, '')) ?? [])
    : []
}
