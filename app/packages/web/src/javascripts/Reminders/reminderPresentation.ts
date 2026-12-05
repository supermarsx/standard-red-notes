import { RecurrenceUnit } from './reminders'

export function formatLocalizedReminderTime(iso: string, now: number, locale: string | undefined): string {
  const difference = Date.parse(iso) - now
  const format = new Intl.RelativeTimeFormat(locale, { numeric: difference === 0 ? 'auto' : 'always' })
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

export function formatReminderInterval(
  count: number,
  unit: RecurrenceUnit,
  locale: string | undefined,
): Intl.NumberFormatPart[] {
  return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).formatToParts(count)
}
