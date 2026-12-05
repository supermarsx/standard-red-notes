/**
 * Standard Red Notes — the Layout group of the table's selection-scoped controls.
 *
 * Lives in its own file deliberately: the table action menu's container
 * (positioning, portal, scroll/resize handling) is the pattern other widgets copy,
 * so this is ADDED to the menu body rather than reshaping anything around it.
 *
 * Every control here writes node state via `Lexical/Nodes/TableLayoutPolicy.ts`, so
 * the setting persists with the note and syncs. Nothing here closes the menu —
 * these are settings you try, not actions you fire once.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LexicalEditor } from 'lexical'
import {
  $getTableNodeFromLexicalNodeOrThrow,
  $getTableColumnIndexFromTableCellNode,
  TableCellNode,
} from '@lexical/table'
import MenuSection from '@/Components/Menu/MenuSection'
import MenuRadioButtonItem from '@/Components/Menu/MenuRadioButtonItem'
import MenuSwitchButtonItem from '@/Components/Menu/MenuSwitchButtonItem'
import DecoratedInput from '@/Components/Input/DecoratedInput'
import {
  $getTableColumnCount,
  $getTableColumnWidthPolicy,
  $getTableHeaderSetting,
  $getTableWidthSetting,
  $setTableColumnWidthPolicy,
  $setTableHeadersDifferentiated,
  $setTableWidthMethod,
  columnWidthHonouring,
  makeColumnWidthPolicy,
  MAX_COLUMN_WIDTH_PERCENT,
  MAX_COLUMN_WIDTH_PX,
  MIN_COLUMN_WIDTH_PERCENT,
  MIN_COLUMN_WIDTH_PX,
  TABLE_COLUMN_WIDTH_MODES,
  TABLE_WIDTH_METHODS,
  TableColumnWidthMode,
  TableColumnWidthPolicy,
  TableWidthMethod,
} from '../../Lexical/Nodes/TableLayoutPolicy'

/**
 * What each width method actually does, in the tooltip beside it. These are
 * measured descriptions, not intentions: `fixed` does NOT also fill the width
 * when every column is sized (the table is then exactly as wide as the columns),
 * and a percentage under `content` has no definite width to resolve against, so
 * it is not applied at all.
 */
const widthMethodCopy = {
  content: { label: 'tableWidthFitContent', info: 'tableWidthFitContentHelp' },
  full: { label: 'settings:editorAppearanceWidth_FullWidth', info: 'tableWidthFullHelp' },
  fixed: { label: 'tableWidthFixedColumns', info: 'tableWidthFixedColumnsHelp' },
  equal: { label: 'tableWidthEqualColumns', info: 'tableWidthEqualColumnsHelp' },
} as const satisfies Record<TableWidthMethod, { label: string; info: string }>

const columnModeLabels = {
  auto: 'layoutBandAuto',
  fixed: 'tableColumnWidthFixed',
  percent: 'tableColumnWidthPercent',
} as const satisfies Record<TableColumnWidthMode, string>

type LayoutReading = {
  method: TableWidthMethod
  methodUnrecognised: boolean
  differentiated: boolean
  headersUnrecognised: boolean
  columnIndex: number
  columnCount: number
  columnPolicy: TableColumnWidthPolicy
}

const MODE_BOUNDS: Record<Exclude<TableColumnWidthMode, 'auto'>, { min: number; max: number; unit: string }> = {
  fixed: { min: MIN_COLUMN_WIDTH_PX, max: MAX_COLUMN_WIDTH_PX, unit: 'px' },
  percent: { min: MIN_COLUMN_WIDTH_PERCENT, max: MAX_COLUMN_WIDTH_PERCENT, unit: '%' },
}

export function TableLayoutMenuSection({
  editor,
  tableCellNode,
}: {
  editor: LexicalEditor
  tableCellNode: TableCellNode
}): React.JSX.Element | null {
  const { t } = useTranslation(['editor', 'settings'])
  const [reading, setReading] = useState<LayoutReading | null>(null)
  /** Draft text for the width number, so a half-typed value is not applied. */
  const [draft, setDraft] = useState('')

  const read = useCallback((): LayoutReading | null => {
    let result: LayoutReading | null = null
    editor.getEditorState().read(() => {
      if (!tableCellNode.isAttached()) {
        return
      }
      const table = $getTableNodeFromLexicalNodeOrThrow(tableCellNode)
      const columnIndex = $getTableColumnIndexFromTableCellNode(tableCellNode)
      const width = $getTableWidthSetting(table)
      const headers = $getTableHeaderSetting(table)
      result = {
        method: width.method,
        methodUnrecognised: width.unrecognised,
        differentiated: headers.differentiated,
        headersUnrecognised: headers.unrecognised,
        columnIndex,
        columnCount: $getTableColumnCount(table),
        columnPolicy: $getTableColumnWidthPolicy(table, columnIndex),
      }
    })
    return result
  }, [editor, tableCellNode])

  useEffect(() => {
    const next = read()
    setReading(next)
    setDraft(next?.columnPolicy.value !== undefined ? String(next.columnPolicy.value) : '')
  }, [read])

  const setMethod = useCallback(
    (method: TableWidthMethod) => {
      editor.update(() => {
        if (!tableCellNode.isAttached()) {
          return
        }
        $setTableWidthMethod($getTableNodeFromLexicalNodeOrThrow(tableCellNode), method)
      })
      setReading((current) => (current === null ? current : { ...current, method, methodUnrecognised: false }))
    },
    [editor, tableCellNode],
  )

  const setDifferentiated = useCallback(
    (differentiated: boolean) => {
      editor.update(() => {
        if (!tableCellNode.isAttached()) {
          return
        }
        $setTableHeadersDifferentiated($getTableNodeFromLexicalNodeOrThrow(tableCellNode), differentiated)
      })
      setReading((current) => {
        return current === null ? current : { ...current, differentiated, headersUnrecognised: false }
      })
    },
    [editor, tableCellNode],
  )

  const applyColumnPolicy = useCallback(
    (mode: TableColumnWidthMode, value?: number) => {
      const policy = makeColumnWidthPolicy(mode, value)
      editor.update(() => {
        if (!tableCellNode.isAttached()) {
          return
        }
        const table = $getTableNodeFromLexicalNodeOrThrow(tableCellNode)
        $setTableColumnWidthPolicy(table, $getTableColumnIndexFromTableCellNode(tableCellNode), policy)
      })
      setReading((current) => (current === null ? current : { ...current, columnPolicy: policy }))
      setDraft(policy.value !== undefined ? String(policy.value) : '')
    },
    [editor, tableCellNode],
  )

  const onModeSelected = useCallback(
    (mode: TableColumnWidthMode) => {
      if (mode === 'auto') {
        applyColumnPolicy('auto')
        return
      }
      // Seed a sized mode with the current number if there is one, otherwise with
      // a sane starting point for that unit rather than an empty width.
      const seeded = reading?.columnPolicy.value ?? (mode === 'fixed' ? 120 : 25)
      applyColumnPolicy(mode, seeded)
    },
    [applyColumnPolicy, reading],
  )

  const commitDraft = useCallback(() => {
    const mode = reading?.columnPolicy.mode
    if (mode === undefined || mode === 'auto') {
      return
    }
    const parsed = Number.parseFloat(draft)
    if (!Number.isFinite(parsed)) {
      // Nothing usable typed: put the applied value back rather than showing a
      // number the table is not using.
      setDraft(reading?.columnPolicy.value !== undefined ? String(reading.columnPolicy.value) : '')
      return
    }
    applyColumnPolicy(mode, parsed)
  }, [applyColumnPolicy, draft, reading])

  // Read the honouring through the SAME function the renderer resolves with, so
  // the notice below cannot drift from what the table actually does.
  const honouring = reading === null ? null : columnWidthHonouring(reading.method, reading.columnPolicy)
  const suspended = honouring === 'suspended'
  const ignored = honouring === 'ignored'
  const bounds = useMemo(
    () => (reading === null || reading.columnPolicy.mode === 'auto' ? null : MODE_BOUNDS[reading.columnPolicy.mode]),
    [reading],
  )

  if (reading === null) {
    return null
  }

  return (
    <>
      <MenuSection title={t('tableWidthHeading')}>
        {TABLE_WIDTH_METHODS.map((method) => (
          <MenuRadioButtonItem
            key={method}
            checked={!reading.methodUnrecognised && reading.method === method}
            onClick={() => setMethod(method)}
            info={t(widthMethodCopy[method].info)}
          >
            {t(widthMethodCopy[method].label)}
          </MenuRadioButtonItem>
        ))}
        {reading.methodUnrecognised && (
          <div className="text-warning px-3 py-1 text-xs" role="status">
            {t('tableWidthUnrecognized', { method: t(widthMethodCopy[reading.method].label) })}
          </div>
        )}
      </MenuSection>

      <MenuSection title={t('tableColumnHeading', { column: reading.columnIndex + 1, total: reading.columnCount })}>
        {TABLE_COLUMN_WIDTH_MODES.map((mode) => (
          <MenuRadioButtonItem
            key={mode}
            checked={!reading.columnPolicy.unrecognised && reading.columnPolicy.mode === mode}
            onClick={() => onModeSelected(mode)}
          >
            {t(columnModeLabels[mode])}
          </MenuRadioButtonItem>
        ))}
        {bounds !== null && (
          <label className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
            <span>{t('tableColumnWidthInput', { unit: bounds.unit })}</span>
            <span className="w-24">
              <DecoratedInput
                type="number"
                value={draft}
                onChange={setDraft}
                onEnter={commitDraft}
                onBlur={commitDraft}
                title={t('tableColumnWidthRange', bounds)}
              />
            </span>
          </label>
        )}
        {reading.columnPolicy.unrecognised && (
          <div className="text-warning px-3 py-1 text-xs" role="status">
            {t('tableColumnWidthUnrecognized')}
          </div>
        )}
        {reading.columnPolicy.clamped && reading.columnPolicy.value !== undefined && bounds !== null && (
          <div className="text-passive-1 px-3 py-1 text-xs" role="status">
            {t('tableColumnWidthClamped', { value: reading.columnPolicy.value, unit: bounds.unit })}
          </div>
        )}
        {suspended && (
          <div className="text-passive-1 px-3 py-1 text-xs" role="status">
            {t('tableColumnWidthSuspended', { method: t(widthMethodCopy.equal.label) })}
          </div>
        )}
        {ignored && (
          <div className="text-passive-1 px-3 py-1 text-xs" role="status">
            {t('tableColumnWidthIgnored', {
              content: t(widthMethodCopy.content.label),
              full: t(widthMethodCopy.full.label),
              fixed: t(widthMethodCopy.fixed.label),
            })}
          </div>
        )}
      </MenuSection>

      <MenuSection title={t('tableHeadersHeading')}>
        <MenuSwitchButtonItem checked={reading.differentiated} onChange={setDifferentiated}>
          {t('tableHeadersDifferentiated')}
        </MenuSwitchButtonItem>
        <div className="text-passive-1 px-3 py-1 text-xs">{t('tableHeadersHelp')}</div>
        {reading.headersUnrecognised && (
          <div className="text-warning px-3 py-1 text-xs" role="status">
            {t('tableHeadersUnrecognized')}
          </div>
        )}
      </MenuSection>
    </>
  )
}
