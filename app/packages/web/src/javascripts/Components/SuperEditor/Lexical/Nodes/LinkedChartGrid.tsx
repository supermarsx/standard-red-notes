import { $getNodeByKey, HISTORY_PUSH_TAG, type LexicalEditor } from 'lexical'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { columnLetter } from './DataTableFormulas'
import { $isDataTableNode, type SourceTable } from './DataTableNode'
import type { MermaidTableLink } from './MermaidTableSource'
import { rectangle, seriesColors, useSheetSelection } from './SheetSelection'
import { sheetClipboard } from './SheetClipboard'
import { useSheetPresence } from './SheetPresence'

const fieldColors = { label: 0, value: 1, extra: 2, categoryColumn: 3 }
type Field = keyof typeof fieldColors
type Edit = { row: number; col: number; draft: string; original: SourceTable }

export function LinkedChartGrid({
  editor,
  table,
  link,
  fields,
  change,
  highlight,
  editable,
  optionalExtra,
}: {
  optionalExtra: boolean
  editor: LexicalEditor
  table: SourceTable
  link: MermaidTableLink
  fields: [Field, string][]
  change: (link: MermaidTableLink) => void
  highlight: (row: number) => void
  editable: boolean
}) {
  const { t } = useTranslation('editor')
  const [active] = useSheetSelection(editor)
  const presence = useSheetPresence(editor, table.raw.id, table.rows.length, table.columns.length)
  const [edit, setEdit] = useState<Edit>()
  const [error, setError] = useState('')
  const [page, setPage] = useState(0)
  const start = (link.startRow ?? 1) - 1
  const end = Math.min(link.endRow ?? table.rows.length, table.rows.length)
  const pageSize = 25
  const last = Math.max(0, Math.ceil((end - start) / pageSize) - 1)
  const current = Math.min(page, last)
  const offset = start + current * pageSize
  const drag = useRef<{ row: number; col: number } | null>(null)
  const [range, setRange] = useState<ReturnType<typeof rectangle>>()
  const clipboard = sheetClipboard(
    table.raw, table.rows, range,
    { fields: fields.map(([field]) => link[field]), endRow: link.endRow },
    () => editable && editor.isEditable(),
    (next) => {
      setEdit(undefined)
      editor.update(() => {
        const node = $getNodeByKey(table.sourceKey)
        if (!$isDataTableNode(node) || node.getData() !== table.raw || (edit && edit.original.raw !== table.raw)) {
          setError('Source changed. Review the current values and paste again.')
          return
        }
        node.setData(next)
      }, { tag: HISTORY_PUSH_TAG })
    },
    setError,
  )
  function save() {
    if (!edit || !editable || !editor.isEditable()) {
      return
    }
    const { original, row, col, draft } = edit
    setEdit(undefined)
    if (draft === original.raw.rows[row][col]) {
      return
    }
    editor.update(() => {
      const node = $getNodeByKey(original.sourceKey)
      if (!$isDataTableNode(node) || node.getData() !== original.raw) {
        setError('Source changed. Review the current value and edit again.')
        return
      }
      const rows = original.raw.rows.slice()
      rows[row] = rows[row].slice()
      rows[row][col] = draft
      node.setData({ ...original.raw, rows })
    })
  }
  return (
    <div {...presence.container} className="min-w-0 p-2 text-xs" data-srn-print-exclude="true">
      <div className="mb-1 flex items-center justify-between gap-2">
        <strong>Linked data</strong>
        {presence.labels}
        <span className="text-passive-1 tabular-nums">
          {offset + 1}–{Math.min(offset + pageSize, end)} / {table.rows.length}
        </span>
        {!!last && (
          <div>
            <button
              type="button"
              className="px-2"
              aria-label="Previous data rows"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              ‹
            </button>
            <button
              type="button"
              className="px-2"
              aria-label="Next data rows"
              disabled={current === last}
              onClick={() => setPage(current + 1)}
            >
              ›
            </button>
          </div>
        )}
      </div>
      <div className="border-border max-h-64 overflow-auto rounded border">
        <table aria-label="Linked chart data" className="w-full border-collapse text-start text-xs tabular-nums">
          <thead className="bg-contrast sticky top-0">
            <tr>
              <th scope="col" className="px-2">
                #
              </th>
              {fields.map(([field, name]) => {
                const col = link[field]
                return (
                  <th
                    scope="col"
                    key={field}
                    className="border-border border-s p-1 text-start"
                    style={{
                      borderTop: '3px solid ' + seriesColors[fieldColors[field]],
                    }}
                  >
                    <span className="block px-1">{name}</span>
                    {editable ? (
                      <select
                        aria-label={name}
                        className="bg-default border-border mt-1 w-full max-w-40 min-w-20 rounded border px-1 py-1 font-normal"
                        value={col !== undefined && col < table.columns.length ? col : ''}
                        onChange={(event) =>
                          change({
                            ...link,
                            [field]: event.target.value === '' ? undefined : Number(event.target.value),
                          })
                        }
                      >
                        <option
                          value=""
                          disabled={field !== 'categoryColumn' && (field !== 'extra' || !optionalExtra)}
                        >
                          {field === 'categoryColumn' ? t('dataTableSankeyUngrouped') : '—'}
                        </option>
                        {table.columns.map((label, i) => (
                          <option
                            key={i}
                            value={i}
                            disabled={field === 'categoryColumn' && [link.label, link.value, link.extra].includes(i)}
                          >
                            {columnLetter(i)} {label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      col !== undefined && (
                        <span>
                          {columnLetter(col)} {table.columns[col]}
                        </span>
                      )
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {table.rows.slice(offset, offset + pageSize).map((cells, i) => {
              const row = i + offset
              const marked = active?.id === link.id && row >= active.first.row && row <= active.last.row
              return (
                <tr key={row} className={marked ? 'bg-info-backdrop' : 'hover:bg-contrast'}>
                  <th scope="row" className="bg-contrast border-border border-t">
                    <button
                      type="button"
                      className="text-info px-2 py-1"
                      title="Highlight source"
                      onClick={() => highlight(row)}
                    >
                      {row + 1}
                    </button>
                  </th>
                  {fields.map(([field], index) => {
                    const col = link[field]
                    if (col === undefined || col >= table.columns.length) {
                      return <td key={field} className="border-border border-s border-t" />
                    }
                    const address = columnLetter(col) + (row + 1)
                    const raw = table.raw.rows[row][col] ?? ''
                    const formula = table.spreadsheet && raw.startsWith('=')
                    return (
                      <td
                        key={field}
                        className="border-border relative border-s border-t"
                        data-sheet-source={address}
                        {...clipboard(row, index)}
                        tabIndex={-1}
                        style={range && row >= range.first.row && row <= range.last.row &&
                          index >= range.first.col && index <= range.last.col
                          ? { outline: '2px solid #64748b', outlineOffset: -2 } : undefined}
                        onPointerDown={(event) => {
                          if (event.button !== 0 || event.target instanceof HTMLInputElement) return
                          event.currentTarget.focus({ preventScroll: true })
                          drag.current = { row, col: index }
                          setRange(undefined)
                        }}
                        onPointerEnter={(event) => {
                          if (drag.current && event.buttons & 1) setRange(rectangle(drag.current, { row, col: index }))
                        }}
                        onPointerUp={() => { drag.current = null }}
                        onPointerCancel={() => { drag.current = null }}
                        onClickCapture={(event) => {
                          if (range && event.detail) event.stopPropagation()
                        }}
                        onFocus={(event) =>
                          presence.show({ row, col }, { row, col }, event.target instanceof HTMLInputElement)
                        }
                      >
                        {presence.marker(row, col)}
                        {edit?.row === row && edit.col === col && editable ? (
                          <input
                            autoFocus
                            aria-label={'Edit ' + address}
                            className="bg-default text-foreground w-full min-w-16 px-2 py-1 font-mono"
                            value={edit.draft}
                            onChange={(event) => {
                              event.currentTarget.dataset.sheetEdited = 'true'
                              setEdit({ ...edit, draft: event.target.value })
                            }}
                            onBlur={(event) => {
                              if (!event.currentTarget.dataset.sheetPasted) save()
                            }}
                            onKeyDown={(event) => {
                              event.stopPropagation()
                              if (event.nativeEvent.isComposing) {
                                return
                              }
                              if (event.key === 'Enter' || event.key === 'Escape') {
                                presence.clear()
                              }
                              if (event.key === 'Enter') {
                                event.preventDefault()
                                save()
                              }
                              if (event.key === 'Escape') {
                                event.preventDefault()
                                setEdit(undefined)
                              }
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            aria-label={'Source ' + address}
                            title={address + ' · ' + raw}
                            className={
                              'block w-full max-w-56 truncate px-2 py-1 ' +
                              (field === 'label' ? 'text-start' : 'text-end')
                            }
                            onClick={() => {
                              if (!editable || table.links?.[col]) {
                                return highlight(row)
                              }
                              setError('')
                              setEdit({ col, row, draft: raw, original: table })
                            }}
                          >
                            {formula && <span className="text-info me-1">ƒx</span>}
                            {cells[col] || ' '}
                          </button>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {error && <p role="alert">{error}</p>}
      <p className="text-passive-1 mt-1">
        {editable ? 'Edit a value here to update its source. ' : ''}Select a row number to find it in the table.
      </p>
    </div>
  )
}
