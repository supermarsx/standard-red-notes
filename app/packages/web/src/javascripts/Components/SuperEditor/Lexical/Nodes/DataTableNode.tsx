import * as React from 'react'
import { useTranslation } from 'react-i18next'
import i18next from 'i18next'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  $getNodeByKey,
  $getRoot,
  $isElementNode,
  HISTORY_PUSH_TAG,
  DecoratorNode,
  EditorConfig,
  LexicalEditor,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import Icon from '@/Components/Icon/Icon'
import {
  ColumnType,
  ColumnTypeSetting,
  COLUMN_TYPES,
  compareCellValues,
  createDataTableCellFormatter,
  detectColumnType,
  formatCellValue,
} from './DataTableCellTypes'
import { ChartExportActions } from './ChartExportActions'
import { ObjectRibbon, RibbonGroup } from './ObjectRibbon'
import { ObjectFrame, ObjectLayoutControls, type ObjectLayout } from './ObjectLayout'
import './DataTableLayout.scss'
import { SheetFill, fillRange } from './SheetFill'
import { useSheetBar } from './SheetSelection'
import { sheetClipboard } from './SheetClipboard'
import { useSheetCellContextMenu } from './SheetCellContextMenu'
import { calculatedRows, columnLetter } from './DataTableFormulas'
import { sankeyConfig } from './DataTableSankey'
import DataTableChart, { DataTableChartConfig, DataTableChartType } from './DataTableChart'
import {
  buildTableMap,
  effectiveKeyColumn,
  IdentifiedTable,
  linkConfigAt,
  LinkColumnConfig,
  linkedTargetIds,
  linkOptionsFor,
  resolveLink,
} from './dataTableRelations'
import {
  PrintableDataTableSnapshot,
  registerPrintableDataTable,
  unregisterPrintableDataTable,
} from './PrintableDataTableRegistry'

export type DataTableData = {
  /**
   * Stable identity for this table, used as the target of foreign-key links
   * from other tables in the same document. Assigned lazily & deterministically
   * from the Lexical node key (see ensureTableId) — never regenerated per render
   * and persisted via importJSON/exportJSON. Optional for backward compatibility.
   */
  id?: string
  columns: string[]
  rows: string[][]
  spreadsheet?: boolean
  hideSource?: boolean
  tableLayout?: ObjectLayout
  chartLayout?: ObjectLayout
  tableStyle?: Partial<Record<'banded' | 'compact' | 'wrap' | 'freeze' | 'noGrid', boolean>>
  /** Per-column type override; 'auto' (or missing) means infer from the data. */
  columnTypes?: ColumnTypeSetting[]
  /** Index of the primary/label column for this table; defaults to 0. */
  keyColumn?: number
  /**
   * Per-column foreign-key configs, a sparse array parallel to `columns`.
   * A non-null entry turns that column into a "link" column whose cells store
   * the key value of a row in another table (`targetTableId`).
   */
  links?: (LinkColumnConfig | null)[]
  /** Optional chart built from the columns. */
  chart?: DataTableChartConfig | null
  /** Rows per page; 0 means show all. */
  rowsPerPage?: number
}

const DEFAULT_DATATABLE: DataTableData = {
  columns: ['Name', 'Status', 'Notes'],
  rows: [
    ['', '', ''],
    ['', '', ''],
  ],
}

function clone(data: DataTableData): DataTableData {
  return {
    id: data.id,
    spreadsheet: data.spreadsheet,
    ...(data.hideSource && { hideSource: true }),
    ...(data.tableLayout && { tableLayout: { ...data.tableLayout } }),
    ...(data.chartLayout && { chartLayout: { ...data.chartLayout } }),
    ...(data.tableStyle && { tableStyle: { ...data.tableStyle } }),
    columns: [...data.columns],
    rows: data.rows.map((r) => [...r]),
    columnTypes: data.columnTypes ? [...data.columnTypes] : undefined,
    keyColumn: data.keyColumn,
    links: data.links ? data.links.map((l) => (l ? { ...l } : l)) : undefined,
    chart: data.chart ? { ...data.chart, yColumns: [...data.chart.yColumns] } : data.chart,
    rowsPerPage: data.rowsPerPage,
  }
}

/**
 * Deterministically derive a stable table id from a Lexical node key. Node keys
 * are unique within a document and stable across renders, so this yields a
 * persistable id without any randomness or Date usage during render.
 */
const tableIdFromNodeKey = (nodeKey: NodeKey): string => `dt-${nodeKey}`

const setLinkConfig = (data: DataTableData, col: number, config: LinkColumnConfig | null): void => {
  const links = data.links ? [...data.links] : new Array<LinkColumnConfig | null>(data.columns.length).fill(null)
  while (links.length < data.columns.length) {
    links.push(null)
  }
  links[col] = config
  data.links = links
}

/**
 * Collect every DataTableNode's data in the current document (depth-first scan
 * of $getRoot), excluding the table identified by `selfKey`. Cross-NOTE linking
 * is out of scope: only tables in this editor document are returned. Must be
 * called inside an editor read/update.
 */
export type SourceTable = IdentifiedTable & DataTableData & { sourceKey: NodeKey; raw: DataTableData }
export function $collectOtherTables(selfKey: NodeKey): SourceTable[] {
  const out: SourceTable[] = []
  const visit = (node: LexicalNode): void => {
    if ($isDataTableNode(node) && node.getKey() !== selfKey) {
      const d = node.getData()
      const id = d.id ?? tableIdFromNodeKey(node.getKey())
      out.push({ ...d, id, sourceKey: node.getKey(), raw: d, rows: d.spreadsheet ? calculatedRows(d.rows) : d.rows })
    }
    if ($isElementNode(node)) {
      node.getChildren().forEach(visit)
    }
  }
  visit($getRoot())
  return out
}

const typeSettingAt = (data: DataTableData, col: number): ColumnTypeSetting => data.columnTypes?.[col] ?? 'auto'

const setTypeSetting = (data: DataTableData, col: number, setting: ColumnTypeSetting): void => {
  const types = data.columnTypes
    ? [...data.columnTypes]
    : new Array<ColumnTypeSetting>(data.columns.length).fill('auto')
  while (types.length < data.columns.length) {
    types.push('auto')
  }
  types[col] = setting
  data.columnTypes = types
}

const TYPE_LABEL_KEY: Record<ColumnType, string> = {
  text: 'dataTableText',
  number: 'dataTableNumber',
  currency: 'dataTableCurrency',
  date: 'dataTableDate',
  boolean: 'dataTableBoolean',
}

// Zero represents the unpaginated "All" option.
const PAGE_SIZES = [10, 25, 50, 100, 0]

/** Build the complete semantic print model without touching on-screen paging. */
export function getDataTablePrintSnapshot(
  data: DataTableData,
  tableMap?: ReadonlyMap<string, IdentifiedTable>,
  formatValue: (raw: string, type: ColumnType) => string = formatCellValue,
): PrintableDataTableSnapshot {
  const rows = data.spreadsheet ? calculatedRows(data.rows) : data.rows
  const effectiveTypes = data.columns.map((_, columnIndex) => {
    const setting = typeSettingAt(data, columnIndex)
    return setting === 'auto' ? detectColumnType(rows.map((row) => row[columnIndex] ?? '')) : setting
  })

  return {
    columns: [...data.columns],
    rows: rows.map((row) =>
      data.columns.map((_, columnIndex) => {
        const raw = row[columnIndex] ?? ''
        const link = linkConfigAt(data.links, columnIndex)
        return link && tableMap
          ? resolveLink(raw, link, tableMap).display
          : formatValue(raw, effectiveTypes[columnIndex] ?? 'text')
      }),
    ),
  }
}

/** Overlay the value of a cell currently being edited but not yet blurred/saved. */
export function applyLiveDataTableEdits(
  snapshot: PrintableDataTableSnapshot,
  element: HTMLElement,
): PrintableDataTableSnapshot {
  element
    .querySelectorAll<HTMLInputElement>('[data-srn-datatable-row-index][data-srn-datatable-column-index]')
    .forEach((input) => {
      const rowIndex = Number(input.dataset.srnDatatableRowIndex)
      const columnIndex = Number(input.dataset.srnDatatableColumnIndex)
      if (
        Number.isInteger(rowIndex) &&
        Number.isInteger(columnIndex) &&
        snapshot.rows[rowIndex]?.[columnIndex] !== undefined
      ) {
        snapshot.rows[rowIndex][columnIndex] = input.value
      }
    })
  return snapshot
}

/**
 * The column-sort affordance, previously the bare characters U+25B2 / U+25BC /
 * U+21C5. It carries three distinct states (ascending, descending, unsorted),
 * so the state is named on the owning <button>'s aria-label (see the header
 * markup) and the glyph itself stays decorative — a control's accessible name
 * belongs on the control, and labelling the <svg> too would duplicate it into
 * the computed name.
 *
 * Deliberately three separate branches with *literal* `type` props rather than
 * one computed `type={expression}`: IconNameCoverage.spec.ts only sweeps Icon
 * tags whose type is a string literal, and a name it cannot see is a name that
 * ships as visible text on a mapping miss. (That sweep parses this file with a
 * regex, so do not write a sample Icon tag in a comment here — it would be
 * collected as a real usage.)
 */
function SortIndicatorIcon({ direction }: { direction: 'asc' | 'desc' | null }): React.JSX.Element {
  if (direction === 'asc') {
    return <Icon type="arrows-sort-up" size="small" />
  }
  if (direction === 'desc') {
    return <Icon type="arrows-sort-down" size="small" />
  }
  return <Icon type="arrows-vertical" size="small" />
}

/**
 * Cell renderer for a "link" (foreign-key) column. Resolves the stored key
 * against the target table: shows the resolved label as a clickable chip when
 * matched (scrolls to the target), or the raw text when unmatched
 * (semi-structured fallback). Editing offers a dropdown of the target table's
 * rows by label plus a free-text fallback.
 */
function LinkCell({
  raw,
  config,
  tableMap,
  isEditing,
  onStartEdit,
  onCommit,
  onCancel,
  onScrollToTable,
  rowIndex,
  columnIndex,
}: {
  raw: string
  config: LinkColumnConfig
  tableMap: ReadonlyMap<string, IdentifiedTable>
  isEditing: boolean
  onStartEdit: () => void
  onCommit: (value: string) => void
  onCancel: () => void
  onScrollToTable: (targetId: string) => void
  rowIndex: number
  columnIndex: number
}): React.JSX.Element {
  const { t } = useTranslation('editor')
  const target = tableMap.get(config.targetTableId)
  const resolution = resolveLink(raw, config, tableMap)
  const options = target ? linkOptionsFor(target, config) : []

  if (isEditing) {
    return (
      <div className="bg-contrast flex flex-col gap-1 p-1">
        {options.length > 0 && (
          <select
            aria-label={t('dataTablePickRow')}
            autoFocus
            className="border-border bg-default text-foreground focus:border-info w-full rounded border px-1 py-0.5 outline-none"
            defaultValue={options.some((o) => o.value === raw) ? raw : ''}
            onChange={(e) => onCommit(e.target.value)}
          >
            <option value="">{t('dataTablePickRow')}</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
        <input
          data-srn-datatable-column-index={columnIndex}
          data-srn-datatable-row-index={rowIndex}
          className="border-border bg-default text-foreground focus:border-info w-full rounded border px-1 py-0.5 outline-none"
          placeholder={t('dataTableTypeKey')}
          defaultValue={raw}
          autoFocus={options.length === 0}
          onBlur={(e) => onCommit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              onCommit((e.target as HTMLInputElement).value)
            } else if (e.key === 'Escape') {
              onCancel()
            }
          }}
        />
      </div>
    )
  }

  if (raw.trim().length === 0) {
    return (
      <button
        type="button"
        className="text-passive-2 hover:bg-contrast block w-full px-2 py-1 text-start outline-none"
        aria-label={t('dataTableEditLink')}
        onClick={onStartEdit}
      >
        {' '}
      </button>
    )
  }

  return (
    <button
      type="button"
      className="hover:bg-contrast flex w-full items-center gap-1 px-2 py-1 text-start outline-none"
      onClick={onStartEdit}
      onDoubleClick={() => resolution.matched && onScrollToTable(config.targetTableId)}
      title={t(resolution.matched ? 'dataTableLinkedRow' : 'dataTableUnresolved')}
    >
      {resolution.matched ? (
        <span className="bg-info-backdrop text-info inline-flex items-center gap-1 rounded px-1.5 py-px">
          {/*
           * Decorative: the resolved row label sits immediately after it and the
           * enclosing button's title already says "Linked row", so naming the
           * glyph as well would only repeat them.
           */}
          <Icon type="link" size="small" className="flex-shrink-0" />
          <bdi>{resolution.display}</bdi>
        </span>
      ) : (
        <span className="text-foreground decoration-passive-2 underline decoration-dotted" dir="auto">
          {resolution.display}
        </span>
      )}
    </button>
  )
}

/** Exported only so render specs can mount the real widget (cf. GanttChartComponent). */
export function DataTableComponent({ data, nodeKey }: { data: DataTableData; nodeKey: NodeKey }): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const numberFormat = useMemo(() => new Intl.NumberFormat(locale), [locale])
  const formatValue = useMemo(() => {
    const labels = { yes: t('common:yes'), no: t('common:no') }
    return createDataTableCellFormatter(locale, labels)
  }, [locale, t])

  const mutate = useCallback(
    (fn: (draft: DataTableData) => void) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isDataTableNode(node)) {
          const draft = clone(node.getData())
          fn(draft)
          node.setData(draft)
        }
      })
    },
    [editor, nodeKey],
  )

  // Lazily assign a stable, deterministic id (derived from the node key) the
  // first time this table is rendered without one. Runs once; never per render.
  useEffect(() => {
    if (data.id) {
      return
    }
    editor.update(() => {
      const node = $getNodeByKey(nodeKey)
      if ($isDataTableNode(node) && !node.getData().id) {
        const draft = clone(node.getData())
        draft.id = tableIdFromNodeKey(nodeKey)
        node.setData(draft)
      }
    })
  }, [editor, nodeKey, data.id])

  // Other data tables in this document, refreshed when the editor changes, used
  // to resolve foreign-key links. Cross-note linking is out of scope (v1).
  const [otherTables, setOtherTables] = useState<(IdentifiedTable & DataTableData)[]>([])
  useEffect(() => {
    const read = () => setOtherTables(editor.getEditorState().read(() => $collectOtherTables(nodeKey)))
    read()
    return editor.registerUpdateListener(read)
  }, [editor, nodeKey])

  const tableMap = useMemo(() => buildTableMap(otherTables), [otherTables])
  const printDataRef = useRef(data)
  printDataRef.current = data
  const printFormatRef = useRef(formatValue)
  printFormatRef.current = formatValue
  const printTableMapRef = useRef(tableMap)
  printTableMapRef.current = tableMap
  const registeredPrintElement = useRef<HTMLElement | null>(null)
  const setPrintElement = useCallback((element: HTMLDivElement | null) => {
    if (registeredPrintElement.current) {
      unregisterPrintableDataTable(registeredPrintElement.current)
    }
    registeredPrintElement.current = element
    if (element) {
      registerPrintableDataTable(element, () =>
        applyLiveDataTableEdits(
          getDataTablePrintSnapshot(printDataRef.current, printTableMapRef.current, printFormatRef.current),
          element,
        ),
      )
    }
  }, [])
  const tableLabel = useCallback(
    (id: string): string => {
      const t = tableMap.get(id)
      if (!t) {
        return id
      }
      const kc = effectiveKeyColumn(t)
      return t.columns[kc] || t.columns[0] || id
    },
    [tableMap],
  )

  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState<string[]>([])
  const [showFilters, setShowFilters] = useState(false)
  const [linkConfigCol, setLinkConfigCol] = useState<number | null>(null)
  const [sort, setSort] = useState<{ col: number; dir: 'asc' | 'desc' } | null>(null)
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<{ row: number; col: number } | null>(null)

  const { columns } = data
  const rows = useMemo(() => (data.spreadsheet ? calculatedRows(data.rows) : data.rows), [data.rows, data.spreadsheet])
  const rowsPerPage = data.rowsPerPage ?? 25

  // Effective (resolved) type per column: explicit override, else auto-detected.
  const effectiveTypes = useMemo<ColumnType[]>(
    () =>
      columns.map((_, c) => {
        const setting = typeSettingAt(data, c)
        return setting === 'auto' ? detectColumnType(rows.map((r) => r[c] ?? '')) : setting
      }),
    [columns, rows, data],
  )

  const links = data.links
  const keyColumn = data.keyColumn ?? 0
  const linkedIds = useMemo(() => linkedTargetIds(links), [links])
  const isLinkColumn = (c: number) => linkConfigAt(links, c) !== null

  const filterFor = (col: number) => filters[col] ?? ''

  // Rows after search + per-column filters, carrying their original index.
  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase()
    const out: { idx: number; cells: string[] }[] = []
    rows.forEach((cells, idx) => {
      const matchesSearch =
        term.length === 0 ||
        cells.some((cell, c) => {
          const raw = (cell ?? '').toLowerCase()
          const formatted = formatValue(cell ?? '', effectiveTypes[c] ?? 'text').toLowerCase()
          return raw.includes(term) || formatted.includes(term)
        })
      if (!matchesSearch) {
        return
      }
      const matchesColumnFilters = columns.every((_, c) => {
        const f = (filters[c] ?? '').trim().toLowerCase()
        if (f.length === 0) {
          return true
        }
        const raw = (cells[c] ?? '').toLowerCase()
        const formatted = formatValue(cells[c] ?? '', effectiveTypes[c] ?? 'text').toLowerCase()
        return raw.includes(f) || formatted.includes(f)
      })
      if (matchesColumnFilters) {
        out.push({ idx, cells })
      }
    })
    return out
  }, [rows, columns, search, filters, effectiveTypes, formatValue])

  const sortedRows = useMemo(() => {
    if (!sort) {
      return filteredRows
    }
    const type = effectiveTypes[sort.col] ?? 'text'
    const factor = sort.dir === 'asc' ? 1 : -1
    return [...filteredRows].sort(
      (a, b) => compareCellValues(a.cells[sort.col] ?? '', b.cells[sort.col] ?? '', type) * factor,
    )
  }, [filteredRows, sort, effectiveTypes])

  const totalPages = rowsPerPage === 0 ? 1 : Math.max(1, Math.ceil(sortedRows.length / rowsPerPage))
  const currentPage = Math.min(page, totalPages - 1)
  const pagedRows = useMemo(() => {
    if (rowsPerPage === 0) {
      return sortedRows
    }
    const start = currentPage * rowsPerPage
    return sortedRows.slice(start, start + rowsPerPage)
  }, [sortedRows, currentPage, rowsPerPage])

  // ----- mutations -----
  const setHeader = (col: number, value: string) => mutate((d) => (d.columns[col] = value))
  const setCell = (row: number, col: number, value: string) =>
    mutate((d) => {
      if (d.rows[row]) {
        d.rows[row][col] = value
      }
    })
  const id = data.id ?? tableIdFromNodeKey(nodeKey)
  const sharedId = data.hideSource || otherTables.some((table) => table.id === id) ? undefined : data.id
  const order = useMemo(() => sortedRows.map(({ idx }) => idx), [sortedRows])
  const sheet = useSheetBar(editor, data, id, setCell, sharedId, order)
  const focus = sheet.selection
  const [pasteError, setPasteError] = useState('')
  function commitInput(input: HTMLInputElement, row: number, col: number) {
    // Text inputs strip line breaks. Never write back their initial projection of a multiline cell.
    if (editor.isEditable() && input.dataset.sheetEdited && !input.dataset.sheetPasted) {
      setCell(row, col, input.value)
    }
  }
  const commitGrid = (next: DataTableData) => {
    setEditing(null)
    sheet.setDraft(undefined)
    editor.update(
      () => {
        if (!editor.isEditable()) {
          return
        }
        const node = $getNodeByKey(nodeKey)
        if (!$isDataTableNode(node) || node.getData() !== data) {
          setPasteError('Source changed. Review the current values and paste again.')
          return
        }
        node.setData(next)
      },
      { tag: HISTORY_PUSH_TAG },
    )
  }
  const cellContext = useSheetCellContextMenu(editor, id, data, rows, order, sheet, commitGrid, setPasteError)
  const clipboard = sheetClipboard(
    data,
    rows,
    focus,
    { order, columnName: (index) => t('dataTableColumnName', { number: index + 1 }) },
    () => editor.isEditable(),
    commitGrid,
    setPasteError,
  )
  useEffect(() => {
    if (!focus?.columns) {
      return
    }
    const index = sortedRows.findIndex((row) => row.idx === focus.first.row)
    if (index >= 0 && rowsPerPage) {
      setPage(Math.floor(index / rowsPerPage))
    }
    registeredPrintElement.current?.scrollIntoView?.({ block: 'nearest' })
  }, [focus, sortedRows, rowsPerPage])
  const addRow = () => mutate((d) => d.rows.push(new Array(d.columns.length).fill('')))
  const removeRow = (row: number) => mutate((d) => d.rows.splice(row, 1))
  const addColumn = () =>
    mutate((d) => {
      d.columns.push(t('dataTableColumnName', { number: d.columns.length + 1 }))
      d.rows.forEach((r) => r.push(''))
      if (d.columnTypes) {
        d.columnTypes.push('auto')
      }
      if (d.links) {
        d.links.push(null)
      }
    })
  const removeColumn = (col: number) =>
    mutate((d) => {
      if (d.columns.length <= 1) {
        return
      }
      d.columns.splice(col, 1)
      d.rows.forEach((r) => r.splice(col, 1))
      d.columnTypes?.splice(col, 1)
      d.links?.splice(col, 1)
      if (d.keyColumn !== undefined && d.keyColumn >= d.columns.length) {
        d.keyColumn = 0
      }
    })
  const setKeyColumn = (col: number) => mutate((d) => (d.keyColumn = col))
  const setLink = (col: number, config: LinkColumnConfig | null) => mutate((d) => setLinkConfig(d, col, config))
  const setColumnType = (col: number, setting: ColumnTypeSetting) => mutate((d) => setTypeSetting(d, col, setting))

  // Scroll to (and briefly highlight) a linked target table by its id.
  const scrollToTable = useCallback(
    (targetId: string) => {
      editor.getEditorState().read(() => {
        const root = $getRoot()
        const findKey = (node: LexicalNode): NodeKey | null => {
          if ($isDataTableNode(node)) {
            const d = node.getData()
            const id = d.id ?? tableIdFromNodeKey(node.getKey())
            if (id === targetId) {
              return node.getKey()
            }
          }
          if ($isElementNode(node)) {
            for (const child of node.getChildren()) {
              const found = findKey(child)
              if (found) {
                return found
              }
            }
          }
          return null
        }
        const key = findKey(root)
        if (!key) {
          return
        }
        const el = editor.getElementByKey(key)?.querySelector('[data-datatable-block="true"]') as HTMLElement | null
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          el.classList.add('ring-2', 'ring-info')
          window.setTimeout(() => el.classList.remove('ring-2', 'ring-info'), 1200)
        }
      })
    },
    [editor],
  )
  const setRowsPerPage = (value: number) => {
    setPage(0)
    mutate((d) => (d.rowsPerPage = value))
  }
  const setChart = (chart: DataTableChartConfig | null) => mutate((d) => (d.chart = chart))

  const toggleSort = (col: number) =>
    setSort((current) => {
      if (!current || current.col !== col) {
        return { col, dir: 'asc' }
      }
      if (current.dir === 'asc') {
        return { col, dir: 'desc' }
      }
      return null
    })

  const sortLabelKey = { asc: 'dataTableSortAsc', desc: 'dataTableSortDesc', none: 'dataTableSortNone' } as const
  const sortDirectionFor = (col: number): 'asc' | 'desc' | null => (sort?.col === col ? sort.dir : null)

  // ----- chart config -----
  const chart = data.chart ?? null
  const sankey = chart?.type === 'sankey' ? chart : null
  const chartTable = sankey?.tableId ? otherTables.find((table) => table.id === sankey.tableId) : data
  const chartColumns = chartTable?.columns ?? []
  const chartTypes = (table: DataTableData) => {
    return table === data
      ? effectiveTypes
      : table.columns.map((_, c) => {
          const setting = typeSettingAt(table, c)
          return setting === 'auto' ? detectColumnType(table.rows.map((row) => row[c] ?? '')) : setting
        })
  }
  const numericColumns = columns.map((_, c) => c).filter((c) => effectiveTypes[c] !== 'text')
  const toggleChart = () => {
    if (chart) {
      setChart(null)
    } else {
      const yColumn = numericColumns.find((c) => c !== 0) ?? numericColumns[0] ?? Math.min(1, columns.length - 1)
      setChart({ type: 'bar', xColumn: 0, yColumns: [yColumn] })
    }
  }

  const chartRef = useRef<HTMLDivElement>(null)
  const chartExport = chart && chartTable && chart.yColumns.length > 0 && (
    <ChartExportActions filename={chart.type + '-chart'} target={() => chartRef.current} />
  )
  const chartControls = chart && (
    <div className="srn-chart-fields text-passive-1 mb-2 flex flex-wrap items-center gap-2 text-xs">
      <label className="flex items-center gap-1">
        {t('dataTableChartType')}
        <select
          className="border-border bg-default rounded border px-1 py-px outline-none"
          value={chart.type}
          onChange={(e) => {
            const type = e.target.value as DataTableChartType
            if (type === 'sankey') {
              setChart(sankeyConfig(effectiveTypes))
            } else if (sankey?.tableId) {
              setChart({ type, xColumn: 0, yColumns: [numericColumns[0] ?? 0] })
            } else {
              setChart({ type, xColumn: chart.xColumn, yColumns: chart.yColumns })
            }
          }}
        >
          <option value="bar">{t('dataTableBar')}</option>
          <option value="line">{t('dataTableLine')}</option>
          <option value="pie">{t('dataTablePie')}</option>
          <option value="sankey">Sankey</option>
        </select>
      </label>
      {sankey ? (
        <>
          <label className="flex min-w-0 items-center gap-1">
            {t('dataTableSankeyTable')}
            <select
              className="border-border bg-default max-w-48 rounded border px-1 py-1"
              value={sankey.tableId ?? ''}
              onChange={(event) => {
                const table = otherTables.find((item) => item.id === event.target.value)
                setChart(sankeyConfig(chartTypes(table ?? data), table?.id))
              }}
            >
              <option value="">{t('dataTableSankeySelf')}</option>
              {!chartTable && (
                <option disabled value={sankey.tableId}>
                  {t('dataTableSankeyMissing')}
                </option>
              )}
              {otherTables.map((table, i) => (
                <option key={table.id} value={table.id}>
                  {i + 1} · {table.columns.map((name, c) => name || columnLetter(c)).join(' · ')}
                </option>
              ))}
            </select>
          </label>
          {chartTable &&
            (
              [
                ['xColumn', t('dataTableSankeyFrom'), sankey.xColumn],
                ['targetColumn', t('dataTableSankeyTo'), sankey.targetColumn],
                ['yColumns', t('dataTableValue'), sankey.yColumns[0]],
                ['categoryColumn', t('dataTableSankeyCategory'), sankey.categoryColumn],
              ] as const
            ).map(([field, label, index]) => (
              <label key={field} className="flex items-center gap-1">
                {label}
                <select
                  className="border-border bg-default max-w-40 rounded border px-1 py-1"
                  value={index !== undefined && index < chartColumns.length ? index : ''}
                  onChange={(event) => {
                    if (field === 'categoryColumn' && !event.target.value) {
                      const next = { ...sankey }
                      delete next.categoryColumn
                      setChart(next)
                      return
                    }
                    const column = Number(event.target.value)
                    setChart({ ...sankey, [field]: field === 'yColumns' ? [column] : column })
                  }}
                >
                  <option disabled={field !== 'categoryColumn'} value="">
                    {field === 'categoryColumn' ? t('dataTableSankeyUngrouped') : '—'}
                  </option>
                  {chartColumns.map((name, c) => (
                    <option
                      key={c}
                      value={c}
                      disabled={
                        field === 'categoryColumn' && [sankey.xColumn, sankey.targetColumn, sankey.yColumns[0]].includes(c)
                      }
                    >
                      {name || t('dataTableColumnName', { number: c + 1 })}
                    </option>
                  ))}
                </select>
              </label>
            ))}
        </>
      ) : (
        <>
          <label className="flex items-center gap-1">
            {t(chart.type === 'pie' ? 'dataTableLabels' : 'dataTableXAxis')}
            <select
              className="border-border bg-default rounded border px-1 py-px outline-none"
              value={chart.xColumn}
              onChange={(e) => setChart({ ...chart, xColumn: Number(e.target.value) })}
            >
              {columns.map((name, c) => (
                <option key={c} value={c}>
                  {name || t('dataTableColumnName', { number: c + 1 })}
                </option>
              ))}
            </select>
          </label>
          <div className="srn-chart-series flex items-center gap-1">
            <span>{t(chart.type === 'pie' ? 'dataTableValue' : 'dataTableSeries')}</span>
            {columns.map((name, c) => (
              <label key={c} title={name} className="flex items-center gap-0.5">
                <input
                  type={chart.type === 'pie' ? 'radio' : 'checkbox'}
                  checked={chart.type === 'pie' ? chart.yColumns[0] === c : chart.yColumns.includes(c)}
                  onChange={(e) => {
                    if (chart.type === 'pie') {
                      setChart({ ...chart, yColumns: [c] })
                    } else {
                      const set = new Set(chart.yColumns)
                      if (e.target.checked) {
                        set.add(c)
                      } else {
                        set.delete(c)
                      }
                      setChart({ ...chart, yColumns: Array.from(set).sort((a, b) => a - b) })
                    }
                  }}
                />
                {name || t('dataTableColumnName', { number: c + 1 })}
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  )
  const label = data.spreadsheet ? t('notes:noteTypePickerSpreadsheet') : t('blockDataTable')
  const toggleSource = () =>
    mutate((d) => {
      d.hideSource = !d.hideSource
    })
  const sourceButton = (
    <button type="button" className="text-info px-2 py-1" onClick={toggleSource}>
      {t(data.hideSource ? 'dataTableShow' : 'dataTableHide')}
    </button>
  )
  const hidden = !!data.hideSource
  const [editable, setEditable] = useState(() => editor.isEditable())
  useEffect(() => editor.registerEditableListener?.(setEditable), [editor])
  function changeAppearance(change: (draft: DataTableData) => void) {
    if (!editor.isEditable()) {
      return
    }
    editor.update(
      () => {
        const node = $getNodeByKey(nodeKey)
        if (!$isDataTableNode(node)) {
          return
        }
        const draft = { ...node.getData() }
        change(draft)
        node.setData(draft)
      },
      { tag: HISTORY_PUSH_TAG },
    )
  }
  function layoutProps(key: 'tableLayout' | 'chartLayout') {
    return {
      label: t(key === 'tableLayout' ? 'dataTableLayout' : 'dataTableChartLayout'),
      layout: data[key],
      disabled: !editable,
      minHeight: key === 'chartLayout' ? 160 : 96,
      onChange: (layout: ObjectLayout) =>
        changeAppearance((draft) => {
          if (Object.keys(layout).length) {
            draft[key] = layout
          } else {
            delete draft[key]
          }
        }),
    }
  }
  const tableLayout = layoutProps('tableLayout')
  const chartLayout = layoutProps('chartLayout')
  const styleOptions = [
    ['banded', t('dataTableBanded')],
    ['compact', t('dataTableCompact')],
    ['wrap', t('dataTableWrap')],
    ['freeze', t('dataTableFreeze')],
    ['noGrid', t('dataTableGridlines')],
  ] as const
  const chartRibbon = chart && <RibbonGroup label={t('dataTableChartType')}>{chartControls}</RibbonGroup>
  return (
    <div
      ref={setPrintElement}
      {...sheet.presence.container}
      className="border-border bg-default my-2 rounded border"
      data-datatable-block="true"
      data-object-ribbon={nodeKey}
      data-object-label={label}
      data-super-widget-layout="data"
    >
      <ObjectRibbon editor={editor} nodeKey={nodeKey}>
        <RibbonGroup label={label}>
          <button type="button" onClick={addRow}>
            <Icon type="add" size="small" /> {t('dataTableAddRow')}
          </button>
          <button type="button" onClick={addColumn}>
            <Icon type="add" size="small" /> {t('dataTableAddColumn')}
          </button>
          <button
            type="button"
            aria-pressed={!!data.spreadsheet}
            onClick={() =>
              mutate((d) => {
                d.spreadsheet = !d.spreadsheet
              })
            }
          >
            <span aria-hidden className="text-info font-serif italic">
              ƒx
            </span>{' '}
            {t('notes:noteTypePickerSpreadsheet')}
          </button>
        </RibbonGroup>
        {!hidden && (
          <>
            <ObjectLayoutControls {...tableLayout} />
            <RibbonGroup label={t('dataTableFormat')}>
              {styleOptions.map(([key, name]) => (
                <button
                  key={key}
                  type="button"
                  disabled={!editable}
                  aria-pressed={key === 'noGrid' ? !data.tableStyle?.[key] : !!data.tableStyle?.[key]}
                  onClick={() =>
                    changeAppearance((draft) => {
                      draft.tableStyle = { ...draft.tableStyle, [key]: !draft.tableStyle?.[key] }
                    })
                  }
                >
                  {name}
                </button>
              ))}
              <button
                type="button"
                disabled={!editable || !data.tableStyle}
                onClick={() =>
                  changeAppearance((draft) => {
                    delete draft.tableStyle
                  })
                }
              >
                {t('dataTableResetStyle')}
              </button>
            </RibbonGroup>
          </>
        )}
        <RibbonGroup label={t('search:filters')}>
          <input
            type="search"
            aria-label={t('common:search')}
            placeholder={t('dataTableSearch')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(0)
            }}
          />
          <button type="button" aria-pressed={showFilters} onClick={() => setShowFilters(!showFilters)}>
            {t('search:filters')}
          </button>
          <label>
            {t('dataTablePerPage')}
            <select
              aria-label={t('dataTablePerPage')}
              value={rowsPerPage}
              onChange={(event) => setRowsPerPage(Number(event.target.value))}
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size === 0 ? t('checklistTotalAll') : numberFormat.format(size)}
                </option>
              ))}
            </select>
          </label>
        </RibbonGroup>
        <RibbonGroup label={t('dataTableChart')}>
          <button type="button" aria-pressed={!!chart} onClick={toggleChart}>
            {t('dataTableChart')}
          </button>
          {sourceButton}
        </RibbonGroup>
        {chart && <ObjectLayoutControls {...chartLayout} />}
        {chartRibbon}
        {chartExport}
      </ObjectRibbon>
      <div className="border-border text-passive-1 flex flex-wrap items-center gap-1 border-b px-2 py-1 text-xs">
        {sourceButton}
        {!hidden && (
          <>
            <span className="me-1 font-semibold">
              {data.spreadsheet ? t('notes:noteTypePickerSpreadsheet') : t('blockDataTable')}
            </span>
            <button
              type="button"
              className="hover:bg-contrast rounded px-2 py-1 font-mono"
              aria-pressed={!!data.spreadsheet}
              aria-label={t('notes:noteTypePickerSpreadsheet')}
              title="=A1 · =A1+B1 · =SUM(A1:A5)"
              onClick={() =>
                mutate((d) => {
                  d.spreadsheet = !d.spreadsheet
                })
              }
            >
              ƒx
            </button>
            {sheet.presence.labels}
            {sheet.bar}
            {pasteError && <span role="alert">{pasteError}</span>}
            {data.spreadsheet && <code className="text-passive-1 text-xs">=A1 · =A1+B1 · =SUM(A1:A5)</code>}
            <input
              className="border-border bg-default text-foreground focus:border-info min-w-0 flex-grow rounded border px-2 py-0.5 outline-none"
              placeholder={t('dataTableSearch')}
              aria-label={t('common:search')}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
            />
            <button
              className={`hover:bg-contrast rounded px-2 py-0.5 ${showFilters ? 'bg-contrast text-info' : ''}`}
              aria-pressed={showFilters}
              onClick={() => setShowFilters((v) => !v)}
              type="button"
            >
              {t('search:filters')}
            </button>
            <button
              className={`hover:bg-contrast rounded px-2 py-0.5 ${chart ? 'bg-contrast text-info' : ''}`}
              aria-pressed={Boolean(chart)}
              onClick={toggleChart}
              type="button"
            >
              {t('dataTableChart')}
            </button>
            <button className="hover:bg-contrast rounded px-2 py-0.5" onClick={addColumn} type="button">
              {t('dataTableAddColumn')}
            </button>
            <button className="hover:bg-contrast rounded px-2 py-0.5" onClick={addRow} type="button">
              {t('dataTableAddRow')}
            </button>
            {linkedIds.length > 0 && (
              <span className="text-info ms-auto flex items-center gap-1" title={t('dataTableLinkedTables')}>
                {/*
                 * Decorative: the linked table names are rendered as buttons right
                 * beside it and the span's own title names the group.
                 */}
                <Icon type="link" size="small" className="flex-shrink-0" />
                {linkedIds.map((id, i) => (
                  <button
                    key={id}
                    type="button"
                    className="hover:bg-contrast rounded px-1 py-0.5 underline decoration-dotted"
                    onClick={() => scrollToTable(id)}
                  >
                    {tableLabel(id)}
                    {i < linkedIds.length - 1 ? ',' : ''}
                  </button>
                ))}
              </span>
            )}
          </>
        )}
      </div>

      {!hidden && (
        <>
          <ObjectFrame {...tableLayout} contentClassName="h-full overflow-auto p-1">
            <table
              ref={cellContext.ref}
              className="srn-data-grid w-full border-collapse text-sm"
              data-format={styleOptions
                .filter(([key]) => data.tableStyle?.[key])
                .map(([key]) => key)
                .join(' ')}
            >
              <thead>
                <tr>
                  {data.spreadsheet && <th className="bg-contrast border-border border">#</th>}
                  {columns.map((col, c) => (
                    <th key={`h-${c}`} className="border-border bg-contrast border p-0 align-top">
                      <div className="flex flex-col">
                        <div className="flex items-center">
                          {data.spreadsheet && <span className="text-info px-1 font-mono">{columnLetter(c)}</span>}
                          <input
                            className="text-text min-w-0 flex-grow bg-transparent px-2 py-1 text-start font-semibold outline-none"
                            dir="auto"
                            aria-label={t('dataTableColumnName', { number: c + 1 })}
                            defaultValue={col}
                            key={`hi-${c}-${col}`}
                            onBlur={(e) => setHeader(c, e.target.value)}
                          />
                          <button
                            aria-label={t(sortLabelKey[sortDirectionFor(c) ?? 'none'])}
                            className="text-passive-1 hover:text-info flex items-center px-1"
                            onClick={() => toggleSort(c)}
                            title={t('dataTableSort')}
                            type="button"
                          >
                            <SortIndicatorIcon direction={sortDirectionFor(c)} />
                          </button>
                          <button
                            aria-label={t(keyColumn === c ? 'dataTablePrimary' : 'dataTableSetPrimary')}
                            aria-pressed={keyColumn === c}
                            className={`hover:text-info flex items-center px-1 ${
                              keyColumn === c ? 'text-info' : 'text-passive-2'
                            }`}
                            onClick={() => setKeyColumn(c)}
                            title={t(keyColumn === c ? 'dataTablePrimary' : 'dataTableSetPrimary')}
                            type="button"
                          >
                            {/*
                             * Filled vs. outlined says whether this is the primary
                             * column. That state is announced through the button's
                             * aria-label and aria-pressed above, so the glyph is
                             * decorative; two literal `type` props keep the names
                             * inside IconNameCoverage.spec.ts's sweep.
                             */}
                            {keyColumn === c ? (
                              <Icon type="star-filled" size="small" />
                            ) : (
                              <Icon type="star" size="small" />
                            )}
                          </button>
                          <button
                            aria-label={t('dataTableConfigureLink')}
                            aria-expanded={linkConfigCol === c}
                            className={`hover:text-info flex items-center px-1 ${
                              isLinkColumn(c) ? 'text-info' : linkConfigCol === c ? 'text-info' : 'text-passive-2'
                            }`}
                            onClick={() => setLinkConfigCol((v) => (v === c ? null : c))}
                            title={t('dataTableLinkHelp')}
                            type="button"
                          >
                            <Icon type="link" size="small" />
                          </button>
                          <button
                            aria-label={t('deleteColumn')}
                            className="text-passive-1 hover:text-danger flex items-center px-1"
                            onClick={() => removeColumn(c)}
                            title={t('deleteColumn')}
                            type="button"
                          >
                            <Icon type="close" size="small" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1 px-2 pb-1">
                          <select
                            className="border-border bg-default text-passive-1 rounded border px-1 py-px text-[10px] tracking-wide uppercase outline-none disabled:opacity-50"
                            value={typeSettingAt(data, c)}
                            onChange={(e) => setColumnType(c, e.target.value as ColumnTypeSetting)}
                            title={t(isLinkColumn(c) ? 'dataTableIgnoredType' : 'dataTableColumnType')}
                            disabled={isLinkColumn(c)}
                          >
                            <option value="auto">
                              {t('dataTableAuto', { type: t(TYPE_LABEL_KEY[effectiveTypes[c] ?? 'text']) })}
                            </option>
                            {COLUMN_TYPES.map((type) => (
                              <option key={type} value={type}>
                                {t(TYPE_LABEL_KEY[type])}
                              </option>
                            ))}
                          </select>
                          {isLinkColumn(c) && (
                            <span className="text-info text-[10px] tracking-wide uppercase">{t('dataTableLink')}</span>
                          )}
                        </div>
                        {linkConfigCol === c && (
                          <div className="border-border bg-default text-passive-1 flex flex-col gap-1 border-t px-2 py-1 text-[11px] font-normal normal-case">
                            {(() => {
                              const cfg = linkConfigAt(links, c)
                              const targets = otherTables
                              if (targets.length === 0) {
                                return <span>{t('dataTableNoTargets')}</span>
                              }
                              const targetTable = cfg ? tableMap.get(cfg.targetTableId) : undefined
                              return (
                                <>
                                  <label className="flex items-center justify-between gap-1">
                                    <span>{t('dataTableLinkTo')}</span>
                                    <select
                                      className="border-border bg-default text-foreground min-w-0 flex-grow rounded border px-1 py-px outline-none"
                                      value={cfg?.targetTableId ?? ''}
                                      onChange={(e) => {
                                        const id = e.target.value
                                        if (!id) {
                                          setLink(c, null)
                                          return
                                        }
                                        const t = tableMap.get(id)
                                        const kc = t ? effectiveKeyColumn(t) : 0
                                        setLink(c, { targetTableId: id, targetKeyColumn: kc, displayColumn: kc })
                                      }}
                                    >
                                      <option value="">{t('dataTablePlainColumn')}</option>
                                      {targets.map((t) => (
                                        <option key={t.id} value={t.id}>
                                          {tableLabel(t.id)}
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                  {cfg && targetTable && (
                                    <>
                                      <label className="flex items-center justify-between gap-1">
                                        <span>{t('dataTableKeyColumn')}</span>
                                        <select
                                          className="border-border bg-default text-foreground min-w-0 flex-grow rounded border px-1 py-px outline-none"
                                          value={cfg.targetKeyColumn}
                                          onChange={(e) =>
                                            setLink(c, { ...cfg, targetKeyColumn: Number(e.target.value) })
                                          }
                                        >
                                          {targetTable.columns.map((name, i) => (
                                            <option key={i} value={i}>
                                              {name || t('dataTableColumnName', { number: i + 1 })}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                      <label className="flex items-center justify-between gap-1">
                                        <span>{t('dataTableDisplayColumn')}</span>
                                        <select
                                          className="border-border bg-default text-foreground min-w-0 flex-grow rounded border px-1 py-px outline-none"
                                          value={cfg.displayColumn ?? cfg.targetKeyColumn}
                                          onChange={(e) =>
                                            setLink(c, { ...cfg, displayColumn: Number(e.target.value) })
                                          }
                                        >
                                          {targetTable.columns.map((name, i) => (
                                            <option key={i} value={i}>
                                              {name || t('dataTableColumnName', { number: i + 1 })}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                    </>
                                  )}
                                </>
                              )
                            })()}
                          </div>
                        )}
                        {showFilters && (
                          <div className="px-2 pb-1">
                            <input
                              className="border-border bg-default text-foreground focus:border-info w-full rounded border px-1 py-px text-xs font-normal outline-none"
                              placeholder={t('dataTableFilter')}
                              value={filterFor(c)}
                              onChange={(e) => {
                                const next = [...filters]
                                next[c] = e.target.value
                                setFilters(next)
                                setPage(0)
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </th>
                  ))}
                  <th className="border-border bg-contrast w-6 border" />
                </tr>
              </thead>
              <tbody>
                {pagedRows.map(({ idx, cells }) => (
                  <tr key={`r-${idx}`}>
                    {data.spreadsheet && (
                      <th scope="row" className="border-border bg-contrast border px-2 font-mono">
                        {idx + 1}
                      </th>
                    )}
                    {columns.map((_, c) => {
                      const raw = cells[c] ?? ''
                      const isEditing = editing?.row === idx && editing.col === c
                      const type = effectiveTypes[c] ?? 'text'
                      const link = linkConfigAt(links, c)
                      return (
                        <td
                          {...sheet.props(idx, c)}
                          data-sheet-row={idx}
                          data-sheet-column={c}
                          {...clipboard(idx, c)}
                          key={`c-${idx}-${c}`}
                          className="border-border relative border p-0 align-top"
                        >
                          {sheet.presence.marker(idx, c)}
                          {data.spreadsheet &&
                            editor.isEditable() &&
                            focus &&
                            !focus.columns &&
                            focus.last.row === idx &&
                            focus.last.col === c &&
                            !sort &&
                            !search &&
                            !filters.some(Boolean) &&
                            !link && (
                              <SheetFill
                                source={focus}
                                label={t('dataTableFill')}
                                onFill={(range) => {
                                  if (
                                    !editor.isEditable() ||
                                    links?.slice(range.first.col, range.last.col + 1).some(Boolean)
                                  ) {
                                    return
                                  }
                                  editor.update(
                                    () => {
                                      const node = $getNodeByKey(nodeKey)
                                      if (!$isDataTableNode(node) || node.getData() !== data) {
                                        return
                                      }
                                      const draft = clone(data)
                                      if (!fillRange(draft.rows, focus, range)) {
                                        return
                                      }
                                      node.setData(draft)
                                      sheet.select({ id, ...range })
                                      sheet.setDraft(undefined)
                                      sheet.presence.show(range.first, range.last)
                                    },
                                    { tag: HISTORY_PUSH_TAG },
                                  )
                                }}
                              />
                            )}
                          {link ? (
                            <LinkCell
                              raw={raw}
                              config={link}
                              tableMap={tableMap}
                              isEditing={isEditing}
                              onStartEdit={() => setEditing({ row: idx, col: c })}
                              onCommit={(value) => {
                                setCell(idx, c, value)
                                setEditing(null)
                              }}
                              onCancel={() => setEditing(null)}
                              onScrollToTable={scrollToTable}
                              rowIndex={idx}
                              columnIndex={c}
                            />
                          ) : isEditing ? (
                            <input
                              autoFocus
                              data-srn-datatable-column-index={c}
                              data-srn-datatable-row-index={idx}
                              className="bg-contrast text-foreground w-full px-2 py-1 outline-none"
                              dir="auto"
                              aria-label={data.spreadsheet ? columnLetter(c) + (idx + 1) : undefined}
                              defaultValue={data.rows[idx][c]}
                              onFocus={() => {
                                if (data.spreadsheet) {
                                  const first = { row: idx, col: c }
                                  sheet.select({ id, first, last: first })
                                  sheet.setDraft(undefined)
                                }
                              }}
                              onChange={(event) => {
                                event.currentTarget.dataset.sheetEdited = 'true'
                                if (data.spreadsheet) {
                                  sheet.setDraft(event.target.value)
                                }
                              }}

                              onBlur={(e) => {
                                if (e.currentTarget.dataset.sheetPasted) {
                                  return
                                }
                                sheet.setDraft(undefined)
                                commitInput(e.currentTarget, idx, c)
                                setEditing(null)
                              }}
                              onKeyDown={(e) => {
                                if (e.nativeEvent.isComposing) {
                                  return
                                }
                                if (['Tab', 'Enter', 'Escape'].includes(e.key)) {
                                  sheet.presence.clear()
                                }
                                if (data.spreadsheet && (e.key === 'Tab' || e.key === 'Enter')) {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  const step = e.shiftKey ? -1 : 1
                                  const position = pagedRows.findIndex((row) => row.idx === idx) * columns.length + c
                                  const next = position + (e.key === 'Tab' ? step : step * columns.length)
                                  const nextRow = pagedRows[Math.floor(next / columns.length)]
                                  commitInput(e.currentTarget, idx, c)
                                  setEditing(nextRow ? { row: nextRow.idx, col: next % columns.length } : null)
                                } else if (e.key === 'Enter') {
                                  commitInput(e.currentTarget, idx, c)
                                  setEditing(null)
                                } else if (e.key === 'Escape') {
                                  sheet.setDraft(undefined)
                                  setEditing(null)
                                }
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              dir="auto"
                              title={data.spreadsheet ? data.rows[idx][c] : undefined}
                              className={`hover:bg-contrast block w-full px-2 py-1 outline-none ${data.spreadsheet && data.rows[idx][c]?.startsWith('=') ? 'bg-info-backdrop' : ''} ${
                                type === 'number' || type === 'currency' ? 'text-end tabular-nums' : 'text-start'
                              } ${raw.trim().length === 0 ? 'text-passive-2' : 'text-foreground'}`}
                              onClick={() => setEditing({ row: idx, col: c })}
                            >
                              {raw.trim().length === 0 ? ' ' : formatValue(raw, type)}
                            </button>
                          )}
                        </td>
                      )
                    })}
                    <td className="border-border border text-center align-middle">
                      <button
                        aria-label={t('deleteRow')}
                        className="text-passive-1 hover:text-danger flex w-full items-center justify-center px-1"
                        onClick={() => removeRow(idx)}
                        title={t('deleteRow')}
                        type="button"
                      >
                        <Icon type="close" size="small" />
                      </button>
                    </td>
                  </tr>
                ))}
                {pagedRows.length === 0 && (
                  <tr>
                    <td
                      className="text-passive-1 px-2 py-3 text-center text-sm"
                      colSpan={columns.length + (data.spreadsheet ? 2 : 1)}
                    >
                      {t('dataTableNoRows')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </ObjectFrame>
          {cellContext.menu}

          <div className="border-border text-passive-1 flex flex-wrap items-center gap-2 border-t px-2 py-1 text-xs">
            <span>
              {sortedRows.length === rows.length
                ? t('dataTableRowsTotal', { count: rows.length })
                : t('dataTableRowsFiltered', { visible: sortedRows.length, total: rows.length })}
            </span>
            <div className="ms-auto flex items-center gap-2">
              <label className="flex items-center gap-1">
                {t('dataTablePerPage')}
                <select
                  className="border-border bg-default rounded border px-1 py-px outline-none"
                  value={rowsPerPage}
                  onChange={(e) => setRowsPerPage(Number(e.target.value))}
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size === 0 ? t('checklistTotalAll') : numberFormat.format(size)}
                    </option>
                  ))}
                </select>
              </label>
              {rowsPerPage !== 0 && totalPages > 1 && (
                <div className="flex items-center gap-1">
                  {/*
                   * These two carried no accessible name at all while their only
                   * content was a single-glyph character, so the names below are new.
                   */}
                  <button
                    aria-label={t('settings:adminUserTablePrevious')}
                    className="hover:bg-contrast flex items-center rounded px-2 py-0.5 disabled:opacity-40"
                    onClick={() => setPage(Math.max(0, currentPage - 1))}
                    disabled={currentPage === 0}
                    type="button"
                  >
                    <Icon type="chevron-left" size="small" className="rtl:rotate-180" />
                  </button>
                  <span role="status">
                    {t('viewPagePosition', {
                      current: numberFormat.format(currentPage + 1),
                      total: numberFormat.format(totalPages),
                    })}
                  </span>
                  <button
                    aria-label={t('settings:adminUserTableNext')}
                    className="hover:bg-contrast flex items-center rounded px-2 py-0.5 disabled:opacity-40"
                    onClick={() => setPage(Math.min(totalPages - 1, currentPage + 1))}
                    disabled={currentPage >= totalPages - 1}
                    type="button"
                  >
                    <Icon type="chevron-right" size="small" className="rtl:rotate-180" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {chart && (
        <div data-object-label={t('dataTableChart')} className="border-border border-t p-2">
          {chartControls}
          {!chartTable ? (
            <div role="status">{t('dataTableSankeyMissing')}</div>
          ) : chart.yColumns.length > 0 ? (
            <ObjectFrame
              {...chartLayout}
              chart
              defaultHeight={320}
              contentRef={chartRef}
              contentClassName="h-full max-w-full"
              contentWidth={640}
            >
              <DataTableChart
                columns={chartColumns}
                rows={chartTable === data ? sortedRows.map((r) => r.cells) : chartTable.rows}
                types={chartTypes(chartTable)}
                config={chart}
                onPoint={(index, series) => {
                  const row = chartTable === data ? sortedRows[index]?.idx : index
                  if (row === undefined) {
                    return
                  }
                  const cols = [chart.xColumn, chart.yColumns[series] ?? chart.yColumns[0]]
                  sheet.select({
                    id: chartTable.id ?? id,
                    columns: cols,
                    first: { row, col: Math.min(...cols) },
                    last: { row, col: Math.max(...cols) },
                  })
                }}
              />
            </ObjectFrame>
          ) : (
            <div className="text-passive-1 p-3 text-sm">{t('dataTableSelectSeries')}</div>
          )}
        </div>
      )}
    </div>
  )
}

export type SerializedDataTableNode = Spread<{ data: DataTableData }, SerializedLexicalNode>

export class DataTableNode extends DecoratorNode<React.JSX.Element> {
  __data: DataTableData

  static getType(): string {
    return 'datatable'
  }

  static clone(node: DataTableNode): DataTableNode {
    return new DataTableNode(node.__data, node.__key)
  }

  constructor(data: DataTableData, key?: NodeKey) {
    super(key)
    this.__data = data
  }

  static importJSON(serializedNode: SerializedDataTableNode): DataTableNode {
    return $createDataTableNode(serializedNode.data)
  }

  exportJSON(): SerializedDataTableNode {
    return { type: 'datatable', version: 1, data: this.__data }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getData(): DataTableData {
    return this.getLatest().__data
  }

  setData(data: DataTableData): void {
    this.getWritable().__data = data
  }

  getTextContent(): string {
    const header = this.__data.columns.join(' | ')
    const rows = this.__data.rows.map((r) => r.join(' | '))
    return [header, ...rows].join('\n')
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <DataTableComponent data={this.__data} nodeKey={this.getKey()} />
  }
}

export function $createDataTableNode(data?: DataTableData): DataTableNode {
  if (data) {
    return new DataTableNode(data)
  }
  const columns = i18next.isInitialized
    ? [i18next.t('notes:nameLabel'), i18next.t('editor:trackedChangesStatusFilter'), i18next.t('navigation:notes')]
    : DEFAULT_DATATABLE.columns
  return new DataTableNode({ ...clone(DEFAULT_DATATABLE), columns: [...columns] })
}

export function $isDataTableNode(node: LexicalNode | null | undefined): node is DataTableNode {
  return node instanceof DataTableNode
}
