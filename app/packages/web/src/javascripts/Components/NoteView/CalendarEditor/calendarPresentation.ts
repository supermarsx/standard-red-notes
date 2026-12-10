import { getLocaleDescriptor } from '@/Internationalization/Locales'

export const calendarDate = (date: string): Date => new Date(`${date}T00:00:00Z`)

// CLDR week starts for our supported locales that don't use Monday. These
// also cover browsers and embedded webviews without Intl.Locale#getWeekInfo.
const nonMondayWeekStarts: Partial<Record<string, number>> = {
  'en-US': 0,
  'pt-PT': 0,
  'pt-BR': 0,
  ja: 0,
  ko: 0,
  ar: 6,
}

function firstWeekdayForLocale(locale: string): number {
  if (typeof Intl.Locale === 'function') {
    const calendarLocale = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number } }
    const weekInfo = calendarLocale.getWeekInfo?.()
    if (weekInfo) {
      return weekInfo.firstDay % 7
    }
  }
  return nonMondayWeekStarts[getLocaleDescriptor(locale).code] ?? 1
}

export function createCalendarFormatters(locale: string) {
  // Calendar days and clock values are already local civil values. Use UTC
  // while formatting so they cannot shift to a different day or hour.
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory', timeZone: 'UTC' }).format
  const fullWeekday = format({ weekday: 'long' })
  const shortWeekday = format({ weekday: 'short' })
  const narrowWeekday = format({ weekday: 'narrow' })
  const formatTime = format({ hour: 'numeric', minute: '2-digit' })
  const firstWeekday = firstWeekdayForLocale(locale)

  return {
    firstWeekday,
    weekdays: Array.from({ length: 7 }, (_, index) => {
      const day = new Date(Date.UTC(2024, 0, 7 + firstWeekday + index))
      return { day: day.getUTCDay(), full: fullWeekday(day), short: shortWeekday(day), narrow: narrowWeekday(day) }
    }),
    month: format({ month: 'long', year: 'numeric' }),
    date: format({ dateStyle: 'full' }),
    dayNumber: new Intl.NumberFormat(locale, { useGrouping: false }).format,
    time: (time: string) => formatTime(new Date(`2000-01-01T${time}:00Z`)),
  }
}
