import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MultiKeySortOptions, SortKey, SortKeyType } from './LineSortMultiKey'

type Separator = MultiKeySortOptions['separator']

type KeyRow = {
  enabled: boolean
  /** Field numbers start at 1 in the dialog. */
  field: number
  type: SortKeyType
  direction: SortKey['direction']
}

const SEPARATORS = {
  whitespace: 'sortDialogWhitespace',
  tab: 'sortDialogTab',
  comma: 'sortDialogComma',
  space: 'sortDialogSpace',
} as const satisfies Record<Separator, string>

const DEFAULT_ROWS: KeyRow[] = [
  { enabled: true, field: 1, type: 'text', direction: 'asc' },
  { enabled: false, field: 2, type: 'text', direction: 'asc' },
  { enabled: false, field: 3, type: 'text', direction: 'asc' },
]

/**
 * Word-style "Sort" dialog body (rendered inside the Super editor modal): choose a
 * field separator and up to three ordered sort keys.
 */
const MultiKeySortDialog = ({
  onApply,
  onClose,
}: {
  onApply: (options: MultiKeySortOptions) => void
  onClose: () => void
}) => {
  const { t } = useTranslation(['editor', 'common', 'notes'])
  const [separator, setSeparator] = useState<Separator>('whitespace')
  const [rows, setRows] = useState<KeyRow[]>(DEFAULT_ROWS)

  const updateRow = (index: number, patch: Partial<KeyRow>) =>
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))

  const apply = () => {
    const keys: SortKey[] = rows
      .filter((row) => row.enabled)
      .map((row) => ({ field: Math.max(0, row.field - 1), type: row.type, direction: row.direction }))
    if (keys.length === 0) {
      onClose()
      return
    }
    onApply({ separator, keys })
  }

  return (
    <div className="srn-ribbon-fields flex w-[min(90vw,30rem)] flex-col gap-3 text-sm">
      <p className="text-passive-0">{t('sortDialogHelp')}</p>

      <label className="flex items-center justify-between gap-2">
        <span className="font-semibold">{t('sortDialogSeparator')}</span>
        <select
          className="border-border bg-default rounded border px-2 py-1"
          value={separator}
          onChange={(event) => setSeparator(event.target.value as Separator)}
        >
          {Object.entries(SEPARATORS).map(([value, key]) => (
            <option key={value} value={value}>
              {t(key)}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <div key={index} className="border-border flex flex-wrap items-center gap-2 rounded border p-2">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={row.enabled}
                onChange={(event) => updateRow(index, { enabled: event.target.checked })}
              />
              <span className="min-w-16 font-semibold">{index === 0 ? t('notes:sortBy') : t('sortDialogThenBy')}</span>
            </label>
            <label className="flex items-center gap-1">
              {t('sortDialogField')}
              <input
                type="number"
                min={1}
                className="border-border bg-default w-16 rounded border px-1.5 py-1 disabled:opacity-50"
                value={row.field}
                disabled={!row.enabled}
                onChange={(event) => updateRow(index, { field: Math.max(1, Number(event.target.value) || 1) })}
              />
            </label>
            <select
              aria-label={t('sortDialogType')}
              className="border-border bg-default rounded border px-1.5 py-1 disabled:opacity-50"
              value={row.type}
              disabled={!row.enabled}
              onChange={(event) => updateRow(index, { type: event.target.value as SortKeyType })}
            >
              <option value="text">{t('sortDialogText')}</option>
              <option value="number">{t('sortDialogNumber')}</option>
            </select>
            <select
              aria-label={t('sortDialogDirection')}
              className="border-border bg-default rounded border px-1.5 py-1 disabled:opacity-50"
              value={row.direction}
              disabled={!row.enabled}
              onChange={(event) => updateRow(index, { direction: event.target.value as SortKey['direction'] })}
            >
              <option value="asc">{t('sortDialogAscending')}</option>
              <option value="desc">{t('sortDialogDescending')}</option>
            </select>
          </div>
        ))}
      </div>

      <div className="mt-1 flex justify-end gap-2">
        <button type="button" className="border-border hover:bg-contrast rounded border px-3 py-1.5" onClick={onClose}>
          {t('common:cancel')}
        </button>
        <button
          type="button"
          className="bg-info text-info-contrast rounded px-3 py-1.5 font-semibold hover:brightness-110"
          onClick={apply}
        >
          {t('sortDialogSubmit')}
        </button>
      </div>
    </div>
  )
}

export default MultiKeySortDialog
