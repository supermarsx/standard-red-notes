import { address, columnLetter } from './DataTableFormulas'

// Standalone spreadsheets store sparse Kendo rows and cells. Never flatten and
// reserialize the workbook, which would discard formulas, validation and charts.
type Entry = Record<string, unknown> & { index?: number }
type Sheet = { name?: string; rows?: Entry[]; protected?: boolean; protection?: unknown }
function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
const isColor = (v: unknown) => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)
const flag = (v: unknown) => typeof v === 'boolean'
const border = (v: unknown) =>
  !!v &&
  typeof v === 'object' &&
  'size' in v &&
  [1, 2, 3].includes(Number(v.size)) &&
  typeof v.size === 'number' &&
  'color' in v &&
  isColor(v.color) &&
  Object.keys(v).length === 2
const fields: Record<string, (value: unknown) => boolean> = {
  bold: flag,
  italic: flag,
  underline: flag,
  wrap: flag,
  background: isColor,
  color: isColor,
  fontSize: (v) => typeof v === 'number' && v >= 6 && v <= 144,
  fontFamily: (v) => typeof v === 'string' && /^[\p{L}\p{N} ._-]{1,80}$/u.test(v),
  textAlign: (v) => v === 'left' || v === 'center' || v === 'right',
  verticalAlign: (v) => v === 'top' || v === 'center' || v === 'bottom',
  format: (v) => typeof v === 'string' && v.length <= 120 && /^[\p{L}\p{N} #.,%$€£():;"/_-]+$/u.test(v),
  borderTop: border,
  borderLeft: border,
  borderRight: border,
  borderBottom: border,
}
function sparse(items: Entry[], write: boolean) {
  const map = new Map<number, Entry>()
  for (const [i, item] of items.entries()) {
    check(item && typeof item === 'object' && !Array.isArray(item), 'Invalid worksheet entries.')
    const n = item.index ?? i
    check(Number.isSafeInteger(n) && n >= 0 && !map.has(n), 'Ambiguous worksheet index.')
    if (write) item.index = n
    map.set(n, item)
  }
  return map
}
function ordered(map: Map<number, Entry>) {
  return [...map.values()].sort((a, b) => a.index! - b.index!)
}
export function workbookOperation(
  name: string,
  text: string,
  args: Record<string, unknown>,
  revision: string,
): { result: Record<string, unknown>; nextText?: string } {
  const book = JSON.parse(text) as { sheets: Sheet[]; rows?: number; columns?: number }
  check(Array.isArray(book?.sheets), 'Select a standalone spreadsheet.')
  const writing = name === 'workbook.format'
  const info = {
    revision,
    sheets: book.sheets.map((s, i) => ({ sheetIndex: i, name: s.name ?? 'Sheet' + (i + 1) })),
    fields: Object.keys(fields),
  }
  if (!writing && args.range === undefined) return { result: info }
  const { sheetIndex, range, settings } = args
  check(
    typeof sheetIndex === 'number' && Number.isSafeInteger(sheetIndex) && book.sheets[sheetIndex],
    'Supply sheetIndex from workbook.inspect.',
  )
  check(
    typeof range === 'string' && /^[a-z]{1,3}[1-9]\d{0,6}(?::[a-z]{1,3}[1-9]\d{0,6})?$/i.test(range),
    'Use an A1 range.',
  )
  const [start, end = start] = range.toUpperCase().split(':').map(address)
  check(
    start.row <= end.row &&
      start.col <= end.col &&
      end.row < Math.min(book.rows ?? 1048576, 1048576) &&
      end.col < Math.min(book.columns ?? 16384, 16384) &&
      (end.row - start.row + 1) * (end.col - start.col + 1) <= 1000,
    'Select up to 1000 cells inside this worksheet.',
  )
  const sheet = book.sheets[sheetIndex]
  const patch = Object.entries(settings ?? {})
  if (writing) {
    check(!sheet.protected && !sheet.protection, 'Cannot edit protected worksheets.')
    check(patch.length, 'Provide formatting settings.')
    for (const [key, value] of patch)
      check(Object.hasOwn(fields, key) && (value === null || fields[key](value)), 'Unsupported workbook setting ' + key)
  }
  const rows = sparse(sheet.rows ?? [], writing)
  const output: Entry[] = []
  for (let r = start.row; r <= end.row; r++) {
    const row: Entry = rows.get(r) ?? { index: r }
    check(row.cells === undefined || Array.isArray(row.cells), 'Invalid row data.')
    const cells = sparse(row.cells ?? [], writing)
    for (let c = start.col; c <= end.col; c++) {
      const cell: Entry = cells.get(c) ?? { index: c }
      if (writing) {
        check(cell.enable !== false, 'Cannot edit disabled cells.')
        for (const [key, value] of patch)
          if (value === null) delete cell[key]
          else cell[key] = value
        cells.set(c, cell)
      } else
        output.push({
          address: columnLetter(c) + (r + 1),
          value: cell.value,
          formula: cell.formula,
          settings: Object.fromEntries(Object.entries(cell).filter(([key]) => Object.hasOwn(fields, key))),
        })
    }
    if (writing) {
      row.cells = ordered(cells)
      rows.set(r, row)
    }
  }
  if (!writing) return { result: { ...info, cells: output } }
  sheet.rows = ordered(rows)
  return { result: { range, sheetIndex }, nextText: JSON.stringify(book) }
}
