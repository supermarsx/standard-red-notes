import type { LexicalEditor } from 'lexical'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { address, calculatedRows, columnLetter } from './DataTableFormulas'
import { formulaReferences } from './SpreadsheetTools'
import type { DataTableData } from './DataTableNode'

export const seriesColors = ['#2563eb', '#d97706', '#0d9488', '#9333ea']
type Cell = { row: number; col: number }
type Selection = { id: string; first: Cell; last: Cell; columns?: number[] }
function channel() {
  let value: Selection | undefined
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next?: Selection) => {
      value = next
      listeners.forEach((fn) => fn())
    },
    subscribe: (fn: () => void) => {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
  }
}
const channels = new WeakMap<LexicalEditor, ReturnType<typeof channel>>()
export function useSheetSelection(editor: LexicalEditor) {
  let state = channels.get(editor)
  if (!state) {
    state = channel()
    channels.set(editor, state)
  }
  return [useSyncExternalStore(state.subscribe, state.get, state.get), state.set] as const
}
function coordinate({ row, col }: Cell) {
  return columnLetter(col) + (row + 1)
}
function rectangle(a: Cell, b: Cell) {
  const first = { row: Math.min(a.row, b.row), col: Math.min(a.col, b.col) }
  const last = { row: Math.max(a.row, b.row), col: Math.max(a.col, b.col) }
  return { first, last }
}
export function useSheetBar(
  editor: LexicalEditor,
  data: DataTableData,
  id: string,
  setCell: (r: number, c: number, v: string) => void,
) {
  const [active, select] = useSheetSelection(editor)
  const selection = active?.id === id ? active : undefined
  const drag = useRef<Cell | null>(null)
  const moved = useRef(false)
  const [draft, setDraft] = useState<string>()
  useEffect(() => {
    if (!selection || selection.columns) setDraft(undefined)
  }, [selection])
  const target = selection?.first
  const current = target ? data.rows[target.row]?.[target.col] : undefined
  const value = draft ?? current ?? ''
  const refs = useMemo(
    () =>
      formulaReferences(value)
        .slice(0, 32)
        .map((token) => {
          const [first, last = first] = token.split(':').map(address)
          return { first, last, token }
        }),
    [value],
  )
  const preview = useMemo(() => {
    if (!target || current === undefined || !value.startsWith('=')) return
    const rows = data.rows.slice()
    rows[target.row] = [...rows[target.row]]
    rows[target.row][target.col] = value
    return calculatedRows(rows)[target.row][target.col]
  }, [current, data.rows, target, value])
  const invalid = !!preview && /^#(REF|CYCLE|VALUE|LIMIT)!$/.test(preview)
  function apply() {
    if (target && draft !== undefined && !invalid && current !== undefined && editor.isEditable()) {
      setCell(target.row, target.col, draft)
      setDraft(undefined)
    }
  }
  const range = selection
    ? coordinate(selection.first) +
      (coordinate(selection.first) === coordinate(selection.last) ? '' : ':' + coordinate(selection.last))
    : ''
  const bar = selection && current !== undefined && data.spreadsheet && (
    <div data-srn-print-exclude="true" className="flex w-full flex-wrap items-center gap-2 font-mono">
      <strong>{range}</strong>
      <input
        aria-label="Formula bar"
        className="bg-default border-border min-w-32 flex-1 rounded border p-1"
        list={'formulas-' + id}
        value={value}
        readOnly={!editor.isEditable()}
        aria-invalid={invalid}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Enter') {
            event.preventDefault()
            apply()
          }
          if (event.key === 'Escape') setDraft(undefined)
        }}
      />
      <datalist id={'formulas-' + id}>
        {['=SUM(', '=SUM(A1:A5)', '=A1+B1', ...data.columns.map((_, c) => '=' + columnLetter(c) + '1')].map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>
      <button type="button" disabled={invalid || draft === undefined} onClick={apply} aria-label="Apply formula">
        ✓
      </button>
      <button
        type="button"
        onClick={() => {
          setDraft(undefined)
          select()
        }}
        aria-label="Clear selection"
      >
        ×
      </button>
      {preview !== undefined && <output>{preview}</output>}
      {refs.map(({ token }, i) => (
        <span key={i} style={{ color: seriesColors[i % seriesColors.length] }}>
          {token}
        </span>
      ))}
      {selection.last.row + 1 < data.rows.length && editor.isEditable() && (
        <button
          type="button"
          title="Preview total in the cell below"
          onClick={() => {
            const first = { row: selection.last.row + 1, col: selection.first.col }
            select({ id, first, last: first })
            setDraft('=SUM(' + range + ')')
          }}
        >
          Σ SUM ↓
        </button>
      )}
    </div>
  )
  function props(row: number, col: number) {
    const cell = { row, col }
    const inside = ({ first, last }: { first: Cell; last: Cell }) =>
      row >= first.row && row <= last.row && col >= first.col && col <= last.col
    const ref = selection && !selection.columns ? refs.findIndex(inside) : -1
    const color =
      ref >= 0
        ? seriesColors[ref % seriesColors.length]
        : selection && inside(selection)
          ? selection.columns
            ? seriesColors[selection.columns.indexOf(col) % seriesColors.length]
            : '#64748b'
          : undefined
    return {
      'data-sheet-cell': coordinate(cell),
      style: color ? { outline: '2px solid ' + color, outlineOffset: -2 } : undefined,
      onPointerDown: (e: React.PointerEvent) => {
        if (!data.spreadsheet || e.button !== 0 || e.target instanceof HTMLInputElement) return
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        drag.current = cell
        moved.current = false
        setDraft(undefined)
        select({ id, first: cell, last: cell })
      },
      onPointerEnter: (e: React.PointerEvent) => {
        if (!drag.current || !(e.buttons & 1)) return
        moved.current = true
        select({ id, ...rectangle(drag.current, cell) })
      },
      onPointerCancel: () => {
        drag.current = null
      },
      onPointerUp: () => {
        drag.current = null
      },
      onClickCapture: (e: React.MouseEvent) => {
        if (moved.current && e.detail) {
          moved.current = false
          e.stopPropagation()
        }
      },
    }
  }
  return { bar, props, selection, select, setDraft }
}
