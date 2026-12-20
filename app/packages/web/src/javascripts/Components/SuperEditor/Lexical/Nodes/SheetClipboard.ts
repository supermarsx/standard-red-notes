import type { DataTableData } from './DataTableNode'

const tooLarge = 'This paste is too large. Try a smaller range.'
const maxCells = 100_000

export function encodeSheetTSV(rows: string[][]): string {
  return (
    rows
      .map((row) =>
        row.map((value) => (/["\r\n\t]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value)).join('\t'),
      )
      .join('\r\n') + (rows.at(-1)?.length === 1 && rows.at(-1)?.[0] === '' ? '\r\n' : '')
  )
}

export function parseSheetTSV(text: string): string[][] {
  if (text.length > 4_000_000) throw new Error(tooLarge)
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let width = 0
  let count = 0
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === undefined) throw new Error('Unclosed quote in pasted cells.')
      if (ch !== '"') value += ch
      else if (text[i + 1] === '"') {
        value += '"'
        i++
      } else quoted = false
    } else if (ch === '"' && !value) {
      quoted = true
    } else if (ch === undefined || ch === '\t' || ch === '\r' || ch === '\n') {
      if (++count > maxCells) throw new Error(tooLarge)
      row.push(value)
      value = ''
      if (ch === '\t') continue
      width = Math.max(width, row.length)
      rows.push(row)
      if (width * rows.length > maxCells) throw new Error(tooLarge)
      row = []
      if (ch === '\r' && text[i + 1] === '\n') i++
      if (i + 1 === text.length) break
    } else value += ch
  }
  for (const cells of rows) while (cells.length < width) cells.push('')
  return rows
}

type Cell = { row: number; col: number }
type Range = { first: Cell; last: Cell; columns?: number[] }
type View = {
  order?: number[]
  fields?: (number | undefined)[]
  endRow?: number
  columnName?: (index: number) => string
}

export function sheetRangeRows(order: number[], range: Range) {
  const a = order.indexOf(range.first.row)
  const b = order.indexOf(range.last.row)
  if (a < 0 || b < 0) return []
  return order.slice(Math.min(a, b), Math.max(a, b) + 1)
}

// The table follows the displayed row order. A chart projects a fixed set of source columns.
export function pasteSheetRange(data: DataTableData, anchor: Cell, block: string[][], view: View = {}): DataTableData {
  const { order, fields, endRow, columnName } = view
  const start = order ? order.indexOf(anchor.row) : anchor.row
  const width = block[0].length
  const cols = Array.from({ length: width }, (_, i) => {
    const col = fields ? fields[anchor.col + i] : anchor.col + i
    if (col === undefined || (fields && col >= data.columns.length))
      throw new Error('Paste within mapped chart columns.')
    return col
  })
  if (new Set(cols).size !== width) throw new Error('Multiple chart fields refer to the same column.')
  if (cols.every((c) => data.links?.[c])) throw new Error('Linked columns cannot be pasted into.')
  if (start < 0 || !data.rows[anchor.row] || (endRow !== undefined && start + block.length > endRow))
    throw new Error('Paste within the available rows.')
  const height = data.rows.length + Math.max(0, start + block.length - (order?.length ?? data.rows.length))
  const size = fields ? data.columns.length : Math.max(data.columns.length, anchor.col + width)
  if (size > 1024 || height * size > 1_000_000) throw new Error(tooLarge)
  const columns = data.columns.slice()
  const columnTypes = data.columnTypes?.slice()
  const links = data.links?.slice()
  while (columns.length < size) {
    const index = columns.length
    columns.push(columnName?.(index) ?? 'Column ' + (index + 1))
    if (columnTypes) columnTypes[index] = 'auto'
    if (links) links[index] = null
  }
  const rows = data.rows.slice()
  if (size > data.columns.length) {
    rows.forEach((row, i) => {
      rows[i] = row.concat(Array(size - data.columns.length).fill(''))
    })
  }
  block.forEach((values, i) => {
    const index = order ? (order[start + i] ?? rows.length) : start + i
    const row = rows[index]?.slice() ?? Array(size).fill('')
    cols.forEach((col, j) => {
      if (!links?.[col]) row[col] = values[j]
    })
    rows[index] = row
  })
  return { ...data, rows, columns, links, columnTypes }
}

export function sheetClipboard(
  data: DataTableData,
  display: string[][],
  selection: Range | undefined,
  view: View,
  editable: () => boolean,
  commit: (next: DataTableData) => void,
  error: (message: string) => void,
) {
  const selected = selection && view.order && !selection.columns ? sheetRangeRows(view.order, selection) : undefined
  const selectedRows = selected && new Set(selected)
  return (row: number, col: number) => {
    const inRange =
      selection &&
      (selectedRows ? selectedRows.has(row) : row >= selection.first.row && row <= selection.last.row) &&
      (selection.columns ? selection.columns.includes(col) : col >= selection.first.col && col <= selection.last.col)
    const anchor = inRange
      ? { row: selected?.[0] ?? selection.first.row, col: selection.columns?.[0] ?? selection.first.col }
      : { row, col }
    return {
      onCopyCapture(event: React.ClipboardEvent) {
        event.stopPropagation()
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
        event.preventDefault()
        const rows = inRange
          ? (selected ?? Array.from({ length: selection.last.row - selection.first.row + 1 }, (_, i) => anchor.row + i))
          : [row]
        const cols = inRange
          ? (selection.columns ?? Array.from({ length: selection.last.col - anchor.col + 1 }, (_, i) => anchor.col + i))
          : [col]
        const cells = rows.map((r) =>
          cols.map((c) => {
            const source = view.fields ? view.fields[c] : c
            return source === undefined ? '' : (display[r]?.[source] ?? '')
          }),
        )
        event.clipboardData.setData('text/plain', encodeSheetTSV(cells))
      },
      onPasteCapture(event: React.ClipboardEvent) {
        if (event.target instanceof HTMLSelectElement) return
        event.stopPropagation()
        if (!editable()) return event.preventDefault()
        const text = event.clipboardData.getData('text/plain')
        const input = event.target instanceof HTMLInputElement ? event.target : undefined
        // A click opens the cell input immediately. Only take over a block paste
        // before any editing, and never replace an active text selection.
        if (
          input &&
          (input.dataset.sheetEdited ||
            input.value !== data.rows[row]?.[view.fields?.[col] ?? col]?.replace(/[\r\n]/g, '') ||
            input.selectionStart !== input.selectionEnd ||
            !/[\t\r\n]/.test(text))
        )
          return
        try {
          if (!text) return event.preventDefault()
          const block = parseSheetTSV(text)
          if (input && block.length === 1 && block[0].length === 1) return
          event.preventDefault()
          const next = pasteSheetRange(data, input ? { row, col } : anchor, block, view)
          error('')
          if (input) {
            input.dataset.sheetPasted = 'true'
            ;(event.currentTarget as HTMLElement).focus({ preventScroll: true })
          }
          commit(next)
        } catch (reason) {
          event.preventDefault()
          error(reason instanceof Error ? reason.message : 'Unable to paste cells.')
        }
      },
    }
  }
}
