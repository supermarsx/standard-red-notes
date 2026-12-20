import type { LexicalEditor, NodeKey } from 'lexical'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { $collectOtherTables, DataTableNode } from './DataTableNode'
import { LinkedChartGrid } from './LinkedChartGrid'
import { useSheetSelection } from './SheetSelection'
import { columnLetter } from './DataTableFormulas'
import {
  zeroChartRow,
  validTableLink,
  linkedMermaidSource,
  MermaidTableLink,
  numericDiagram,
} from './MermaidTableSource'

export function useMermaidTable(
  editor: LexicalEditor,
  key: NodeKey,
  source: string,
  link: MermaidTableLink | undefined,
  editable: boolean,
  change: (next?: MermaidTableLink) => void,
) {
  const { t } = useTranslation('editor')
  const kind = numericDiagram(source)
  const enabled = !!link || (!!kind && editable)
  const [tables, setTables] = useState<ReturnType<typeof $collectOtherTables>>([])
  useEffect(() => {
    if (!enabled || !editor.hasNodes([DataTableNode])) {
      return
    }
    const refresh = () => setTables(editor.getEditorState().read(() => $collectOtherTables(key)))
    refresh()
    return editor.registerMutationListener(DataTableNode, refresh, { skipInitialization: true })
  }, [editor, key, enabled])
  const matches = tables.filter((table) => table.id === link?.id)
  const table = matches.length === 1 ? matches[0] : undefined
  const preview = useMemo(
    () => (!link ? source : table ? (linkedMermaidSource(source, table, link) ?? '') : ''),
    [source, table, link],
  )
  const [picked, select] = useSheetSelection(editor)
  const selectedTable = picked && !picked.columns && tables.find((t) => t.id === picked.id)
  if (!enabled || (!link && !tables.length)) {
    return { preview, controls: null, grid: null, tracePoint: undefined }
  }
  const flow = kind === 'sankey'
  const fields: ['label' | 'extra' | 'value' | 'categoryColumn', string][] = [
    ['label', t(flow ? 'dataTableSankeyFrom' : 'dataTableLabels')],
    ['value', kind === 'quadrantChart' ? 'X' : t('dataTableValue')],
  ]
  if (flow) {
    fields.splice(1, 0, ['extra', t('dataTableSankeyTo')])
    fields.push(['categoryColumn', t('dataTableSankeyCategory')])
  }
  if (kind === 'quadrantChart') {
    fields.push(['extra', 'Y'])
  }
  if (kind === 'xychart') {
    fields.push(['extra', t('dataTableLine')])
  }
  const mapped = link ? [link.label, link.value, ...(link.extra === undefined ? [] : [link.extra])] : []
  if (flow && link?.categoryColumn !== undefined) {
    mapped.push(link.categoryColumn)
  }
  const points =
    table && link
      ? table.rows
          .map((cells, row) => ({ cells, row }))
          .filter(
            ({ cells, row }) =>
              row + 1 >= (link.startRow ?? 1) &&
              row + 1 <= (link.endRow ?? Infinity) &&
              mapped.some((c) => cells[c]?.trim()) &&
              !zeroChartRow(cells, link, kind),
          )
      : []
  function highlight(row?: number) {
    if (!link || !table) {
      return
    }
    select({
      id: link.id,
      columns: mapped,
      first: { row: row ?? (link.startRow ?? 1) - 1, col: Math.min(...mapped) },
      last: { row: row ?? (link.endRow ?? table.rows.length) - 1, col: Math.max(...mapped) },
    })
  }
  function tracePoint(event: React.MouseEvent) {
    if (!link || !preview || !(event.target instanceof Element)) {
      return
    }
    const svg = event.target.closest('svg')
    if (!svg?.closest('[data-mermaid-svg-host]')) {
      return
    }
    const group = event.target.closest('.treemapLeafGroup,.data-point,.venn-circle,.legend')
    const label = (group?.querySelector('text') ?? event.target.closest('text'))?.textContent
      ?.trim()
      .replace(/ \[[^\]]+\]$/, '')
    let point = points.find((p) => p.cells[link.label]?.trim() === label)
    if (kind === 'pie' && event.target.matches('path.pieCircle')) {
      point = points[Array.from(svg.querySelectorAll('path.pieCircle')).indexOf(event.target)]
    }
    if (kind === 'xychart' && event.target.matches('.bar-plot-0 rect')) {
      point = points[Array.from(svg.querySelectorAll('.bar-plot-0 rect')).indexOf(event.target)]
    }
    if (kind === 'journey' && event.target.matches('rect.task')) {
      point = points[Array.from(svg.querySelectorAll('rect.task')).indexOf(event.target)]
    }
    if (kind === 'pie' && event.target.matches('text.slice')) {
      point = points[Array.from(svg.querySelectorAll('text.slice')).indexOf(event.target)]
    }
    if (point) {
      highlight(point.row)
    }
  }
  const selectStyle = 'border-border bg-default text-foreground max-w-36 rounded border px-1 py-1'
  const controls = (
    <div
      data-srn-print-exclude="true"
      className="text-passive-1 border-border flex flex-wrap items-center gap-2 border-b px-2 py-1 text-xs"
    >
      {editable &&
        selectedTable &&
        picked &&
        picked.last.col - picked.first.col >= (flow || kind === 'quadrantChart' ? 2 : 1) && (
          <button
            type="button"
            className="text-info underline"
            onClick={() =>
              change({
                id: picked.id,
                label: picked.first.col,
                value: picked.first.col + (flow ? 2 : 1),
                extra: flow
                  ? picked.first.col + 1
                  : kind === 'quadrantChart' || (kind === 'xychart' && picked.last.col >= picked.first.col + 2)
                    ? picked.first.col + 2
                    : undefined,
                startRow: picked.first.row + 1,
                endRow: picked.last.row + 1,
              })
            }
          >
            Link {columnLetter(picked.first.col)}
            {picked.first.row + 1}–{columnLetter(picked.last.col)}
            {picked.last.row + 1}
          </button>
        )}
      {editable && (
        <>
          <label className="flex items-center gap-1">
            {t('dataTableSankeyTable')}
            <select
              aria-label={t('dataTableSankeyTable')}
              className={selectStyle}
              value={link?.id ?? ''}
              onChange={(event) => {
                const id = event.target.value
                if (!id) {
                  change()
                  return
                }
                const extra = flow
                  ? 1
                  : kind === 'quadrantChart' ||
                      (kind === 'xychart' &&
                        /^\s*line\s*\[/m.test(source) &&
                        /^\s*bar\s*\[/m.test(source) &&
                        (tables.find((item) => item.id === id)?.columns.length ?? 0) > 2)
                    ? 2
                    : undefined
                change({ id, label: 0, value: flow ? 2 : 1, extra })
              }}
            >
              <option value="">{t('mermaidBlockSource')}</option>
              {link && !table && (
                <option disabled value={link.id}>
                  {t('dataTableSankeyMissing')}
                </option>
              )}
              {tables.map((item, i) => (
                <option
                  key={i}
                  value={item.id}
                  disabled={tables.some((other) => other !== item && other.id === item.id)}
                >
                  {i + 1} · {item.columns.map((name, c) => name || columnLetter(c)).join(' · ')}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      {table && link && (
        <>
          {editable &&
            (['startRow', 'endRow'] as const).map((field) => (
              <label key={field}>
                {field === 'startRow' ? 'From row' : 'Through row'}{' '}
                <input
                  type="number"
                  min={1}
                  max={table.rows.length}
                  placeholder={field === 'startRow' ? '1' : String(table.rows.length)}
                  className={selectStyle + ' w-16'}
                  value={link[field] ?? ''}
                  onChange={(event) => {
                    const next = { ...link, [field]: event.target.value ? Number(event.target.value) : undefined }
                    if (validTableLink(next)) {
                      change(next)
                    }
                  }}
                />
              </label>
            ))}
          <button type="button" className="text-info underline" onClick={() => highlight()}>
            Highlight source
          </button>
          <select
            aria-label="Trace data point"
            value=""
            className={selectStyle}
            onChange={(event) => highlight(Number(event.target.value))}
          >
            <option value="" disabled>
              Trace data point
            </option>
            {points.slice(0, 500).map(({ cells, row }) => (
              <option key={row} value={row}>
                {row + 1} · {mapped.map((c) => cells[c]).join(' · ')}
              </option>
            ))}
          </select>
        </>
      )}
      {table && link && editable && (
        <button
          type="button"
          className="text-info hover:bg-contrast rounded px-2 py-1"
          onClick={() => change({ ...link, hideGrid: !link.hideGrid })}
        >
          {t(link.hideGrid ? 'dataTableShow' : 'dataTableHide')}
        </button>
      )}
      {editable && (
        <details className="w-full">
          <summary className="cursor-pointer">Linking guide</summary>
          Drag across spreadsheet cells, then choose Link here. Use the first column for labels and the next for values.
          Sankey uses source, destination and weight. Optionally select a category column to group flows between source
          and destination. Quadrants use a label and X and Y between 0 and 1. Leave the last row blank to include new
          rows. Choose Highlight source to check the mapping. The preview follows recalculation.
        </details>
      )}
      {link && !preview && <span role="status">{t(table ? 'mermaidTableInvalid' : 'dataTableSankeyMissing')}</span>}
    </div>
  )
  const grid =
    table && link && !link.hideGrid ? (
      <LinkedChartGrid
        key={table.sourceKey}
        editor={editor}
        table={table}
        fields={fields}
        link={link}
        change={change}
        highlight={highlight}
        editable={editable}
        optionalExtra={kind === 'xychart'}
      />
    ) : null
  return { preview, controls, tracePoint, grid }
}
