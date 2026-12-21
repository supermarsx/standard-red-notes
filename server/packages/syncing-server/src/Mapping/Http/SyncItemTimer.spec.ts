import { Timer } from '@standardrednotes/time'
import { SyncItemTimer } from './SyncItemTimer'

describe('sync projection timestamp compatibility', () => {
  const timer = new SyncItemTimer()
  const reference = new Timer()

  it('matches the original formatter across a leap day rollover for every sub-millisecond suffix', () => {
    const midnight = Date.UTC(2024, 2, 1) * 1000
    for (let offset = -1000; offset < 1000; offset++) {
      const timestamp = midnight + offset
      expect(timer.convertMicrosecondsToStringDate(timestamp)).toBe(
        reference.convertMicrosecondsToStringDate(timestamp),
      )
    }
  })

  it.each([
    NaN,
    Infinity,
    -1,
    0,
    123,
    1234567890123,
    12345678901234,
    999999999999999,
    1000000000000000,
    1000000000000000.5,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER + 1,
  ])('retains the wire representation for %s', (timestamp) => {
    expect(timer.convertMicrosecondsToStringDate(timestamp)).toBe(reference.convertMicrosecondsToStringDate(timestamp))
  })
})
