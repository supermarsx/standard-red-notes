import { Timer } from '@standardrednotes/time'

/** Used for both sync page sizing and the final item projections. */
export class SyncItemTimer extends Timer {
  override convertMicrosecondsToStringDate(microseconds: number): string {
    // Timer appends the digits after position 13 to a UTC millisecond date.
    // Only 16-digit timestamps always have a three-digit suffix. Preserve
    // Timer's variable precision and invalid-date handling for other inputs.
    if (!Number.isSafeInteger(microseconds) || microseconds < 1_000_000_000_000_000) {
      return super.convertMicrosecondsToStringDate(microseconds)
    }

    const iso = new Date(this.convertMicrosecondsToMilliseconds(microseconds)).toISOString()
    return iso.slice(0, -1) + microseconds.toString().slice(13) + 'Z'
  }
}
