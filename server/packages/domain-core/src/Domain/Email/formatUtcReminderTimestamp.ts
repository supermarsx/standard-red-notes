import type { EmailLocale } from './EmailLocale'

/** Formats the delivery time for human-readable reminders in any channel. */
export function formatUtcReminderTimestamp(timestamp: number, locale: EmailLocale): string | undefined {
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) {
    return undefined
  }

  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(date)
}
