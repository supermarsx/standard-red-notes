import type { LexicalEditor } from 'lexical'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { sheetChannel, type SheetCell } from '../../Collaboration/SheetAwareness'
import { columnLetter } from './DataTableFormulas'

function address(cell: SheetCell) {
  return columnLetter(cell.col) + (cell.row + 1)
}

export function useSheetPresence(editor: LexicalEditor, id: string | undefined, rows: number, columns: number) {
  const channel = sheetChannel(editor)
  const snapshot = () => (id ? channel.peers.get(id) : undefined)
  const peers = useSyncExternalStore(channel.subscribe, snapshot, snapshot)?.filter(
    (peer) => peer.last.row < rows && peer.last.col < columns,
  )
  const root = useRef<HTMLElement | null>(null)
  function clear() {
    if (root.current) {
      channel.publish?.(root.current)
    }
  }
  useEffect(
    () => () => {
      if (root.current) {
        channel.publish?.(root.current)
      }
    },
    [channel, id, rows, columns],
  )
  function show(first: SheetCell, last = first, editing = false) {
    if (id && root.current) {
      channel.publish?.(root.current, {
        id,
        first: { row: first.row, col: first.col },
        last: { row: last.row, col: last.col },
        editing,
      })
    }
  }
  function capture(event: React.SyntheticEvent<HTMLElement>) {
    root.current = event.currentTarget
    if (
      event.target instanceof Element &&
      !event.target.closest('[data-sheet-cell],[data-sheet-source],[data-sheet-formula]')
    ) {
      clear()
    }
  }
  const container = {
    onPointerDownCapture: capture,
    onFocusCapture: capture,
    onBlur: (event: React.FocusEvent<HTMLElement>) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
        clear()
      }
    },
  }
  const labels = peers?.map(({ client, name, color, first, last, editing }) => {
    const range = address(first) + (address(first) === address(last) ? '' : ':' + address(last))
    return (
      <span
        key={client}
        data-srn-print-exclude="true"
        className="bg-default text-foreground inline-flex max-w-full items-center gap-1 rounded border px-1 text-xs"
        style={{ borderColor: color }}
      >
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
        <bdi className="max-w-32 truncate">{name}</bdi>
        {editing && <span>✎</span>}
        <span className="font-mono">{range}</span>
      </span>
    )
  })
  function marker(row: number, col: number) {
    const matches = peers?.filter(
      ({ first, last }) => row >= first.row && row <= last.row && col >= first.col && col <= last.col,
    )
    if (!matches?.length) {
      return null
    }
    return (
      <span aria-hidden="true" data-srn-print-exclude="true" className="pointer-events-none absolute inset-0 z-[1]">
        {matches.slice(0, 3).map(({ client, name, color, first, editing }, index) => (
          <span
            key={client}
            data-sheet-peer={client}
            className="absolute"
            style={{
              inset: index * 2,
              border: '2px ' + (editing ? 'solid' : 'dashed') + ' ' + color,
              backgroundColor: color + '12',
            }}
          >
            {index === 0 && row === first.row && col === first.col && (
              <bdi
                className="bg-default text-foreground absolute end-0 top-0 max-w-full -translate-y-1/2 truncate rounded border px-1 text-[10px] leading-tight"
                style={{ borderColor: color }}
              >
                {name}
              </bdi>
            )}
          </span>
        ))}
      </span>
    )
  }
  return { container, show, clear, labels, marker }
}
