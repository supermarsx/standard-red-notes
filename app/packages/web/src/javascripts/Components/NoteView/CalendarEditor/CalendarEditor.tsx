import { WebApplication } from '@/Application/WebApplication'
import { classNames } from '@standardrednotes/utils'
import { FunctionComponent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NoteViewController } from '../Controller/NoteViewController'
import { useEditorPersistenceDebounce } from '../useEditorPersistenceDebounce'
import Icon from '@/Components/Icon/Icon'
import { getLocaleDescriptor } from '@/Internationalization/Locales'
import {
  CalendarDocument,
  CalendarEvent,
  CalendarOccurrence,
  CalendarRecurrenceFreq,
  buildMonthGrid,
  createCalendarId,
  createEmptyCalendarDocument,
  eventTimeOfDay,
  expandEventsForWindow,
  isTimedEvent,
  localIsoDateOf,
  mergeCalendarDocuments,
  parseCalendarDocument,
  serializeCalendarDocument,
  toIsoDate,
  todayIso,
} from './CalendarDocument'
import { calendarDate, createCalendarFormatters } from './calendarPresentation'
import { defaultICSFilename, downloadICS } from '@/Utils/ICS/downloadICS'
import { calendarEventToICS } from '@/Utils/ICS/icsAdapters'

/** Identifier stored in `note.editorIdentifier` to mark a note as a Calendar note. */
export { CalendarEditorIdentifier } from '@/Constants/StructuredNoteEditors'

const EVENT_COLORS = [
  ['#ef4444', 'notes:paletteRed'],
  ['#f59e0b', 'notes:paletteOrange'],
  ['#10b981', 'notes:paletteGreen'],
  ['#3b82f6', 'notes:paletteBlue'],
  ['#8b5cf6', 'notes:palettePurple'],
  ['#ec4899', 'notes:palettePink'],
] as const

const RECURRENCE_OPTIONS = [
  ['', 'calendarEditorNoRepeat'],
  ['daily', 'editor:scheduleRepeat_daily'],
  ['weekly', 'editor:scheduleRepeat_weekly'],
  ['monthly', 'editor:scheduleRepeat_monthly'],
  ['yearly', 'editor:scheduleRepeat_yearly'],
] as const

const RECURRENCE_UNITS = {
  daily: 'editor:scheduleUnit_day',
  weekly: 'editor:scheduleUnit_week',
  monthly: 'editor:scheduleUnit_month',
  yearly: 'editor:scheduleUnit_year',
} as const satisfies Record<CalendarRecurrenceFreq, string>

type Props = {
  application: WebApplication
  controller: NoteViewController
  readonly?: boolean
  customBackgroundColor?: string
  customTextColor?: string
}

export const CalendarEditor: FunctionComponent<Props> = ({
  controller,
  readonly,
  customBackgroundColor,
  customTextColor,
}) => {
  const { t, i18n } = useTranslation(['settings', 'editor', 'notes'])
  const locale = getLocaleDescriptor(i18n.language).code
  const format = useMemo(() => createCalendarFormatters(locale), [locale])
  const note = useRef(controller.item)
  const initialParse = useMemo(() => parseCalendarDocument(controller.item.text), [controller.item.text])
  const [document, setDocument] = useState<CalendarDocument>(initialParse.document)
  const [recoveryNotice, setRecoveryNotice] = useState(!initialParse.recovered)

  const today = useMemo(() => todayIso(), [])
  const initialMonth = useMemo(() => {
    const [y, m] = today.split('-')
    return { year: Number(y), month: Number(m) - 1 }
  }, [today])
  const [view, setView] = useState<{ year: number; month: number }>(initialMonth)
  /** The day (ISO) whose event list is currently expanded for editing. */
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  /**
   * The note text this editor last took in: what it loaded, or the last version
   * of the note it has seen. A note change carrying any other text was written
   * by someone — this editor's own save landing (`savingText`), another device,
   * or other code on this device — and is read whatever its source. Comparing
   * text, rather than arming a "skip the next change" flag, is what keeps a
   * change this editor did not make from being mistaken for the echo of its own
   * save and dropped.
   */
  const agreedText = useRef(controller.item.text)
  /** The text of a save this editor has handed over that the note does not hold yet. */
  const savingText = useRef<string | undefined>(undefined)
  /** The calendar as this editor shows it, including edits not yet saved. */
  const currentDocument = useRef(initialParse.document)
  /** True from an edit until the note is seen to hold it. */
  const hasUnsavedEdit = useRef(false)

  const isReadonly = note.current.locked || Boolean(readonly)

  const persistDocument = useCallback(
    (doc: CalendarDocument) => {
      const text = serializeCalendarDocument(doc)
      // Nothing to write — unless an earlier save is still queued, in which case
      // this one has to go out to replace it.
      if (text === agreedText.current && savingText.current === undefined) {
        hasUnsavedEdit.current = false
        return
      }
      savingText.current = text
      void controller.saveAndAwaitLocalPropagation({
        text,
        isUserModified: true,
        previews: {
          previewPlain: `Calendar: ${doc.events.length} ${doc.events.length === 1 ? 'event' : 'events'}`,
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
    (updater: (doc: CalendarDocument) => CalendarDocument) => {
      if (isReadonly) {
        return
      }
      const next = updater(currentDocument.current)
      currentDocument.current = next
      hasUnsavedEdit.current = true
      setDocument(next)
      persist(next)
    },
    [isReadonly, persist],
  )

  // Take in every version of the note, including ones this editor did not write.
  useEffect(() => {
    const disposer = controller.addNoteInnerValueChangeObserver((updatedNote) => {
      if (updatedNote.uuid !== note.current.uuid) {
        return
      }
      note.current = updatedNote
      const text = updatedNote.text
      if (text === savingText.current) {
        // This editor's own save has landed.
        savingText.current = undefined
        agreedText.current = text
        hasUnsavedEdit.current = serializeCalendarDocument(currentDocument.current) !== text
        return
      }
      if (text === agreedText.current) {
        return
      }

      const theirs = parseCalendarDocument(text).document
      if (!hasUnsavedEdit.current) {
        agreedText.current = text
        currentDocument.current = theirs
        setDocument(theirs)
        return
      }
      // An edit made here is not in the note yet. Showing `theirs` alone would
      // take it off the screen, and its save — still waiting, or already queued
      // — would then overwrite what just arrived. Merge the two, and put the
      // merge in place of both the waiting edit and the queued save.
      const base = parseCalendarDocument(agreedText.current).document
      const merged = mergeCalendarDocuments(base, currentDocument.current, theirs)
      agreedText.current = text
      currentDocument.current = merged
      setDocument(merged)
      persist(merged)
      controller.flushEditorSerialize()
    })
    return disposer
  }, [controller, persist])

  const grid = useMemo(() => buildMonthGrid(view.year, view.month, format.firstWeekday), [view, format.firstWeekday])

  // Expand events (including recurring ones) across the visible grid for fast
  // per-cell lookup. Each cell gets the occurrences that fall on it.
  const occurrencesByDate = useMemo(() => {
    return expandEventsForWindow(
      document.events,
      grid.map((cell) => cell.date),
    )
  }, [document.events, grid])

  const goToMonth = useCallback((direction: -1 | 1) => {
    setView((prev) => {
      const nextMonthIndex = prev.month + direction
      if (nextMonthIndex < 0) {
        return { year: prev.year - 1, month: 11 }
      }
      if (nextMonthIndex > 11) {
        return { year: prev.year + 1, month: 0 }
      }
      return { year: prev.year, month: nextMonthIndex }
    })
  }, [])

  const goToToday = useCallback(() => {
    setView(initialMonth)
    setSelectedDate(today)
  }, [initialMonth, today])

  const addEvent = useCallback(
    (date: string) => {
      if (isReadonly) {
        return
      }
      const id = createCalendarId('evt')
      updateDocument((doc) => ({
        ...doc,
        events: [...doc.events, { id, date, title: '' }],
      }))
    },
    [isReadonly, updateDocument],
  )

  const updateEvent = useCallback(
    (id: string, patch: Partial<CalendarEvent>) => {
      updateDocument((doc) => ({
        ...doc,
        events: doc.events.map((event) => (event.id === id ? { ...event, ...patch } : event)),
      }))
    },
    [updateDocument],
  )

  const deleteEvent = useCallback(
    (id: string) => {
      updateDocument((doc) => ({ ...doc, events: doc.events.filter((event) => event.id !== id) }))
    },
    [updateDocument],
  )

  /**
   * Replace a single event with the result of `transform`. Unlike
   * {@link updateEvent}'s shallow patch, this lets a transform *remove* optional
   * fields (e.g. clearing `start`/`end` when switching back to all-day).
   */
  const replaceEvent = useCallback(
    (id: string, transform: (event: CalendarEvent) => CalendarEvent) => {
      updateDocument((doc) => ({
        ...doc,
        events: doc.events.map((event) => (event.id === id ? transform(event) : event)),
      }))
    },
    [updateDocument],
  )

  /** Toggle an event between all-day and timed (default 09:00 on its date). */
  const setEventAllDay = useCallback(
    (event: CalendarEvent, allDay: boolean) => {
      replaceEvent(event.id, (prev) => {
        if (allDay) {
          // Drop only what makes the event timed. Everything else it carries,
          // including keys this build does not know, stays.
          const { allDay: _allDay, start: _start, end: _end, ...rest } = prev
          return rest
        }
        const start = prev.start && isTimedEvent(prev) ? prev.start : `${prev.date}T09:00`
        const startIso = new Date(start).toISOString()
        return { ...prev, allDay: false, start: startIso, date: localIsoDateOf(startIso) }
      })
    },
    [replaceEvent],
  )

  /** Set the time-of-day (local "HH:MM") on a timed event, keeping its day. */
  const setEventTime = useCallback(
    (event: CalendarEvent, time: string) => {
      const [h, m] = time.split(':')
      const d = new Date(event.start ?? `${event.date}T00:00`)
      if (Number.isNaN(d.getTime())) {
        return
      }
      d.setHours(Number(h) || 0, Number(m) || 0, 0, 0)
      const startIso = d.toISOString()
      replaceEvent(event.id, (prev) => ({ ...prev, allDay: false, start: startIso, date: localIsoDateOf(startIso) }))
    },
    [replaceEvent],
  )

  /** Set or clear an event's recurrence. Empty freq clears it. */
  const setEventRecurrence = useCallback(
    (event: CalendarEvent, freq: '' | CalendarRecurrenceFreq, interval: number) => {
      replaceEvent(event.id, (prev) => {
        if (!freq) {
          const { recurrence: _removed, ...rest } = prev
          return rest
        }
        const clean = interval >= 1 ? Math.floor(interval) : 1
        return { ...prev, recurrence: clean > 1 ? { freq, interval: clean } : { freq } }
      })
    },
    [replaceEvent],
  )

  const onDayClick = useCallback((date: string) => {
    setSelectedDate((prev) => (prev === date ? null : date))
  }, [])

  // The day editor edits source events anchored on the selected day, plus a
  // read-only note of recurring occurrences that merely *land* on this day.
  const selectedEvents = useMemo(
    () => (selectedDate ? document.events.filter((event) => event.date === selectedDate) : []),
    [selectedDate, document.events],
  )
  const selectedRecurringHits = useMemo<CalendarOccurrence[]>(() => {
    if (!selectedDate) {
      return []
    }
    return (occurrencesByDate.get(selectedDate) ?? []).filter((occ) => occ.event.date !== selectedDate)
  }, [selectedDate, occurrencesByDate])

  const exportICS = useCallback(() => {
    if (document.events.length === 0) {
      return
    }
    const noteTitle = note.current.title
    const noteUuid = note.current.uuid
    const labels = {
      untitled: t('calendarAggregateUntitledEvent'),
      source: (title: string) => t('calendarEditorExportSource', { title }),
    }
    downloadICS(
      document.events.map((event) => calendarEventToICS(event, noteUuid, noteTitle, labels)),
      defaultICSFilename(noteTitle?.trim() || t('calendar')),
    )
  }, [document.events, t])

  return (
    <div
      className="flex h-full w-full flex-grow flex-col overflow-hidden"
      style={{ backgroundColor: customBackgroundColor, color: customTextColor }}
    >
      {/* Toolbar */}
      <div className="border-border bg-contrast flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="clock" className="text-info flex-shrink-0" />
          <span className="truncate text-sm font-bold">
            {format.month(calendarDate(toIsoDate(view.year, view.month, 1)))}
          </span>
        </div>
        <div className="ms-auto flex items-center gap-1">
          <button
            className="hover:bg-default rounded p-1"
            onClick={() => goToMonth(-1)}
            title={t('calendarAggregatePreviousMonth')}
            aria-label={t('calendarAggregatePreviousMonth')}
          >
            <Icon type="chevron-left" size="small" className="rtl:rotate-180" />
          </button>
          <button
            className="hover:bg-default rounded px-2 py-1 text-sm"
            onClick={goToToday}
            title={t('calendarAggregateGoToToday')}
          >
            {t('calendarAggregateToday')}
          </button>
          <button
            className="hover:bg-default rounded p-1"
            onClick={() => goToMonth(1)}
            title={t('calendarAggregateNextMonth')}
            aria-label={t('calendarAggregateNextMonth')}
          >
            <Icon type="chevron-right" size="small" className="rtl:rotate-180" />
          </button>
          <button
            className="hover:bg-default rounded p-1 disabled:opacity-40"
            onClick={exportICS}
            disabled={document.events.length === 0}
            title={t('calendarEditorExport')}
            aria-label={t('calendarEditorExport')}
          >
            <Icon type="download" size="small" />
          </button>
        </div>
      </div>

      {recoveryNotice && (
        <div className="border-warning bg-warning-faded text-accessory-tint-3 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
          <span role="status">{t('calendarEditorRecoveryNotice')}</span>
          <button className="ms-auto underline" onClick={() => setRecoveryNotice(false)}>
            {t('notes:flashcardsDismiss')}
          </button>
        </div>
      )}

      {/* Month grid (scrolls on small screens). */}
      <div className="min-h-0 flex-grow overflow-auto p-2">
        <div className="grid grid-cols-7 gap-px">
          {format.weekdays.map(({ day, full, short, narrow }) => (
            <div key={day} className="text-passive-1 px-1 py-1 text-center text-xs font-bold tracking-wide uppercase">
              <span className="sr-only">{full}</span>
              <span aria-hidden="true" className="hidden sm:inline">
                {short}
              </span>
              <span aria-hidden="true" className="sm:hidden">
                {narrow}
              </span>
            </div>
          ))}
          {grid.map((cell) => {
            const dayEvents = occurrencesByDate.get(cell.date) ?? []
            const isToday = cell.date === today
            const isSelected = cell.date === selectedDate
            return (
              <button
                key={cell.date}
                onClick={() => onDayClick(cell.date)}
                onDoubleClick={() => addEvent(cell.date)}
                className={classNames(
                  'flex min-h-[3.5rem] flex-col items-stretch rounded border p-1 text-start align-top transition-colors sm:min-h-[5rem]',
                  cell.inMonth ? 'bg-default' : 'bg-contrast text-passive-2',
                  isSelected ? 'border-info' : 'border-border',
                  'hover:border-info',
                )}
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                title={cell.inMonth && !isReadonly ? t('calendarEditorDayHint') : undefined}
              >
                <span className="sr-only">{format.date(calendarDate(cell.date))}</span>
                <span
                  aria-hidden="true"
                  className={classNames(
                    'mb-0.5 inline-flex h-5 w-5 items-center justify-center self-start rounded-full text-xs',
                    isToday ? 'bg-info text-info-contrast font-bold' : 'text-passive-1',
                  )}
                >
                  {format.dayNumber(cell.day)}
                </span>
                <span className="flex flex-col gap-0.5 overflow-hidden">
                  {dayEvents.slice(0, 3).map((occ) => (
                    <span
                      key={`${occ.event.id}-${occ.date}`}
                      className="truncate rounded px-1 text-[0.625rem] leading-tight"
                      style={{
                        backgroundColor: occ.event.color ?? 'var(--sn-stylekit-info-color)',
                        color: '#ffffff',
                      }}
                      title={occ.event.recurrence ? t('calendarEditorRecurringEvent') : undefined}
                    >
                      {occ.time && <>{format.time(occ.time)} </>}
                      <bdi>{occ.event.title || t('calendarAggregateUntitledEvent')}</bdi>
                    </span>
                  ))}
                  {dayEvents.length > 3 && (
                    <span className="text-passive-1 px-1 text-[0.625rem]">
                      {t('calendarAggregateMore', { count: dayEvents.length - 3 })}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Selected day event editor. */}
      {selectedDate && (
        <div className="border-border bg-default max-h-[40%] overflow-auto border-t px-3 py-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-bold">
              <time dateTime={selectedDate}>{format.date(calendarDate(selectedDate))}</time>
            </h3>
            <div className="flex items-center gap-2">
              {!isReadonly && (
                <button
                  className="bg-info text-info-contrast flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold hover:opacity-90"
                  onClick={() => addEvent(selectedDate)}
                >
                  <Icon type="add" size="small" />
                  {t('calendarEditorAddEvent')}
                </button>
              )}
              <button
                className="hover:bg-contrast rounded p-1"
                onClick={() => setSelectedDate(null)}
                aria-label={t('calendarAggregateCloseDay')}
                title={t('calendarAggregateCloseDay')}
              >
                <Icon type="close" size="small" />
              </button>
            </div>
          </div>
          {selectedEvents.length === 0 && selectedRecurringHits.length === 0 ? (
            <p className="text-passive-1 text-xs">{t('calendarEditorNoEvents')}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {selectedEvents.map((event) => {
                const timed = isTimedEvent(event)
                const time = eventTimeOfDay(event) ?? '09:00'
                return (
                  <li key={event.id} className="border-border flex flex-col gap-1.5 rounded border p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="border-border bg-default text-text min-w-0 flex-grow rounded border px-2 py-1 text-sm disabled:opacity-50"
                        value={event.title}
                        placeholder={t('calendarEditorEventTitle')}
                        aria-label={t('calendarEditorEventTitle')}
                        dir="auto"
                        disabled={isReadonly}
                        onChange={(e) => updateEvent(event.id, { title: e.target.value })}
                      />
                      <button
                        className="text-danger hover:bg-contrast rounded p-1 disabled:opacity-30"
                        disabled={isReadonly}
                        onClick={() => deleteEvent(event.id)}
                        title={t('calendarEditorDeleteEvent')}
                        aria-label={t('calendarEditorDeleteEvent')}
                      >
                        <Icon type="trash" size="small" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="date"
                        lang={locale}
                        aria-label={t('calendarEditorEventDate')}
                        className="border-border bg-default text-text rounded border px-2 py-1 text-xs disabled:opacity-50"
                        value={event.date}
                        disabled={isReadonly}
                        onChange={(e) => {
                          if (e.target.value) {
                            updateEvent(event.id, { date: e.target.value })
                            setSelectedDate(e.target.value)
                          }
                        }}
                      />
                      <label className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={!timed}
                          disabled={isReadonly}
                          onChange={(e) => setEventAllDay(event, e.target.checked)}
                        />
                        {t('calendarEditorAllDay')}
                      </label>
                      {timed && (
                        <input
                          type="time"
                          lang={locale}
                          className="border-border bg-default text-text rounded border px-2 py-1 text-xs disabled:opacity-50"
                          value={time}
                          disabled={isReadonly}
                          onChange={(e) => e.target.value && setEventTime(event, e.target.value)}
                          aria-label={t('calendarEditorEventTime')}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        className="border-border bg-default text-text rounded border px-2 py-1 text-xs disabled:opacity-50"
                        value={event.recurrence?.freq ?? ''}
                        disabled={isReadonly}
                        aria-label={t('editor:scheduleRepeatField')}
                        onChange={(e) =>
                          setEventRecurrence(
                            event,
                            e.target.value as '' | CalendarRecurrenceFreq,
                            event.recurrence?.interval ?? 1,
                          )
                        }
                      >
                        {RECURRENCE_OPTIONS.map(([value, key]) => (
                          <option key={value} value={value}>
                            {t(key)}
                          </option>
                        ))}
                      </select>
                      {event.recurrence && (
                        <label className="flex items-center gap-1">
                          {t('calendarEditorRepeatInterval', { unit: t(RECURRENCE_UNITS[event.recurrence.freq]) })}
                          <input
                            type="number"
                            lang={locale}
                            min={1}
                            max={365}
                            className="border-border bg-default text-text w-14 rounded border px-2 py-1 text-xs disabled:opacity-50"
                            value={event.recurrence.interval ?? 1}
                            disabled={isReadonly}
                            onChange={(e) =>
                              setEventRecurrence(event, event.recurrence?.freq ?? 'daily', Number(e.target.value) || 1)
                            }
                          />
                        </label>
                      )}
                      <div className="ms-auto flex items-center gap-1">
                        {EVENT_COLORS.map(([color, name]) => (
                          <button
                            key={color}
                            className={classNames(
                              'h-4 w-4 rounded-full border',
                              event.color === color ? 'border-info' : 'border-border',
                            )}
                            style={{ backgroundColor: color }}
                            disabled={isReadonly}
                            title={t('calendarEditorSetColor', { color: t(name) })}
                            aria-label={t('calendarEditorSetColor', { color: t(name) })}
                            aria-pressed={event.color === color}
                            onClick={() => updateEvent(event.id, { color: event.color === color ? undefined : color })}
                          />
                        ))}
                      </div>
                    </div>
                  </li>
                )
              })}
              {selectedRecurringHits.map((occ) => (
                <li
                  key={`hit-${occ.event.id}`}
                  className="border-border text-passive-1 flex items-center gap-2 rounded border border-dashed px-2 py-1 text-xs"
                >
                  <Icon type="restore" size="small" className="flex-shrink-0" />
                  <span className="truncate">
                    {occ.time && <>{format.time(occ.time)} </>}
                    <bdi>{occ.event.title || t('calendarAggregateUntitledEvent')}</bdi>
                  </span>
                  <span className="ms-auto whitespace-nowrap">
                    {t('calendarEditorRepeatsFrom', { date: format.date(calendarDate(occ.event.date)) })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

export const initializeCalendarNoteText = (): string => serializeCalendarDocument(createEmptyCalendarDocument())
