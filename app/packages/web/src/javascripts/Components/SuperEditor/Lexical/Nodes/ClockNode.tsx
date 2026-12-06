import * as React from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { useApplication } from '@/Components/ApplicationProvider'
import {
  ClockFormatOptions,
  formatDateInZone,
  formatTimeInZone,
  formatZoneOffsetLabel,
  getSupportedTimeZones,
  isValidTimeZone,
  localizedTimeZoneName,
  timeZoneDisplayLabel,
} from '@/Timezone/timezone'
import { getConfiguredTimeZone as getAppConfiguredTimeZone } from '@/Timezone/timezoneService'

export const CLOCK_VERSION = 1

/**
 * Persisted config for a clock block.
 *
 * `timeZone === ''` means "use whatever timezone is configured in Preferences at
 * render time" (so the block follows the global setting). A concrete IANA id
 * pins the block to that zone. World-clock mode renders `worldZones` instead of
 * the single `timeZone`.
 */
export type ClockData = {
  version: number
  /** IANA zone id, or "" to follow the global configured zone. */
  timeZone: string
  /** 24-hour vs 12-hour time. */
  hour24: boolean
  /** Show seconds in the time. */
  showSeconds: boolean
  /** Show the date line under the time. */
  showDate: boolean
  /** When true, render the `worldZones` list instead of a single clock. */
  worldClock: boolean
  /** Zones shown in world-clock mode. */
  worldZones: string[]
}

const DEFAULT_WORLD_ZONES = ['America/New_York', 'Europe/London', 'Asia/Tokyo']

export const DEFAULT_CLOCK_DATA: ClockData = {
  version: CLOCK_VERSION,
  timeZone: '',
  hour24: true,
  showSeconds: true,
  showDate: true,
  worldClock: false,
  worldZones: DEFAULT_WORLD_ZONES,
}

function coerceBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Keep only valid IANA zones; fall back to the defaults if none survive. */
function coerceWorldZones(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [...DEFAULT_WORLD_ZONES]
  }
  const zones = value.filter((z): z is string => isValidTimeZone(z))
  return zones.length > 0 ? zones : [...DEFAULT_WORLD_ZONES]
}

/**
 * Normalizes data from importJSON with backward-compatible defaults. Notes
 * serialized before this widget existed (or with malformed/partial data) yield a
 * sensible default clock rather than throwing. An unknown single `timeZone`
 * degrades to "" ("follow configured zone"). Never throws.
 */
export function normalize(data: Partial<ClockData> | undefined | null): ClockData {
  if (data == null || typeof data !== 'object') {
    return { ...DEFAULT_CLOCK_DATA, worldZones: [...DEFAULT_WORLD_ZONES] }
  }
  const timeZone =
    data.timeZone === '' || data.timeZone == null ? '' : isValidTimeZone(data.timeZone) ? data.timeZone : ''
  return {
    version: CLOCK_VERSION,
    timeZone,
    hour24: coerceBool(data.hour24, DEFAULT_CLOCK_DATA.hour24),
    showSeconds: coerceBool(data.showSeconds, DEFAULT_CLOCK_DATA.showSeconds),
    showDate: coerceBool(data.showDate, DEFAULT_CLOCK_DATA.showDate),
    worldClock: coerceBool(data.worldClock, DEFAULT_CLOCK_DATA.worldClock),
    worldZones: coerceWorldZones(data.worldZones),
  }
}

function clone(data: ClockData): ClockData {
  return { ...data, worldZones: [...data.worldZones] }
}

/**
 * A live-updating clock. Ticks once per second (or per minute when seconds are
 * hidden) via setInterval, cleared on unmount. All formatting goes through
 * `Intl.DateTimeFormat` with an explicit `timeZone`.
 */
function ClockComponent({ data, nodeKey }: { data: ClockData; nodeKey: NodeKey }): React.JSX.Element {
  const [editor] = useLexicalComposerContext()
  const application = useApplication()
  const { t, i18n } = useTranslation('editor')
  const locale = i18n.resolvedLanguage ?? i18n.language
  const [now, setNow] = useState<Date>(() => new Date())

  // Live tick. Interval cleared on unmount / when cadence changes.
  useEffect(() => {
    const intervalMs = data.showSeconds ? 1000 : 1000 * 30
    const id = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(id)
  }, [data.showSeconds])

  // The zone this block resolves to: an empty config follows the global setting.
  const configuredZone = getAppConfiguredTimeZone(application)
  const effectiveZone = data.timeZone === '' ? configuredZone : data.timeZone

  const formatOptions: ClockFormatOptions = { hour24: data.hour24, showSeconds: data.showSeconds }

  const mutate = useCallback(
    (fn: (draft: ClockData) => void) => {
      editor.update(() => {
        const node = $getNodeByKey(nodeKey)
        if ($isClockNode(node)) {
          const next = clone(node.getData())
          fn(next)
          node.setData(next)
        }
      })
    },
    [editor, nodeKey],
  )

  const describeZone = useCallback(
    (zone: string) => {
      const label = timeZoneDisplayLabel(zone)
      const name = localizedTimeZoneName(zone, locale)
      return name && name !== label ? t('clockZoneWithName', { name, zone: label }) : label
    },
    [locale, t],
  )
  const choices = useMemo(() => {
    const zones = data.worldClock ? [] : getSupportedTimeZones()
    return {
      zones: new Set(zones),
      options: zones.map((zone) => (
        <option key={zone} value={zone}>
          {describeZone(zone)}
        </option>
      )),
    }
  }, [data.worldClock, describeZone])
  const labels = useMemo(
    () => ({
      configured: describeZone(configuredZone),
      effective: describeZone(effectiveZone),
      world: data.worldClock ? data.worldZones.map(describeZone) : [],
    }),
    [configuredZone, effectiveZone, data.worldClock, data.worldZones, describeZone],
  )

  return (
    <div
      className="border-border bg-default my-2 rounded border"
      data-clock-block="true"
      data-super-widget-layout="compact"
    >
      <div className="border-border text-passive-1 flex items-center justify-between gap-2 border-b px-2 py-1 text-xs">
        <span className="font-semibold">{t('blockClock')}</span>
        <label className="flex items-center gap-1" data-srn-print-exclude="true">
          <input
            type="checkbox"
            checked={data.worldClock}
            onChange={(e) => mutate((d) => (d.worldClock = e.target.checked))}
          />
          {t('clockWorldMode')}
        </label>
      </div>

      <div className="p-3">
        {data.worldClock ? (
          <ul className="flex flex-col gap-2">
            {data.worldZones.map((zone, index) => (
              <li key={`${zone}-${index}`} className="flex items-baseline justify-between gap-3">
                <span className="text-foreground text-sm">
                  {labels.world[index]}
                  <span className="text-passive-1 ms-1 text-xs">{formatZoneOffsetLabel(now, zone, locale)}</span>
                </span>
                <span className="text-foreground font-mono text-base">
                  {formatTimeInZone(now, zone, formatOptions, locale)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center">
            <div className="text-foreground font-mono text-3xl">
              {formatTimeInZone(now, effectiveZone, formatOptions, locale)}
            </div>
            {data.showDate && (
              <div className="text-passive-1 mt-1 text-sm">{formatDateInZone(now, effectiveZone, locale)}</div>
            )}
            <div className="text-passive-1 mt-1 text-xs">
              {data.timeZone === '' ? t('clockFollowingZone', { zone: labels.effective }) : labels.effective}
            </div>
          </div>
        )}
      </div>

      <div
        className="border-border text-passive-1 flex flex-wrap items-center gap-3 border-t px-2 py-2 text-xs"
        data-srn-print-exclude="true"
      >
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={data.hour24} onChange={(e) => mutate((d) => (d.hour24 = e.target.checked))} />
          {t('clock24HourTime')}
        </label>
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={data.showSeconds}
            onChange={(e) => mutate((d) => (d.showSeconds = e.target.checked))}
          />
          {t('clockShowSeconds')}
        </label>
        {!data.worldClock && (
          <>
            <label className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={data.showDate}
                onChange={(e) => mutate((d) => (d.showDate = e.target.checked))}
              />
              {t('clockShowDate')}
            </label>
            <label className="flex items-center gap-1">
              {t('settings:timezone')}
              <select
                className="border-border bg-default text-foreground rounded border px-1 py-0.5"
                value={data.timeZone}
                onChange={(e) => mutate((d) => (d.timeZone = e.target.value))}
              >
                <option value="">{t('clockConfiguredZone', { zone: labels.configured })}</option>
                {data.timeZone && !choices.zones.has(data.timeZone) && (
                  <option value={data.timeZone}>{labels.effective}</option>
                )}
                {choices.options}
              </select>
            </label>
          </>
        )}
      </div>
    </div>
  )
}

export type SerializedClockNode = Spread<{ data: ClockData }, SerializedLexicalNode>

export class ClockNode extends DecoratorNode<React.JSX.Element> {
  __data: ClockData

  static getType(): string {
    return 'clock-widget'
  }

  static clone(node: ClockNode): ClockNode {
    return new ClockNode(node.__data, node.__key)
  }

  constructor(data: ClockData, key?: NodeKey) {
    super(key)
    this.__data = data
  }

  static importJSON(serializedNode: SerializedClockNode): ClockNode {
    return $createClockNode(normalize(serializedNode.data))
  }

  exportJSON(): SerializedClockNode {
    return { type: 'clock-widget', version: 1, data: this.__data }
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div')
    div.style.display = 'contents'
    return div
  }

  updateDOM(): false {
    return false
  }

  getData(): ClockData {
    return this.getLatest().__data
  }

  setData(data: ClockData): void {
    this.getWritable().__data = data
  }

  getTextContent(): string {
    return ''
  }

  isInline(): false {
    return false
  }

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.JSX.Element {
    return <ClockComponent data={this.__data} nodeKey={this.getKey()} />
  }
}

export function $createClockNode(data: ClockData = DEFAULT_CLOCK_DATA): ClockNode {
  return new ClockNode(clone(data))
}

export function $isClockNode(node: LexicalNode | null | undefined): node is ClockNode {
  return node instanceof ClockNode
}
