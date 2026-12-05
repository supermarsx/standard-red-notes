export const calendarDate = (date: string): Date => new Date(`${date}T00:00:00Z`)

export function createCalendarFormatters(locale: string) {
  // Calendar days and clock values are already local civil values. Use UTC
  // while formatting so they cannot shift to a different day or hour.
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory', timeZone: 'UTC' }).format
  const fullWeekday = format({ weekday: 'long' })
  const shortWeekday = format({ weekday: 'short' })
  const narrowWeekday = format({ weekday: 'narrow' })
  const formatTime = format({ hour: 'numeric', minute: '2-digit' })

  return {
    weekdays: Array.from({ length: 7 }, (_, index) => {
      const day = new Date(Date.UTC(2024, 0, index + 7))
      return { day: day.getUTCDay(), full: fullWeekday(day), short: shortWeekday(day), narrow: narrowWeekday(day) }
    }),
    month: format({ month: 'long', year: 'numeric' }),
    date: format({ dateStyle: 'full' }),
    dayNumber: new Intl.NumberFormat(locale, { useGrouping: false }).format,
    time: (time: string) => formatTime(new Date(`2000-01-01T${time}:00Z`)),
  }
}
