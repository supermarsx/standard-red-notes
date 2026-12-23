import { createContext, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Icon from '../Icon/Icon'
import Popover from '../Popover/Popover'

export const defaults = {
  preview: true,
  tags: true,
  type: false,
  modified: true,
  created: true,
  pinned: false,
  protected: false,
  id: false,
}
type Options = typeof defaults
type Key = keyof Options
const keys = Object.keys(defaults) as Key[]
const storageKey = 'srn.notes.explorer.columns.v1'
export const ColumnContext = createContext(defaults)
export function readColumns() {
  const columns = { ...defaults }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}')
    for (const key of keys) {
      if (typeof saved?.[key] === 'boolean') {
        columns[key] = saved[key]
      }
    }
  } catch {
    // Storage may be disabled in a private window.
  }
  return columns
}

export function ColumnOptions({
  columns,
  change,
  hideTags,
  hideDate,
  hidePreview,
}: {
  columns: Options
  change: (options: Options) => void
  hideTags?: boolean
  hideDate?: boolean
  hidePreview?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const { t } = useTranslation('notes')
  const label = t('editor:columns', { defaultValue: 'Columns' })
  const labels = {
    preview: t('preview', { defaultValue: 'Preview' }),
    tags: t('navigation:tags'),
    type: t('noteType'),
    modified: t('modified'),
    created: t('creationDate'),
    pinned: t('pinned', { defaultValue: 'Pinned' }),
    protected: t('protected'),
    id: t('noteId', { defaultValue: 'Note ID' }),
  }
  const save = (value: Options) => {
    change(value)
    try {
      localStorage.setItem(storageKey, JSON.stringify(value))
    } catch {
      // Keep session preferences usable when browser storage is unavailable.
    }
  }
  return (
    <>
      <button
        type="button"
        ref={ref}
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="hover:bg-contrast flex items-center gap-1 rounded px-2 py-1"
      >
        <Icon type="tune" size="small" />
        <span>{label}</span>
      </button>
      <Popover
        title={label}
        open={open}
        togglePopover={() => setOpen(false)}
        anchorElement={ref}
        side="bottom"
        align="end"
        containerClassName="md:!min-w-0 md:!w-56"
      >
        <fieldset className="text-text p-2 text-sm">
          <legend className="px-2 pt-3 font-medium">{label}</legend>
          {keys.map((key) => {
            const hidden =
              key === 'tags'
                ? hideTags
                : key === 'preview'
                  ? hidePreview
                  : key === 'created' || key === 'modified'
                    ? hideDate
                    : false
            return (
              <label
                key={key}
                className="hover:bg-contrast flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 has-disabled:opacity-50"
              >
                <input
                  type="checkbox"
                  disabled={hidden}
                  checked={!hidden && columns[key]}
                  onChange={() => save({ ...columns, [key]: !columns[key] })}
                />
                {labels[key]}
              </label>
            )
          })}
          <button
            type="button"
            className="border-border text-info mt-1 w-full border-t p-2 text-start"
            onClick={() => save(defaults)}
          >
            {t('reset', { defaultValue: 'Reset columns' })}
          </button>
        </fieldset>
      </Popover>
    </>
  )
}
