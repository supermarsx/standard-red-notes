import { normalizeRecurrence, Recurrence, RecurrenceUnit } from './reminders'

const defaultRecurrenceUnit = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year',
} as const

export function formatLocalizedReminderTime(iso: string, now: number, locale: string | undefined): string {
  return formatReminderRelativeDate(Date.parse(iso), now, new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }))
}

export function formatReminderRelativeDate(timestamp: number, now: number, format: Intl.RelativeTimeFormat): string {
  const difference = timestamp - now
  const magnitude = Math.abs(difference)
  const sign = Math.sign(difference)
  if (magnitude < 60_000) {
    return format.format(sign * Math.round(magnitude / 1_000), 'second')
  }
  if (magnitude < 3_600_000) {
    return format.format(sign * Math.round(magnitude / 60_000), 'minute')
  }
  if (magnitude < 86_400_000) {
    return format.format(sign * Math.round(magnitude / 3_600_000), 'hour')
  }
  return format.format(sign * Math.round(magnitude / 86_400_000), 'day')
}

export function formatReminderRecurrence(recurrence: Recurrence | undefined, locale: string | undefined) {
  const normalized = normalizeRecurrence(recurrence)
  if (normalized.frequency === 'none') {
    return undefined
  }
  const unit =
    normalized.frequency === 'custom' ? (normalized.unit ?? 'day') : defaultRecurrenceUnit[normalized.frequency]
  return formatReminderInterval(normalized.interval ?? 1, unit, locale)
    .map(({ value }) => value)
    .join('')
}

export function formatReminderInterval(
  count: number,
  unit: RecurrenceUnit,
  locale: string | undefined,
): Intl.NumberFormatPart[] {
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).formatToParts(count)
}
