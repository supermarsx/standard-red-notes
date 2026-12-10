import * as React from 'react'
import { useCallback, useMemo } from 'react'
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
import { useTranslation } from 'react-i18next'
import Icon from '@/Components/Icon/Icon'
import englishTimelineCopy from '@/Internationalization/Resources/en/timelineEditor'
import i18n from '@/Internationalization/i18n'
import { useWidgetTitleInput } from './useWidgetTitleInput'

/**
 * A single timeline item. `start`/`end` are either ISO date strings (e.g.
 * `2026-01-15`) or numbers used as ordinal positions on the axis. Dates are the
 * primary use case; numbers are tolerated so the same widget can model ordinal
 * sequences (phase 1, phase 2, …). `color` is an optional hex accent for the bar.
 */
export type TimelineItem = {
  id: string
  label: string
  start: string | number
  end: string | number
  color?: string
}

export type TimelineData = {
  version: number
  /** A null title uses the reader's localized default. */
  title: string | null
  items: TimelineItem[]
}

const uid = () => Math.random().toString(36).slice(2, 9)
const ORDINAL = /^-?\d+(\.\d+)?$/
const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/

const DEFAULT_TIMELINE_TITLE = 'Timeline'

export const TIMELINE_VERSION = 1

/** A small palette offered as quick-pick swatches for each bar. */
export const TIMELINE_COLOR_PRESETS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7'] as const
const COLOR_LABELS = {
  '#ef4444': 'kanbanColorRed',
  '#f59e0b': 'kanbanColorAmber',
  '#22c55e': 'kanbanColorGreen',
  '#3b82f6': 'kanbanColorBlue',
  '#a855f7': 'kanbanColorPurple',
} as const satisfies Record<(typeof TIMELINE_COLOR_PRESETS)[number], string>

/** True for `#rgb`/`#rrggbb` hex strings; anything else is treated as "no color". */
function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)
}

function createStarterTimeline(): TimelineData {
  return {
    version: TIMELINE_VERSION,
    title: null,
    items: [],
  }
}

/**
 * Converts a start/end value to a numeric position on a shared axis. ISO date
 * strings become epoch milliseconds; numbers pass through; anything unparseable
 * yields NaN (callers filter those out). Never throws.
 */
export function toAxisValue(value: string | number | undefined | null): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : NaN
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') {
      return NaN
    }
    // Prefer a pure number (ordinal) when the string is fully numeric.
    if (ORDINAL.test(trimmed)) {
      return Number(trimmed)
    }
    const time = Date.parse(trimmed)
    return Number.isNaN(time) ? NaN : time
  }
  return NaN
}

export type BarLayout = { left: number; width: number }

/**
 * Pure layout math for the waterfall/Gantt bars. Given the items and the shared
 * [min, max] axis span, returns the left offset and width of each bar as
 * percentages (0..100) of the total span, keyed by item id.
 *
 * - If an item's start/end can't be parsed, it spans the full axis (left 0,
 *   width 100) so it stays visible rather than vanishing.
 * - If start > end the two are swapped so the bar still renders forward.
 * - A zero-width span (single instant, or all items at one point) gives every
 *   bar full width to avoid divide-by-zero and an invisible 0%-wide bar.
 */
export function computeBarLayouts(items: TimelineItem[], min: number, max: number): Map<string, BarLayout> {
  const span = max - min
  const layouts = new Map<string, BarLayout>()
  for (const item of items) {
    let start = toAxisValue(item.start)
    let end = toAxisValue(item.end)
    if (Number.isNaN(start) || Number.isNaN(end) || !Number.isFinite(span) || span <= 0) {
      layouts.set(item.id, { left: 0, width: 100 })
      continue
    }
    if (start > end) {
      const tmp = start
      start = end
      end = tmp
    }
    const left = ((start - min) / span) * 100
    const width = Math.max(((end - start) / span) * 100, 1)
    layouts.set(item.id, {
      left: Math.min(Math.max(left, 0), 100),
      width: Math.min(width, 100 - Math.min(Math.max(left, 0), 100)),
    })
  }
  return layouts
}

/**
 * Computes the [min, max] of the axis across all items' start/end values. Items
 * with unparseable values are ignored. Returns null when nothing is parseable.
 */
export function computeAxisRange(items: TimelineItem[]): { min: number; max: number } | null {
  const values: number[] = []
  for (const item of items) {
    const start = toAxisValue(item.start)
    const end = toAxisValue(item.end)
    if (!Number.isNaN(start)) {
      values.push(start)
    }
    if (!Number.isNaN(end)) {
      values.push(end)
    }
  }
  if (values.length === 0) {
    return null
  }
  return { min: Math.min(...values), max: Math.max(...values) }
}

type AxisFormatters = {
  number: Intl.NumberFormat
  civilDate: Intl.DateTimeFormat
  localDate: Intl.DateTimeFormat
}

/** Format visible values in the active locale. */
function formatAxisLabel(value: string | number, formatters: AxisFormatters): string {
  if (typeof value === 'number') {
    return formatters.number.format(value)
  }
  const trimmed = value.trim()
  if (trimmed === '') {
    return ''
  }
  if (ORDINAL.test(trimmed)) {
    const ordinal = Number(trimmed)
    return Number.isFinite(ordinal) ? formatters.number.format(ordinal) : trimmed
  }
  const time = Date.parse(trimmed)
  if (Number.isNaN(time)) {
    return trimmed
  }
  // Render bare ISO dates (YYYY-MM-DD) without a spurious timezone shift.
  const date = new Date(time)
  if (CIVIL_DATE.test(trimmed)) {
    return date.toISOString().slice(0, 10) === trimmed ? formatters.civilDate.format(date) : trimmed
  }
  return formatters.localDate.format(date)
}

/** Coerce a start/end coming from JSON into a string|number, defaulting to ''. */
function coerceBound(value: unknown): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    return value
  }
  return ''
}

/**
 * Normalizes data from importJSON with backward-compatible defaults. Notes
 * serialized before this widget existed (or with malformed data) yield an empty
 * timeline rather than throwing. Invalid colors are dropped.
 */
function normalize(data: Partial<TimelineData> | undefined | null): TimelineData {
  const rawItems = Array.isArray(data?.items) ? data!.items : []
  const items: TimelineItem[] = rawItems
    .filter((item): item is TimelineItem => item != null && typeof item === 'object')
    .map((item) => {
      const next: TimelineItem = {
        id: typeof item.id === 'string' && item.id ? item.id : uid(),
        label: typeof item.label === 'string' ? item.label : '',
        start: coerceBound(item.start),
        end: coerceBound(item.end),
      }
      if (isValidHexColor(item.color)) {
        next.color = item.color
      }
      return next
    })
  return {
    version: TIMELINE_VERSION,
    title: typeof data?.title === 'string' ? data.title : null,
    items,
  }
}

function clone(data: TimelineData): TimelineData {
  return {
    version: data.version,
    title: data.title,
    items: data.items.map((item) => ({ ...item })),
  }
}

/** Exported only so render specs can mount the real widget (cf. GanttChartComponent). */
export function TimelineComponent({ data, nodeKey }: { data: TimelineData; nodeKey: NodeKey }): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const { t, i18n: locale } = useTranslation('editor')
  const language = locale.resolvedLanguage
  const formatters = useMemo<AxisFormatters>(
    () => ({
      number: new Intl.NumberFormat(language, { maximumFractionDigits: 20 }),
      civilDate: new Intl.DateTimeFormat(language, { dateStyle: 'medium', calendar: 'gregory', timeZone: 'UTC' }),
      localDate: new Intl.DateTimeFormat(language, { dateStyle: 'medium', calendar: 'gregory' }),
    }),
    [language],
  )

  const mutate = useCallback(
    (fn: (draft: TimelineData) => void) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isTimelineNode(node)) {
          const draft = clone(node.getData())
          fn(draft)
          node.setData(draft)
        }
      })
    },
    [editor, nodeKey],
  )

  const titleInput = useWidgetTitleInput(
    data.title,
    t('blockTimeline', { defaultValue: DEFAULT_TIMELINE_TITLE }),
    (title) => mutate((d) => (d.title = title)),
  )
  const addItem = () => mutate((d) => d.items.push({ id: uid(), label: t('timelineNoteNewItem'), start: '', end: '' }))
  const removeItem = (id: string) => mutate((d) => (d.items = d.items.filter((i) => i.id !== id)))
  const setLabel = (item: TimelineItem, label: string) => {
    if (label === item.label) {
      return
    }
    mutate((d) => {
      const current = d.items.find((i) => i.id === item.id)
      if (current) {
        current.label = label
      }
    })
  }
  const setBound = (item: TimelineItem, bound: 'start' | 'end', value: string) => {
    // Text inputs display stored ordinal numbers as strings. Blurring an
    // unchanged input must preserve its original number and skip the edit.
    if (value === String(item[bound])) {
      return
    }
    mutate((d) => {
      const current = d.items.find((i) => i.id === item.id)
      if (current) {
        current[bound] = value
      }
    })
  }
  const setColor = (id: string, color: string | undefined) =>
    mutate((d) => {
      const item = d.items.find((i) => i.id === id)
      if (!item) {
        return
      }
      if (isValidHexColor(color)) {
        item.color = color
      } else {
        delete item.color
      }
    })

  const range = computeAxisRange(data.items)
  const layouts = range ? computeBarLayouts(data.items, range.min, range.max) : new Map()

  return (
    <div
      className="border-border bg-default my-2 rounded border"
      data-timeline-block="true"
      data-super-widget-layout="data"
    >
      <div className="border-border text-passive-1 flex items-center justify-between gap-2 border-b px-2 py-1 text-xs">
        <input
          key={`timeline-title-${nodeKey}`}
          className="text-text min-w-0 flex-grow bg-transparent font-semibold outline-none"
          {...titleInput}
          placeholder={t('timelineBlockTitle')}
          aria-label={t('timelineBlockTitle')}
          dir="auto"
        />
        <button
          className="hover:bg-contrast flex flex-shrink-0 items-center gap-1 rounded px-2 py-0.5"
          onClick={addItem}
          type="button"
        >
          <Icon type="add" size="small" />
          {t('timelineNoteAddItem')}
        </button>
      </div>

      {/* Waterfall / Gantt rendering: one row per item, each bar positioned by its
          start..end proportion of the shared axis. Scrolls horizontally on small
          screens so bars stay readable rather than squashing. */}
      <div className="overflow-x-auto p-2">
        {data.items.length === 0 ? (
          <div className="text-passive-1 px-1 py-2 text-sm" data-srn-print-exclude="true">
            {t('timelineNoteEmpty')}
          </div>
        ) : (
          <div className="flex min-w-[20rem] flex-col gap-1.5">
            {data.items.map((item) => {
              const layout = layouts.get(item.id) ?? { left: 0, width: 100 }
              const accent = item.color
              const startLabel = formatAxisLabel(item.start, formatters)
              const endLabel = formatAxisLabel(item.end, formatters)
              const rangeLabel =
                startLabel && endLabel
                  ? t('timelineBlockRange', { start: startLabel, end: endLabel })
                  : startLabel || endLabel
              const label = item.label || t('timelineNoteUntitled')
              return (
                <div key={item.id} className="flex flex-col gap-0.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <bdi className="text-text min-w-0 truncate font-medium">{label}</bdi>
                    {rangeLabel && <bdi className="text-passive-1 flex-shrink-0">{rangeLabel}</bdi>}
                  </div>
                  <div className="bg-contrast relative h-5 w-full overflow-hidden rounded">
                    <div
                      className="text-info-contrast absolute top-0 flex h-full items-center rounded px-1.5 text-[0.65rem]"
                      style={{
                        insetInlineStart: `${layout.left}%`,
                        width: `${layout.width}%`,
                        // Use the per-bar accent when present; otherwise fall back to
                        // the theme's `info` color so bars read in light AND dark.
                        backgroundColor: accent ?? 'var(--sn-stylekit-info-color)',
                      }}
                      title={rangeLabel ? `${label} · ${rangeLabel}` : label}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Editing list: add/remove items, set label + start + end + optional color. */}
      <div className="border-border flex flex-col gap-2 border-t p-2">
        {data.items.map((item) => (
          <div
            key={item.id}
            className="border-border bg-contrast flex flex-col gap-1 rounded border p-2 sm:flex-row sm:items-center"
          >
            <input
              key={`label-${item.id}`}
              className="border-border bg-default text-foreground focus:border-info min-w-0 flex-grow rounded border px-2 py-1 text-sm outline-none"
              defaultValue={item.label}
              placeholder={t('timelineNoteItemLabel')}
              aria-label={t('timelineNoteItemLabel')}
              dir="auto"
              onBlur={(e) => setLabel(item, e.target.value)}
            />
            <input
              key={`start-${item.id}`}
              className="border-border bg-default text-foreground focus:border-info rounded border px-2 py-1 text-sm outline-none"
              defaultValue={String(item.start)}
              placeholder={t('timelineBlockStart')}
              aria-label={t('timelineBlockStart')}
              dir="auto"
              onBlur={(e) => setBound(item, 'start', e.target.value)}
            />
            <input
              key={`end-${item.id}`}
              className="border-border bg-default text-foreground focus:border-info rounded border px-2 py-1 text-sm outline-none"
              defaultValue={String(item.end)}
              placeholder={t('timelineBlockEnd')}
              aria-label={t('timelineBlockEnd')}
              dir="auto"
              onBlur={(e) => setBound(item, 'end', e.target.value)}
            />
            <div className="flex items-center gap-1">
              <label
                className="border-border relative h-5 w-5 flex-shrink-0 cursor-pointer rounded-full border"
                style={{ backgroundColor: item.color ?? 'transparent' }}
                title={t('timelineBlockCustomColor')}
              >
                <input
                  key={`color-${item.id}`}
                  type="color"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  value={item.color ?? '#000000'}
                  onChange={(e) => setColor(item.id, e.target.value)}
                  aria-label={t('timelineBlockCustomColor')}
                />
              </label>
              {TIMELINE_COLOR_PRESETS.map((preset) => {
                const colorLabel = t('timelineNoteSetColor', { color: t(COLOR_LABELS[preset]) })
                return (
                  <button
                    key={preset}
                    type="button"
                    className="border-border h-4 w-4 flex-shrink-0 rounded-full border"
                    style={{ backgroundColor: preset }}
                    title={colorLabel}
                    aria-label={colorLabel}
                    aria-pressed={item.color === preset}
                    onClick={() => setColor(item.id, preset)}
                  />
                )
              })}
              <button
                type="button"
                className="text-passive-1 hover:bg-default rounded px-1 text-xs disabled:opacity-40"
                disabled={!item.color}
                onClick={() => setColor(item.id, undefined)}
                title={t('timelineBlockClearColor')}
                aria-label={t('timelineBlockClearColor')}
              >
                {t('clear')}
              </button>
              {/*
               * Had a name only through `title`; it is a real aria-label now.
               * The glyph carries no state, so it stays decorative.
               */}
              <button
                aria-label={t('timelineNoteDeleteItem')}
                className="text-passive-1 hover:bg-default hover:text-danger flex items-center rounded px-1"
                onClick={() => removeItem(item.id)}
                title={t('timelineNoteDeleteItem')}
                type="button"
              >
                <Icon type="close" size="small" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export type SerializedTimelineNode = Spread<{ data: TimelineData }, SerializedLexicalNode>

export class TimelineNode extends DecoratorNode<React.JSX.Element> {
  __data: TimelineData

  static getType(): string {
    return 'timeline'
  }

  static clone(node: TimelineNode): TimelineNode {
    return new TimelineNode(node.__data, node.__key)
  }

  constructor(data: TimelineData, key?: NodeKey) {
    super(key)
    this.__data = data
  }

  static importJSON(serializedNode: SerializedTimelineNode): TimelineNode {
    return $createTimelineNode(normalize(serializedNode.data))
  }

  exportJSON(): SerializedTimelineNode {
    return { type: 'timeline', version: 1, data: this.__data }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getData(): TimelineData {
    return this.getLatest().__data
  }

  setData(data: TimelineData): void {
    this.getWritable().__data = data
  }

  getTextContent(): string {
    const title =
      this.__data.title ??
      (i18n.isInitialized
        ? i18n.t('editor:blockTimeline', { defaultValue: DEFAULT_TIMELINE_TITLE })
        : DEFAULT_TIMELINE_TITLE)
    const heading = `# ${title}`
    const untitled = i18n.isInitialized
      ? i18n.t('editor:timelineNoteUntitled')
      : englishTimelineCopy.timelineNoteUntitled
    const items = this.__data.items
      .map((item) => {
        // Keep the original bounds readable as data when copied to another document.
        const start = String(item.start).trim()
        const end = String(item.end).trim()
        let range = start || end
        if (start && end) {
          range = i18n.isInitialized ? i18n.t('editor:timelineBlockRange', { start, end }) : `${start} – ${end}`
        }
        const label = item.label || untitled
        return range ? `- ${label} (${range})` : `- ${label}`
      })
      .join('\n')
    return items ? `${heading}\n${items}` : heading
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <TimelineComponent data={this.__data} nodeKey={this.getKey()} />
  }
}

export function $createTimelineNode(data: TimelineData = createStarterTimeline()): TimelineNode {
  return new TimelineNode(data)
}

export function $isTimelineNode(node: LexicalNode | null | undefined): node is TimelineNode {
  return node instanceof TimelineNode
}
