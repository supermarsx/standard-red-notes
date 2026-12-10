import * as React from 'react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  $getNodeByKey,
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
import { calendarLeadingDays } from '@/Components/NoteView/CalendarEditor/CalendarDocument'
import { calendarDate, createCalendarFormatters } from '@/Components/NoteView/CalendarEditor/calendarPresentation'
import {
  PrintableCalendarSnapshot,
  registerPrintableCalendar,
  unregisterPrintableCalendar,
} from './PrintableCalendarRegistry'

export type CalendarData = { events: Record<string, string[]> }

const DEFAULT_CALENDAR: CalendarData = { events: {} }

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Build a stable all-event projection; current month/selection never filters it. */
export function getCalendarPrintSnapshot(data: CalendarData): PrintableCalendarSnapshot {
  return {
    events: Object.entries(data.events)
      .sort(([left], [right]) => left.localeCompare(right))
      .flatMap(([date, events]) => events.map((text) => ({ date, text }))),
  }
}

/** Include an event being typed but not yet blurred, without mutating CalendarData. */
export function applyLiveCalendarEdit(
  snapshot: PrintableCalendarSnapshot,
  element: HTMLElement,
): PrintableCalendarSnapshot {
  const input = element.querySelector<HTMLInputElement>('[data-srn-calendar-event-input]')
  const date = input?.getAttribute('data-srn-calendar-event-date')
  const text = input?.value.trim()
  if (date && text) {
    snapshot.events.push({ date, text })
    snapshot.events.sort((left, right) => left.date.localeCompare(right.date))
  }
  return snapshot
}

/** Exported only so render specs can mount the real widget (cf. GanttChartComponent). */
export function CalendarComponent({ data, nodeKey }: { data: CalendarData; nodeKey: NodeKey }): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t, i18n } = useTranslation(['settings', 'editor'])
  const locale = i18n.resolvedLanguage ?? 'en-US'
  const format = useMemo(() => createCalendarFormatters(locale), [locale])
  const now = new Date()
  const [view, setView] = useState({ year: now.getFullYear(), month: now.getMonth() })
  const [selected, setSelected] = useState<string | null>(null)
  const printDataRef = useRef(data)
  printDataRef.current = data
  const registeredPrintElement = useRef<HTMLElement | null>(null)
  const setPrintElement = useCallback((element: HTMLDivElement | null) => {
    if (registeredPrintElement.current) {
      unregisterPrintableCalendar(registeredPrintElement.current)
    }
    registeredPrintElement.current = element
    if (element) {
      registerPrintableCalendar(element, () =>
        applyLiveCalendarEdit(getCalendarPrintSnapshot(printDataRef.current), element),
      )
    }
  }, [])

  const mutate = useCallback(
    (fn: (events: Record<string, string[]>) => void) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isCalendarNode(node)) {
          const events: Record<string, string[]> = JSON.parse(JSON.stringify(node.getData().events))
          fn(events)
          node.setData({ events })
        }
      })
    },
    [editor, nodeKey],
  )

  const addEvent = (key: string, text: string) => {
    const trimmed = text.trim()
    if (!trimmed) {
      return
    }
    mutate((events) => {
      events[key] = [...(events[key] ?? []), trimmed]
    })
  }
  const removeEvent = (key: string, index: number) =>
    mutate((events) => {
      events[key] = (events[key] ?? []).filter((_, i) => i !== index)
      if (events[key].length === 0) {
        delete events[key]
      }
    })

  const shiftMonth = (delta: number) =>
    setView((v) => {
      const m = v.month + delta
      const year = v.year + Math.floor(m / 12)
      const month = ((m % 12) + 12) % 12
      return { year, month }
    })

  const leadingDays = calendarLeadingDays(view.year, view.month, format.firstWeekday)
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate()
  const todayKey = dateKey(now.getFullYear(), now.getMonth(), now.getDate())

  const cells: (number | null)[] = []
  for (let i = 0; i < leadingDays; i++) {
    cells.push(null)
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(d)
  }

  return (
    <div
      ref={setPrintElement}
      className="border-border bg-default my-2 rounded border"
      data-calendar-block="true"
      data-super-widget-layout="data"
    >
      <div className="border-border flex items-center justify-between border-b px-2 py-1 text-sm">
        {/*
         * Both month steppers carried NO accessible name before: their entire
         * content was one angle-quote character, which is all a screen reader
         * had to read out. The glyph is decorative and the name lives on the
         * button, where a control's name belongs.
         */}
        <button
          aria-label={t('calendarAggregatePreviousMonth')}
          className="hover:bg-contrast flex items-center rounded px-2 py-0.5"
          onClick={() => shiftMonth(-1)}
          title={t('calendarAggregatePreviousMonth')}
          type="button"
        >
          <Icon type="chevron-left" size="small" className="rtl:rotate-180" />
        </button>
        <span className="font-semibold">{format.month(calendarDate(dateKey(view.year, view.month, 1)))}</span>
        <button
          aria-label={t('calendarAggregateNextMonth')}
          className="hover:bg-contrast flex items-center rounded px-2 py-0.5"
          onClick={() => shiftMonth(1)}
          title={t('calendarAggregateNextMonth')}
          type="button"
        >
          <Icon type="chevron-right" size="small" className="rtl:rotate-180" />
        </button>
      </div>
      <div className="text-passive-1 grid grid-cols-7 gap-px p-1 text-center text-[0.65rem]">
        {format.weekdays.map(({ day, short, full }) => (
          <div key={day} className="py-0.5 font-semibold" title={full}>
            {short}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) {
            return <div key={`empty-${i}`} />
          }
          const key = dateKey(view.year, view.month, day)
          const count = data.events[key]?.length ?? 0
          const isToday = key === todayKey
          const isSelected = key === selected
          return (
            <button
              key={key}
              type="button"
              aria-label={format.date(calendarDate(key))}
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => setSelected(isSelected ? null : key)}
              className={`hover:bg-contrast flex aspect-square flex-col items-center justify-center rounded text-xs ${
                isSelected ? 'bg-info text-info-contrast' : isToday ? 'ring-info ring-1' : ''
              }`}
            >
              <span>{format.dayNumber(day)}</span>
              {count > 0 && (
                <span className={`mt-0.5 h-1 w-1 rounded-full ${isSelected ? 'bg-info-contrast' : 'bg-info'}`} />
              )}
            </button>
          )
        })}
      </div>
      {selected && (
        <div className="border-border border-t p-2 text-sm">
          <div className="mb-1 font-semibold">
            <time dateTime={selected}>{format.date(calendarDate(selected))}</time>
          </div>
          <ul className="mb-2 flex flex-col gap-1">
            {(data.events[selected] ?? []).map((event, index) => (
              <li key={index} className="bg-contrast flex items-center justify-between gap-2 rounded px-2 py-1">
                <span dir="auto" className="text-foreground min-w-0 break-words">
                  {event}
                </span>
                {/*
                 * Also nameless before — one multiplication sign was the whole
                 * content. The name carries the event text because a day can
                 * hold several events and every delete button would otherwise
                 * announce identically, leaving no way to tell them apart.
                 */}
                <button
                  aria-label={t('editor:calendarWidgetDeleteNamedEvent', { event })}
                  className="text-passive-1 hover:text-danger flex flex-shrink-0 items-center"
                  onClick={() => removeEvent(selected, index)}
                  title={t('calendarEditorDeleteEvent')}
                  type="button"
                >
                  <Icon type="close" size="small" />
                </button>
              </li>
            ))}
          </ul>
          <input
            key={selected}
            data-srn-calendar-event-date={selected}
            data-srn-calendar-event-input="true"
            className="border-border bg-default text-foreground focus:border-info w-full rounded border px-2 py-1 text-sm outline-none"
            dir="auto"
            aria-label={t('calendarEditorAddEvent')}
            placeholder={t('editor:calendarWidgetAddEventHint')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                addEvent(selected, e.currentTarget.value)
                e.currentTarget.value = ''
              }
            }}
            onBlur={(e) => {
              addEvent(selected, e.target.value)
              e.target.value = ''
            }}
          />
        </div>
      )}
    </div>
  )
}

export type SerializedCalendarNode = Spread<{ data: CalendarData }, SerializedLexicalNode>

export class CalendarNode extends DecoratorNode<React.JSX.Element> {
  __data: CalendarData

  static getType(): string {
    return 'calendar'
  }

  static clone(node: CalendarNode): CalendarNode {
    return new CalendarNode(node.__data, node.__key)
  }

  constructor(data: CalendarData, key?: NodeKey) {
    super(key)
    this.__data = data
  }

  static importJSON(serializedNode: SerializedCalendarNode): CalendarNode {
    return $createCalendarNode(serializedNode.data)
  }

  exportJSON(): SerializedCalendarNode {
    return { type: 'calendar', version: 1, data: this.__data }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getData(): CalendarData {
    return this.getLatest().__data
  }

  setData(data: CalendarData): void {
    this.getWritable().__data = data
  }

  getTextContent(): string {
    return Object.entries(this.__data.events)
      .map(([key, list]) => `${key}: ${list.join(', ')}`)
      .join('\n')
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <CalendarComponent data={this.__data} nodeKey={this.getKey()} />
  }
}

export function $createCalendarNode(data: CalendarData = DEFAULT_CALENDAR): CalendarNode {
  return new CalendarNode(data)
}

export function $isCalendarNode(node: LexicalNode | null | undefined): node is CalendarNode {
  return node instanceof CalendarNode
}
