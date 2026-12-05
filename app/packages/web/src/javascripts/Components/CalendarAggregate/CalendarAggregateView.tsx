import { forwardRef, ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { ApplicationEvent, ContentType, SNNote } from '@standardnotes/snjs'
import { classNames } from '@standardnotes/utils'
import { WebApplication } from '@/Application/WebApplication'
import Icon from '@/Components/Icon/Icon'
import { AppPaneId } from '../Panes/AppPaneMetadata'
import { buildMonthGrid, todayIso } from '../NoteView/CalendarEditor/CalendarDocument'
import { AggregatedCalendarEvent, collectAllCalendarEvents, indexCalendarEventsByDate } from './allCalendarEvents'
import { downloadICS } from '@/Utils/ICS/downloadICS'
import { calendarEventToICS } from '@/Utils/ICS/icsAdapters'
import { getLocaleDescriptor } from '@/Internationalization/Locales'

type Props = {
  application: WebApplication
  className?: string
  id: string
  children?: ReactNode
}

const RECOMPUTE_THROTTLE_MS = 1500

const dateFromCalendarDay = (date: string): Date => new Date(`${date}T00:00:00Z`)

const CalendarAggregateView = forwardRef<HTMLDivElement, Props>(({ application, className, id, children }, ref) => {
  const { t, i18n } = useTranslation('settings')
  const locale = getLocaleDescriptor(i18n.language).code
  const { weekdays, formatMonth, formatDate, formatDayNumber } = useMemo(() => {
    // The grid and saved events use Gregorian days. Format those days in the
    // interface language without shifting them into the device's time zone.
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory', timeZone: 'UTC' }).format
    const fullWeekday = format({ weekday: 'long' })
    const shortWeekday = format({ weekday: 'short' })
    const narrowWeekday = format({ weekday: 'narrow' })
    return {
      weekdays: Array.from({ length: 7 }, (_, index) => {
        const day = new Date(Date.UTC(2024, 0, index + 7))
        return { day: day.getUTCDay(), full: fullWeekday(day), short: shortWeekday(day), narrow: narrowWeekday(day) }
      }),
      formatMonth: format({ month: 'long', year: 'numeric' }),
      formatDate: format({ dateStyle: 'full' }),
      formatDayNumber: new Intl.NumberFormat(locale, { useGrouping: false }).format,
    }
  }, [locale])
  const [events, setEvents] = useState<AggregatedCalendarEvent[]>(() =>
    collectAllCalendarEvents(application.items.getItems<SNNote>(ContentType.TYPES.Note)),
  )

  const today = useMemo(() => todayIso(), [])
  const [view, setView] = useState<{ year: number; month: number }>(() => {
    const [y, m] = today.split('-')
    return { year: Number(y), month: Number(m) - 1 }
  })
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  // Throttled recompute from local item state — no server polling.
  useEffect(() => {
    let throttleTimeout: ReturnType<typeof setTimeout> | undefined
    let pending = false

    const recompute = () => {
      pending = false
      setEvents(collectAllCalendarEvents(application.items.getItems<SNNote>(ContentType.TYPES.Note)))
    }

    const scheduleRecompute = () => {
      if (throttleTimeout) {
        pending = true
        return
      }
      recompute()
      throttleTimeout = setTimeout(() => {
        throttleTimeout = undefined
        if (pending) {
          recompute()
        }
      }, RECOMPUTE_THROTTLE_MS)
    }

    const removeItemObserver = application.items.streamItems([ContentType.TYPES.Note], () => scheduleRecompute())
    const removeSyncObserver = application.addEventObserver(async () => {
      scheduleRecompute()
    }, ApplicationEvent.CompletedFullSync)

    return () => {
      removeItemObserver()
      removeSyncObserver()
      if (throttleTimeout) {
        clearTimeout(throttleTimeout)
      }
    }
  }, [application])

  const eventsByDate = useMemo(() => indexCalendarEventsByDate(events), [events])
  const grid = useMemo(() => buildMonthGrid(view.year, view.month), [view])
  const labelledGrid = useMemo(
    () =>
      grid.map((cell) => ({
        ...cell,
        label: formatDate(dateFromCalendarDay(cell.date)),
        dayNumber: formatDayNumber(cell.day),
      })),
    [grid, formatDate, formatDayNumber],
  )
  const monthDate = new Date(0)
  monthDate.setUTCFullYear(view.year, view.month, 1)
  const untitledEvent = t('calendarAggregateUntitledEvent')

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
    const [y, m] = today.split('-')
    setView({ year: Number(y), month: Number(m) - 1 })
    setSelectedDate(today)
  }, [today])

  const openNote = useCallback(
    (uuid: string) => {
      const note = application.items.findItem<SNNote>(uuid)
      if (!note) {
        return
      }
      application.itemListController.keepActiveItemOpenForSystemView(note.uuid)
      void application.itemListController.selectItemUsingInstance(note, true)
      application.paneController.setActiveViewTab(undefined)
      application.paneController.presentPane(AppPaneId.Editor)
    },
    [application],
  )

  const selectedEvents = selectedDate ? (eventsByDate.get(selectedDate) ?? []) : []

  const exportICS = useCallback(() => {
    if (events.length === 0) {
      return
    }
    downloadICS(events.map(({ event, note }) => calendarEventToICS(event, note.uuid, note.title)))
  }, [events])

  return (
    <div
      id={id}
      ref={ref}
      className={classNames(className, 'border-border bg-default flex h-full flex-col overflow-hidden border-s')}
    >
      <div className="border-border bg-contrast flex items-center justify-between border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon type="history" className="text-info flex-shrink-0" />
          <span className="truncate text-base font-bold">
            {t('calendar')} <span className="text-passive-1">· {formatMonth(monthDate)}</span>
          </span>
        </div>
        <div className="flex items-center gap-1">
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
            className="hover:bg-default rounded p-1 disabled:opacity-40"
            onClick={exportICS}
            disabled={events.length === 0}
            title={t('calendarAggregateExport')}
            aria-label={t('calendarAggregateExport')}
          >
            <Icon type="download" size="small" />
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
            className="hover:bg-default ms-1 rounded p-1"
            onClick={() => application.paneController.closeViewTab(AppPaneId.Calendar)}
            aria-label={t('calendarAggregateClose')}
            title={t('calendarAggregateClose')}
          >
            <Icon type="menu-close" />
          </button>
        </div>
      </div>

      {events.length === 0 && (
        <div className="border-border bg-default text-passive-1 border-b px-4 py-2 text-xs">
          {t('calendarAggregateEmpty')}
        </div>
      )}

      <div className="min-h-0 flex-grow overflow-auto p-2">
        <div className="grid grid-cols-7 gap-px">
          {weekdays.map(({ day, full, short, narrow }) => (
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
          {labelledGrid.map((cell) => {
            const dayEvents = eventsByDate.get(cell.date) ?? []
            const isToday = cell.date === today
            const isSelected = cell.date === selectedDate
            return (
              <button
                key={cell.date}
                onClick={() => setSelectedDate((prev) => (prev === cell.date ? null : cell.date))}
                aria-pressed={isSelected}
                aria-current={isToday ? 'date' : undefined}
                className={classNames(
                  'flex min-h-[3.5rem] flex-col items-stretch rounded border p-1 text-start align-top transition-colors sm:min-h-[5rem]',
                  cell.inMonth ? 'bg-default' : 'bg-contrast text-passive-2',
                  isSelected ? 'border-info' : 'border-border',
                  'hover:border-info',
                )}
              >
                <span className="sr-only">{cell.label}</span>
                <span
                  aria-hidden="true"
                  className={classNames(
                    'mb-0.5 inline-flex h-5 w-5 items-center justify-center self-start rounded-full text-xs',
                    isToday ? 'bg-info text-info-contrast font-bold' : 'text-passive-1',
                  )}
                >
                  {cell.dayNumber}
                </span>
                <span className="flex flex-col gap-0.5 overflow-hidden">
                  {dayEvents.slice(0, 3).map((aggregated) => (
                    <span
                      key={aggregated.note.uuid + aggregated.event.id}
                      className="truncate rounded px-1 text-[0.625rem] leading-tight"
                      style={{
                        backgroundColor: aggregated.event.color ?? 'var(--sn-stylekit-info-color)',
                        color: '#ffffff',
                      }}
                    >
                      <bdi>{aggregated.event.title || untitledEvent}</bdi>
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

      {selectedDate && (
        <div className="border-border bg-default max-h-[40%] overflow-auto border-t px-3 py-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-bold">
              <time dateTime={selectedDate}>{formatDate(dateFromCalendarDay(selectedDate))}</time>
            </h3>
            <button
              className="hover:bg-contrast rounded p-1"
              onClick={() => setSelectedDate(null)}
              aria-label={t('calendarAggregateCloseDay')}
              title={t('calendarAggregateCloseDay')}
            >
              <Icon type="close" size="small" />
            </button>
          </div>
          {selectedEvents.length === 0 ? (
            <p className="text-passive-1 text-xs">{t('calendarAggregateNoEntries')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {selectedEvents.map((aggregated) => (
                <li key={aggregated.note.uuid + aggregated.event.id}>
                  <button
                    className="hover:bg-contrast flex w-full items-center gap-2 rounded px-2 py-1.5 text-start"
                    onClick={() => openNote(aggregated.note.uuid)}
                    title={t('calendarAggregateOpenSource')}
                  >
                    <span
                      className="h-3 w-3 flex-shrink-0 rounded-full"
                      style={{ backgroundColor: aggregated.event.color ?? 'var(--sn-stylekit-info-color)' }}
                    />
                    <span className="text-text min-w-0 flex-grow truncate text-sm">
                      <bdi>{aggregated.event.title || untitledEvent}</bdi>
                    </span>
                    <span className="text-passive-1 flex-shrink-0 truncate text-xs">
                      <bdi>{aggregated.note.title?.trim() || t('recentNotesUntitled')}</bdi>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {children}
    </div>
  )
})

CalendarAggregateView.displayName = 'CalendarAggregateView'

export default observer(CalendarAggregateView)
