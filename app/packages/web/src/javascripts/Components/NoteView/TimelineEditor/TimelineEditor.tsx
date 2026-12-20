import { WebApplication } from '@/Application/WebApplication'
import { isPayloadSourceRetrieved } from '@standardrednotes/snjs'
import { classNames } from '@standardrednotes/utils'
import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NoteViewController } from '../Controller/NoteViewController'
import { useEditorPersistenceDebounce } from '../useEditorPersistenceDebounce'
import Icon from '@/Components/Icon/Icon'
import {
  TimelineDocument,
  TimelineItem,
  computeTimelineLayout,
  createEmptyTimelineDocument,
  createTimelineId,
  encodeTimelinePreview,
  normalizeTimelineDate,
  parseTimelineDocument,
  serializeTimelineDocument,
} from './TimelineDocument'

/** Identifier stored in `note.editorIdentifier` to mark a note as a Timeline note. */
export { TimelineEditorIdentifier } from '@/Constants/StructuredNoteEditors'

const ITEM_COLORS = [
  { color: '#ef4444', label: 'notes:paletteRed' },
  { color: '#f59e0b', label: 'notes:paletteOrange' },
  { color: '#10b981', label: 'notes:paletteGreen' },
  { color: '#3b82f6', label: 'notes:paletteBlue' },
  { color: '#8b5cf6', label: 'notes:palettePurple' },
  { color: '#ec4899', label: 'notes:palettePink' },
] as const

type Props = {
  application: WebApplication
  controller: NoteViewController
  readonly?: boolean
  customBackgroundColor?: string
  customTextColor?: string
}

const todayIso = (): string => {
  const now = new Date()
  return `${now.getFullYear().toString().padStart(4, '0')}-${(now.getMonth() + 1)
    .toString()
    .padStart(2, '0')}-${now.getDate().toString().padStart(2, '0')}`
}

function formatTimelineRange(formatter: Intl.DateTimeFormat, start: string, end: string): string {
  const first = new Date(`${start}T00:00:00Z`)
  const last = new Date(`${end}T00:00:00Z`)
  if (
    !Number.isFinite(first.getTime()) ||
    !Number.isFinite(last.getTime()) ||
    first.toISOString().slice(0, 10) !== start ||
    last.toISOString().slice(0, 10) !== end ||
    first > last
  ) {
    return start === end ? start : `${start} – ${end}`
  }
  return formatter.formatRange(first, last)
}

export const TimelineEditor: FunctionComponent<Props> = ({
  controller,
  readonly,
  customBackgroundColor,
  customTextColor,
}) => {
  const { t, i18n } = useTranslation(['editor', 'notes', 'common'])
  const locale = i18n.resolvedLanguage
  const dateFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', calendar: 'gregory', timeZone: 'UTC' }),
    [locale],
  )
  const note = useRef(controller.item)
  const initialParse = useMemo(() => parseTimelineDocument(controller.item.text), [controller.item.text])
  const [document, setDocument] = useState<TimelineDocument>(initialParse.document)
  const [recoveryNotice, setRecoveryNotice] = useState(!initialParse.recovered)

  const ignoreNextChange = useRef(false)

  const isReadonly = note.current.locked || Boolean(readonly)

  const persistDocument = useCallback(
    (doc: TimelineDocument) => {
      ignoreNextChange.current = true
      void controller.saveAndAwaitLocalPropagation({
        text: serializeTimelineDocument(doc),
        isUserModified: true,
        previews: {
          previewPlain: encodeTimelinePreview(doc),
          previewHtml: undefined,
        },
      })
    },
    [controller],
  )
  const persist = useEditorPersistenceDebounce({
    controller,
    noteUuid: controller.item.uuid,
    persist: persistDocument,
    disabled: isReadonly,
  })

  const updateDocument = useCallback(
    (updater: (doc: TimelineDocument) => TimelineDocument) => {
      setDocument((prev) => {
        const next = updater(prev)
        persist(next)
        return next
      })
    },
    [persist],
  )

  // Sync external (remote/retrieved) changes into the local timeline.
  useEffect(() => {
    const disposer = controller.addNoteInnerValueChangeObserver((updatedNote, source) => {
      if (updatedNote.uuid !== note.current.uuid) {
        return
      }
      note.current = updatedNote
      if (ignoreNextChange.current) {
        ignoreNextChange.current = false
        return
      }
      if (isPayloadSourceRetrieved(source)) {
        const { document: parsed } = parseTimelineDocument(updatedNote.text)
        setDocument(parsed)
      }
    })
    return disposer
  }, [controller])

  const layout = useMemo(() => computeTimelineLayout(document.items), [document.items])
  const barsById = useMemo(() => {
    const map = new Map<string, { offset: number; width: number }>()
    for (const bar of layout.bars) {
      map.set(bar.id, { offset: bar.offset, width: bar.width })
    }
    return map
  }, [layout.bars])

  const addItem = useCallback(() => {
    if (isReadonly) {
      return
    }
    const start = todayIso()
    const item = { id: createTimelineId('item'), label: t('timelineNoteNewItem'), start, end: start }
    updateDocument((doc) => ({
      ...doc,
      items: [...doc.items, item],
    }))
  }, [isReadonly, t, updateDocument])

  const updateItem = useCallback(
    (id: string, patch: Partial<TimelineItem>) => {
      updateDocument((doc) => ({
        ...doc,
        items: doc.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      }))
    },
    [updateDocument],
  )

  const deleteItem = useCallback(
    (id: string) => {
      updateDocument((doc) => ({ ...doc, items: doc.items.filter((item) => item.id !== id) }))
    },
    [updateDocument],
  )

  // Keep start <= end when editing a date field.
  const setItemStart = useCallback(
    (item: TimelineItem, value: string) => {
      const normalized = normalizeTimelineDate(value) ?? item.start
      const end = normalized > item.end ? normalized : item.end
      updateItem(item.id, { start: normalized, end })
    },
    [updateItem],
  )

  const setItemEnd = useCallback(
    (item: TimelineItem, value: string) => {
      const normalized = normalizeTimelineDate(value) ?? item.end
      const start = normalized < item.start ? normalized : item.start
      updateItem(item.id, { start, end: normalized })
    },
    [updateItem],
  )

  return (
    <div
      className="flex h-full w-full flex-grow flex-col overflow-hidden"
      style={{ backgroundColor: customBackgroundColor, color: customTextColor }}
    >
      {/* Toolbar */}
      <div className="border-border bg-contrast flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="history" className="text-info flex-shrink-0" />
          <span className="truncate text-sm font-bold">{t('notes:noteTypePickerTimeline')}</span>
          <span className="text-neutral truncate text-xs">
            {t('timelineNoteItemCount', { count: document.items.length })}
            {layout.minDate && layout.maxDate && (
              <>
                {' '}
                · <bdi>{formatTimelineRange(dateFormatter, layout.minDate, layout.maxDate)}</bdi>
              </>
            )}
          </span>
        </div>
        <div className="ms-auto flex items-center gap-1">
          <button
            className="hover:bg-default flex items-center gap-1 rounded px-2 py-1 text-sm disabled:opacity-50"
            onClick={addItem}
            disabled={isReadonly}
            title={t('timelineNoteAddItem')}
            aria-label={t('timelineNoteAddItem')}
          >
            <Icon type="add" size="small" />
            <span className="hidden sm:inline">{t('timelineNoteAddItem')}</span>
          </button>
        </div>
      </div>

      {recoveryNotice && (
        <div className="border-warning bg-warning-faded text-accessory-tint-3 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
          <span role="status">{t('timelineNoteRecoveryNotice')}</span>
          <button className="ms-auto underline" onClick={() => setRecoveryNotice(false)}>
            {t('common:close')}
          </button>
        </div>
      )}

      <div className="min-h-0 flex-grow overflow-auto">
        {document.items.length === 0 ? (
          <div className="text-neutral flex h-full flex-col items-center justify-center px-6 text-center text-sm">
            <p className="font-semibold">{t('timelineNoteEmpty')}</p>
            {!isReadonly && (
              <>
                <p>{t('timelineNoteEmptyHelp')}</p>
                <button
                  className="bg-info text-info-contrast mt-3 rounded px-3 py-1.5 text-sm font-semibold hover:opacity-90"
                  onClick={addItem}
                >
                  {t('timelineNoteAddItem')}
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Waterfall / Gantt chart. Scrolls horizontally on small screens. */}
            <div className="border-border overflow-x-auto border-b p-3">
              <div className="min-w-[28rem]">
                {document.items.map((item) => {
                  const bar = barsById.get(item.id)
                  const offsetPct = `${(bar?.offset ?? 0) * 100}%`
                  const widthPct = `${Math.max((bar?.width ?? 0) * 100, 1)}%`
                  const range = formatTimelineRange(dateFormatter, item.start, item.end)
                  const label = item.label || t('timelineNoteUntitled')
                  return (
                    <div key={item.id} className="mb-1.5 flex items-center gap-2">
                      <div className="text-text w-28 flex-shrink-0 truncate text-xs sm:w-40" title={label}>
                        <bdi className={classNames(!item.label && 'text-passive-2')}>{label}</bdi>
                      </div>
                      <div className="bg-contrast relative h-5 flex-grow rounded">
                        <div
                          className="absolute top-0 h-full rounded"
                          style={{
                            insetInlineStart: offsetPct,
                            width: widthPct,
                            backgroundColor: item.color ?? 'var(--sn-stylekit-info-color)',
                          }}
                          title={range}
                          role="img"
                          aria-label={range}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Editable item list. */}
            <div className="p-3">
              <ul className="flex flex-col gap-2">
                {document.items.map((item) => (
                  <li key={item.id} className="border-border flex flex-wrap items-center gap-2 rounded border p-2">
                    <input
                      className="border-border bg-default text-text min-w-0 flex-grow rounded border px-2 py-1 text-sm disabled:opacity-50"
                      value={item.label}
                      placeholder={t('timelineNoteItemLabel')}
                      aria-label={t('timelineNoteItemLabel')}
                      dir="auto"
                      disabled={isReadonly}
                      onChange={(e) => updateItem(item.id, { label: e.target.value })}
                    />
                    <label className="text-passive-1 flex items-center gap-1 text-xs">
                      <span className="hidden sm:inline">{t('timelineNoteStartDate')}</span>
                      <input
                        type="date"
                        aria-label={t('timelineNoteStartDate')}
                        className="border-border bg-default text-text rounded border px-2 py-1 text-xs disabled:opacity-50"
                        value={item.start}
                        disabled={isReadonly}
                        onChange={(e) => e.target.value && setItemStart(item, e.target.value)}
                      />
                    </label>
                    <label className="text-passive-1 flex items-center gap-1 text-xs">
                      <span className="hidden sm:inline">{t('timelineNoteEndDate')}</span>
                      <input
                        type="date"
                        aria-label={t('timelineNoteEndDate')}
                        className="border-border bg-default text-text rounded border px-2 py-1 text-xs disabled:opacity-50"
                        value={item.end}
                        disabled={isReadonly}
                        onChange={(e) => e.target.value && setItemEnd(item, e.target.value)}
                      />
                    </label>
                    <div className="flex items-center gap-1">
                      {ITEM_COLORS.map(({ color, label }) => {
                        const selected = item.color === color
                        const action = t(selected ? 'timelineNoteClearColor' : 'timelineNoteSetColor', {
                          color: t(label),
                        })
                        return (
                          <button
                            key={color}
                            className={classNames(
                              'h-4 w-4 rounded-full border',
                              selected ? 'border-info' : 'border-border',
                            )}
                            style={{ backgroundColor: color }}
                            disabled={isReadonly}
                            title={action}
                            aria-label={action}
                            aria-pressed={selected}
                            onClick={() => updateItem(item.id, { color: selected ? undefined : color })}
                          />
                        )
                      })}
                    </div>
                    <button
                      className="text-danger hover:bg-contrast rounded p-1 disabled:opacity-30"
                      disabled={isReadonly}
                      onClick={() => deleteItem(item.id)}
                      title={t('timelineNoteDeleteItem')}
                      aria-label={t('timelineNoteDeleteItem')}
                    >
                      <Icon type="trash" size="small" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export const initializeTimelineNoteText = (): string => serializeTimelineDocument(createEmptyTimelineDocument())
