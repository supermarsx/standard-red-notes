import { useEffect, useRef, type PointerEvent } from 'react'
import { address, columnLetter } from './DataTableFormulas'
type Cell = { row: number; col: number }
type Range = { first: Cell; last: Cell }
export function extendRange(source: Range, cell: Cell): Range {
  const { first, last } = source
  const dx = Math.max(first.col - cell.col, cell.col - last.col, 0)
  const dy = Math.max(first.row - cell.row, cell.row - last.row, 0)
  return dy >= dx
    ? { first: { ...first, row: Math.min(first.row, cell.row) }, last: { ...last, row: Math.max(last.row, cell.row) } }
    : { first: { ...first, col: Math.min(first.col, cell.col) }, last: { ...last, col: Math.max(last.col, cell.col) } }
}

function translated(value: string, dr: number, dc: number) {
  if (!value.startsWith('=')) {
    return value
  }
  return value.replace(/\b[A-Z]+[1-9]\d*\b/gi, (ref) => {
    const { row, col } = address(ref.toUpperCase())
    if (row + dr < 0 || col + dc < 0 || !Number.isSafeInteger(col + dc) || !Number.isSafeInteger(row + dr)) {
      return '#REF!'
    }
    return columnLetter(col + dc) + (row + dr + 1)
  })
}

// Apply one drag to a fresh draft. Infer a linear series only when every
// selected value in the lane agrees. Mixed values repeat the original pattern.
export function fillRange(rows: string[][], source: Range, range: Range) {
  const horizontal = range.first.col !== source.first.col || range.last.col !== source.last.col
  const axis = horizontal ? 'col' : 'row'
  const other = horizontal ? 'row' : 'col'
  const start = source.first[axis],
    end = source.last[axis]
  const count = end - start + 1
  if (
    count <= 0 ||
    range.first.row < 0 ||
    range.first.col < 0 ||
    range.last.row >= rows.length ||
    range.last.col >= (rows[0]?.length ?? 0) ||
    (range.last.row - range.first.row + 1) * (range.last.col - range.first.col + 1) > 100000
  ) {
    return false
  }
  for (let lane = source.first[other]; lane <= source.last[other]; lane++) {
    const values = Array.from({ length: count }, (_, i) => (horizontal ? rows[lane][start + i] : rows[start + i][lane]))
    const step = Number(values[1]) - Number(values[0])
    const series =
      count > 1 &&
      values.every(
        (v, i) =>
          /^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v) &&
          Number.isFinite(Number(v)) &&
          Math.abs(Number(v) - (Number(values[0]) + step * i)) < 1e-10,
      )
    for (let dest = range.first[axis]; dest <= range.last[axis]; dest++) {
      if (dest >= start && dest <= end) {
        continue
      }
      const index = (((dest - start) % count) + count) % count
      const delta = dest - start - index
      const next = series
        ? String(Number((Number(values[0]) + step * (dest - start)).toPrecision(15)))
        : translated(values[index], horizontal ? 0 : delta, horizontal ? delta : 0)
      if (horizontal) {
        rows[lane][dest] = next
      } else {
        rows[dest][lane] = next
      }
    }
  }
  return true
}

export function SheetFill({ source, label, onFill }: { source: Range; label: string; onFill: (range: Range) => void }) {
  const drag = useRef<{ table: HTMLTableElement; pointer: number; range: Range; marked: Element[] } | undefined>(
    undefined,
  )
  useEffect(() => () => clear(), [])
  function clear() {
    drag.current?.marked.forEach((cell) => cell.removeAttribute('data-fill-preview'))
    drag.current = undefined
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current
    if (!state || event.pointerId !== state.pointer) {
      return
    }
    const target = event.currentTarget.ownerDocument
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest('td[data-sheet-cell]')
    if (!target || target.closest('table') !== state.table) {
      return
    }
    const range = extendRange(source, address(target.getAttribute('data-sheet-cell')!))
    if (
      range.first.row === state.range.first.row &&
      range.first.col === state.range.first.col &&
      range.last.row === state.range.last.row &&
      range.last.col === state.range.last.col
    ) {
      return
    }
    state.range = range
    state.marked.forEach((cell) => cell.removeAttribute('data-fill-preview'))
    state.marked = []
    for (const cell of state.table.querySelectorAll('td[data-sheet-cell]')) {
      const { row, col } = address(cell.getAttribute('data-sheet-cell')!)
      if (row >= range.first.row && row <= range.last.row && col >= range.first.col && col <= range.last.col) {
        cell.setAttribute('data-fill-preview', '')
        state.marked.push(cell)
      }
    }
  }
  return (
    <button
      type="button"
      className="srn-sheet-fill"
      title={label}
      aria-label={label}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return
        }
        event.preventDefault()
        event.stopPropagation()
        const table = event.currentTarget.closest('table')
        if (!table) {
          return
        }
        const editing = table.ownerDocument.activeElement
        if (editing instanceof HTMLInputElement) {
          editing.blur()
        }
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { table, pointer: event.pointerId, range: source, marked: [] }
      }}
      onPointerMove={move}
      onLostPointerCapture={clear}
      onPointerCancel={clear}
      onPointerUp={(event) => {
        if (drag.current?.pointer !== event.pointerId) {
          return
        }
        move(event)
        const { range } = drag.current
        clear()
        if (range !== source) {
          onFill(range)
        }
      }}
      onClick={(event) => event.stopPropagation()}
    />
  )
}
