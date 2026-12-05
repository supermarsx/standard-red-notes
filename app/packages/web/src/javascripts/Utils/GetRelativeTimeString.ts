import dayjs from 'dayjs'
import RelativeTimePlugin from 'dayjs/plugin/relativeTime'
import UpdateLocalePlugin from 'dayjs/plugin/updateLocale'

dayjs.extend(UpdateLocalePlugin)
dayjs.extend(RelativeTimePlugin)

dayjs.updateLocale('en', {
  relativeTime: {
    future: 'in %s',
    past: '%s ago',
    s: '%ds',
    m: 'a minute',
    mm: '%d minutes',
    h: 'an hour',
    hh: '%d hours',
    d: 'a day',
    dd: '%d days',
    M: 'a month',
    MM: '%d months',
    y: 'a year',
    yy: '%d years',
  },
})

const relativeUnits: ReadonlyArray<readonly [number, Intl.RelativeTimeFormatUnit]> = [
  [365 * 86_400, 'year'],
  [30 * 86_400, 'month'],
  [86_400, 'day'],
  [3_600, 'hour'],
  [60, 'minute'],
  [1, 'second'],
]

export function getRelativeTimeString(date: Parameters<typeof dayjs>[0], locale?: string): string {
  const parsed = dayjs(date)
  if (!locale || !parsed.isValid()) {
    return parsed.fromNow()
  }

  const seconds = (parsed.valueOf() - Date.now()) / 1_000
  const [scale, unit] = relativeUnits.find(([size]) => Math.abs(seconds) >= size) ?? [1, 'second']
  const value = Math.sign(seconds) * Math.round(Math.abs(seconds) / scale)
  return new Intl.RelativeTimeFormat(locale, { style: 'short', numeric: 'auto' }).format(value, unit)
}
