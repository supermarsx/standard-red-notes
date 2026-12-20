import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LexicalEditor } from 'lexical'
import Icon from '@/Components/Icon/Icon'
import {
  MAX_COLUMN_WIDTH_PERCENT,
  MAX_COLUMN_WIDTH_PX,
  MIN_COLUMN_WIDTH_PERCENT,
  MIN_COLUMN_WIDTH_PX,
  isTableWidthMethod,
} from '../../Lexical/Nodes/TableLayoutPolicy'
import { RibbonGroup } from './RibbonGroup'
import ToolbarButton from './ToolbarButton'
import {
  $applyTableAction,
  $tableRibbonState,
  $tableTarget,
  MAX_ROW_HEIGHT,
  type TableAction,
  type TableRibbonState,
} from './tableRibbonCommands'

type Props = { editor: LexicalEditor; tableKey: string; disabled: boolean; compact?: boolean }

function SizeInput({
  label,
  value,
  min,
  max,
  disabled,
  mixed,
  commit,
}: {
  label: string
  value?: number
  min: number
  max: number
  disabled: boolean
  mixed: boolean
  commit: (size: number | undefined) => void
}) {
  const { t } = useTranslation('editor')
  const [draft, setDraft] = useState<string>()
  const invalid =
    draft !== undefined &&
    draft !== '' &&
    (!Number.isInteger(Number(draft)) || Number(draft) < min || Number(draft) > max)
  return (
    <input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      disabled={disabled}
      title={t('tableColumnWidthRange', { min, max, unit: '' })}
      aria-invalid={invalid}
      placeholder={t(mixed ? 'tableMixedSize' : 'tableAutoSize')}
      value={draft ?? value ?? ''}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          setDraft(undefined)
        }
      }}
      onBlur={(event) => {
        if (draft !== undefined && !invalid && event.currentTarget.validity.valid) {
          const next = draft === '' ? undefined : Number(draft)
          if (mixed || next !== value) {
            commit(next)
          }
        }
        setDraft(undefined)
      }}
    />
  )
}

export function TableRibbon({ editor, tableKey, disabled, compact }: Props) {
  const { t } = useTranslation('editor')
  const [state, setState] = useState<TableRibbonState | null>(null)
  useEffect(() => {
    const read = () => {
      const target = $tableTarget()
      if (target?.tableKey === tableKey) {
        const next = $tableRibbonState(target)
        setState((previous) => {
          const same =
            previous &&
            next &&
            (Object.keys(next) as (keyof TableRibbonState)[]).every((key) => previous[key] === next[key])
          return same ? previous : next
        })
      }
    }
    editor.getEditorState().read(read)
    return editor.registerUpdateListener(({ editorState }) => editorState.read(read))
  }, [editor, tableKey])
  if (!state || state.tableKey !== tableKey) {
    return null
  }
  const run = (action: TableAction) => {
    if (!disabled && editor.isEditable()) {
      editor.update(() => $applyTableAction(editor, state, action))
    }
  }
  const button = (
    type: Exclude<TableAction, { value?: unknown }>['type'],
    icon?: string,
    unavailable = false,
    pressed?: boolean,
  ) => {
    const label = t(type)
    return (
      <ToolbarButton
        key={type}
        name={label}
        iconName={icon}
        disabled={disabled || unavailable}
        active={pressed}
        aria-pressed={pressed}
        onSelect={() => run({ type })}
      >
        {!compact && (
          <>
            {icon && <Icon type={icon} size="custom" className="super-toolbar-icon" />}
            {label}
          </>
        )}
      </ToolbarButton>
    )
  }
  const rows = (
    <>
      {button('insertRowAbove', 'arrow-up', !state.canAddRow)}
      {button('insertRowBelow', 'arrow-down', !state.canAddRow)}
      {button('deleteRow', 'trash')}
    </>
  )
  const columns = (
    <>
      {button('insertColumnLeft', 'arrow-left', !state.canAddColumn)}
      {button('insertColumnRight', 'arrow-right', !state.canAddColumn)}
      {button('deleteColumn', 'trash-sweep')}
    </>
  )
  const headers = (
    <>
      {button('toggleRowHeader', 'table', false, state.rowHeader)}
      {button('toggleColumnHeader', 'select-all', false, state.columnHeader)}
    </>
  )
  const remove = button('deleteTable', 'trash-filled')
  if (compact) {
    return (
      <>
        {rows}
        {columns}
        {headers}
        {remove}
      </>
    )
  }
  const percent = state.mode === 'percent'
  const widthLabel = t('tableColumnSize')
  const rowLabel = t('tableRowHeight')
  const inputKey = state.anchorKey + '-' + state.focusKey
  return (
    <fieldset disabled={disabled} aria-label={t('table')} className="super-table-ribbon">
      <RibbonGroup label={t('tableAutoFit')}>
        <label>
          {t('tableWidthHeading')}
          <select
            value={state.method}
            onChange={(event) => {
              const value = event.currentTarget.value
              if (isTableWidthMethod(value)) {
                run({ type: 'method', value })
              }
            }}
          >
            <option value="content" title={t('tableWidthFitContentHelp')}>
              {t('tableWidthFitContent')}
            </option>
            <option value="full" title={t('tableWidthFullHelp')}>
              {t('tableFitWindow')}
            </option>
            <option value="fixed" title={t('tableWidthFixedColumnsHelp')}>
              {t('tableWidthFixedColumns')}
            </option>
            <option value="equal" title={t('tableWidthEqualColumnsHelp')}>
              {t('tableWidthEqualColumns')}
            </option>
          </select>
        </label>
        {button('tableResetWidths')}
        {button('tableDistributeRows')}
      </RibbonGroup>
      <RibbonGroup label={t('tableResize')}>
        <label>
          {widthLabel}
          <SizeInput
            key={inputKey + state.mode}
            label={widthLabel}
            value={state.width}
            mixed={state.mixedWidth}
            disabled={!state.canSize}
            min={percent ? MIN_COLUMN_WIDTH_PERCENT : MIN_COLUMN_WIDTH_PX}
            max={percent ? MAX_COLUMN_WIDTH_PERCENT : MAX_COLUMN_WIDTH_PX}
            commit={(value) =>
              run({ type: 'width', mode: value === undefined ? 'auto' : percent ? 'percent' : 'fixed', value })
            }
          />
        </label>
        <label>
          {t('tableWidthUnit')}
          <select
            className="super-table-width-unit"
            disabled={!state.canSize}
            value={state.mode}
            onChange={(event) => {
              const mode = event.currentTarget.value
              if (mode === 'auto' || mode === 'fixed' || mode === 'percent') {
                run({
                  type: 'width',
                  mode,
                  value: mode === 'percent' ? Math.max(1, Math.floor(100 / state.columnCount)) : 120,
                })
              }
            }}
          >
            {state.mode === 'mixed' && (
              <option value="mixed" disabled>
                {t('tableMixedSize')}
              </option>
            )}
            <option value="auto">{t('tableAutoSize')}</option>
            <option value="fixed">px</option>
            <option value="percent">%</option>
          </select>
        </label>
        <label>
          {rowLabel}
          <SizeInput
            key={inputKey}
            label={rowLabel}
            value={state.height}
            mixed={state.mixedHeight}
            min={1}
            max={MAX_ROW_HEIGHT}
            disabled={false}
            commit={(value) => run({ type: 'height', value })}
          />
        </label>
      </RibbonGroup>
      <RibbonGroup label={t('cells')}>
        {button('tableMergeCells', undefined, !state.canMerge)}
        {button('tableUnmergeCells', undefined, !state.canSplit)}
        {remove}
      </RibbonGroup>
      <RibbonGroup label={t('tableCellStyle')}>
        <div role="group" aria-label={t('tableTextAlignment')} className="flex">
          {(['left', 'center', 'right'] as const).map((value, index) => (
            <ToolbarButton
              key={value}
              name={t(['alignLeft', 'alignCenter', 'alignRight'][index])}
              iconName={'align-' + value}
              disabled={disabled}
              active={state.horizontal === value}
              aria-pressed={state.horizontal === value}
              onSelect={() => run({ type: 'horizontal', value })}
            />
          ))}
        </div>
        <select
          aria-label={t('tableVerticalAlignment')}
          value={state.vertical}
          onChange={(event) => {
            const value = event.currentTarget.value
            if (value === 'top' || value === 'middle' || value === 'bottom') {
              run({ type: 'vertical', value })
            }
          }}
        >
          <option value="top">{t('tableAlignTop')}</option>
          <option value="middle">{t('tableAlignMiddle')}</option>
          <option value="bottom">{t('tableAlignBottom')}</option>
        </select>
        <div className="flex items-center gap-1">
          <input
            type="color"
            aria-label={t('tableCellFill')}
            title={t('tableCellFill')}
            value={state.color && /^#[0-9a-f]{6}$/i.test(state.color) ? state.color : '#ffffff'}
            onChange={(event) => run({ type: 'color', value: event.currentTarget.value })}
          />
          <ToolbarButton
            name={t('tableClearFill')}
            disabled={disabled}
            onSelect={() => run({ type: 'color', value: null })}
          >
            {t('tableClearFill')}
          </ToolbarButton>
        </div>
      </RibbonGroup>
      <RibbonGroup label={t('rows')}>{rows}</RibbonGroup>
      <RibbonGroup label={t('columns')}>{columns}</RibbonGroup>
      <RibbonGroup label={t('tableHeadersHeading')}>
        {headers}
        {button('tableHeadersDifferentiated', undefined, false, state.headers)}
      </RibbonGroup>
      <RibbonGroup label={t('tableSelect')}>
        {button('tableSelectRow')}
        {button('tableSelectColumn')}
        {button('tableSelectAll')}
      </RibbonGroup>
    </fieldset>
  )
}
