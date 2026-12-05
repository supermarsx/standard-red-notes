export const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

type TemporalField = 'start' | 'due' | 'completion'

export class InvalidCalendarInput extends Error {
  constructor(
    readonly field: TemporalField,
    readonly dateOnly: boolean,
  ) {
    super(`Enter a valid ${field} date${dateOnly ? '' : ' and time'}.`)
  }
}

function toDatetimeLocalValue(value: string | undefined): string {
  if (!value) {
    return ''
  }
  const date = new Date(value)
  if (isNaN(date.getTime())) {
    return ''
  }
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

export function temporalInputValue(value: string | undefined): string {
  return value && DATE_ONLY_PATTERN.test(value) ? value : toDatetimeLocalValue(value)
}

export function convertTemporalInputMode(value: string, toDateOnly: boolean): string {
  if (!value) {
    return ''
  }
  const date = value.slice(0, 10)
  return toDateOnly ? date : `${date}T00:00`
}

export function isValidDateOnly(value: string): boolean {
  if (!DATE_ONLY_PATTERN.test(value)) {
    return false
  }
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function formatCalendarValue(
  value: number | string | null | undefined,
  presentation: { locale: string | undefined; never: string; unknown: string },
): string {
  if (value === null || value === undefined || value === '') {
    return presentation.never
  }
  if (typeof value === 'string' && DATE_ONLY_PATTERN.test(value)) {
    return isValidDateOnly(value)
      ? new Intl.DateTimeFormat(presentation.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value))
      : presentation.unknown
  }
  const date = new Date(value)
  return isNaN(date.getTime()) ? presentation.unknown : date.toLocaleString(presentation.locale)
}

export function parseTemporalInput(value: string, field: TemporalField, dateOnly = false): string | undefined {
  if (!value) {
    return undefined
  }
  if (dateOnly) {
    if (!isValidDateOnly(value)) {
      throw new InvalidCalendarInput(field, dateOnly)
    }
    return value
  }
  const parsed = new Date(value)
  if (isNaN(parsed.getTime())) {
    throw new InvalidCalendarInput(field, dateOnly)
  }
  return parsed.toISOString()
}

export function temporalRangeError(
  start: string | undefined,
  due: string | undefined,
  startDateOnly: boolean,
  dueDateOnly: boolean,
): 'caldavTokensRangeMixed' | 'caldavTokensRangeOrder' | null {
  if (!start || !due) {
    return null
  }
  if (startDateOnly !== dueDateOnly) {
    return 'caldavTokensRangeMixed'
  }
  if (Date.parse(due) <= Date.parse(start)) {
    return 'caldavTokensRangeOrder'
  }
  return null
}
