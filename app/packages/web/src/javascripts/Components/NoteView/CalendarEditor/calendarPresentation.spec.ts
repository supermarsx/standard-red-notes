import { createCalendarFormatters } from './calendarPresentation'

it('uses the supported locale week starts when browser week information is unavailable', () => {
  const localePrototype = Intl.Locale.prototype
  const original = Object.getOwnPropertyDescriptor(localePrototype, 'getWeekInfo')
  Object.defineProperty(localePrototype, 'getWeekInfo', { configurable: true, value: undefined })

  try {
    for (const [locale, firstWeekday] of [
      ['en-US', 0],
      ['en-GB', 1],
      ['pt-PT', 0],
      ['ar', 6],
    ] as const) {
      const format = createCalendarFormatters(locale)
      expect(format.firstWeekday).toBe(firstWeekday)
      expect(format.weekdays.map(({ day }) => day)).toEqual(
        Array.from({ length: 7 }, (_, index) => (firstWeekday + index) % 7),
      )
    }
  } finally {
    if (original) {
      Object.defineProperty(localePrototype, 'getWeekInfo', original)
    } else {
      Reflect.deleteProperty(localePrototype, 'getWeekInfo')
    }
  }
})
