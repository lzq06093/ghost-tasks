// Parsing, conversion and formatting of instants (ISO 8601 with offset).
// Everything is integer arithmetic on epoch milliseconds; the Date object is
// never used, so neither the system clock nor the host time zone is read.

import { civilFromDays, daysFromCivil, daysInMonth, floorDiv } from './calendar.ts'
import { DAY_MS, HOUR_MS, MINUTE_MS } from './constants.ts'

// Groups: 1 year, 2 month, 3 day, 4 hour, 5 minute, 6 second, 7 fraction,
// 8 zone (Z or offset), 9 offset sign, 10 offset hour, 11 offset minute.
// No `u` flag, so `\d` matches ASCII digits only.
const INSTANT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|([+-])(\d{2}):(\d{2}))$/

const MAX_OFFSET_MINUTES = 1439

/** Epoch milliseconds of a Valid_Instant (fraction truncated), else null. */
export function parseInstant(value: string): number | null {
  if (typeof value !== 'string') {
    return null
  }
  const match = INSTANT_PATTERN.exec(value)
  if (match === null) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] === undefined ? 0 : Number(match[6])
  const fraction = match[7]

  if (month < 1 || month > 12) {
    return null
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null
  }
  // No 24:00 and no leap second.
  if (hour > 23 || minute > 59 || second > 59) {
    return null
  }

  let offsetMinutes = 0
  if (match[8] !== 'Z') {
    const offsetHour = Number(match[10])
    const offsetMinute = Number(match[11])
    if (offsetHour > 23 || offsetMinute > 59) {
      return null
    }
    // `-00:00` is accepted and means UTC.
    const sign = match[9] === '-' ? -1 : 1
    offsetMinutes = sign * (offsetHour * 60 + offsetMinute)
  }

  // Fractions of any length are truncated to whole milliseconds (DD2).
  const fractionMs = fraction === undefined ? 0 : Number((fraction + '00').slice(0, 3))

  return (
    daysFromCivil(year, month, day) * DAY_MS +
    hour * HOUR_MS +
    minute * MINUTE_MS +
    second * 1000 +
    fractionMs -
    offsetMinutes * MINUTE_MS
  )
}

export function isValidInstant(value: unknown): value is string {
  return typeof value === 'string' && parseInstant(value) !== null
}

/** Epoch ms of an instant that the caller guarantees is valid; throws RangeError otherwise. */
export function instantToMs(value: string): number {
  const ms = parseInstant(value)
  if (ms === null) {
    throw new RangeError('Invalid instant in state')
  }
  return ms
}

/** Local_Date (D2): the first 10 characters of a Valid_Instant, exactly as written. */
export function localDate(instant: string): string {
  return instant.slice(0, 10)
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

/**
 * Writes `YYYY-MM-DDTHH:MM:SS.sss+HH:MM` for an integer epochMs and an integer
 * offsetMinutes in -1439..1439. Offset 0 is written `+00:00`.
 * Throws RangeError for non-integer input or a resulting year outside 0..9999.
 */
export function formatInstant(epochMs: number, offsetMinutes: number): string {
  if (!Number.isSafeInteger(epochMs)) {
    throw new RangeError('formatInstant: epochMs is not a safe integer')
  }
  if (
    !Number.isSafeInteger(offsetMinutes) ||
    offsetMinutes < -MAX_OFFSET_MINUTES ||
    offsetMinutes > MAX_OFFSET_MINUTES
  ) {
    throw new RangeError('formatInstant: offsetMinutes is not an integer in -1439..1439')
  }

  const local = epochMs + offsetMinutes * MINUTE_MS
  const days = floorDiv(local, DAY_MS)
  const msOfDay = local - days * DAY_MS
  const { year, month, day } = civilFromDays(days)
  if (year < 0 || year > 9999) {
    throw new RangeError('formatInstant: year is outside 0..9999')
  }

  const hour = floorDiv(msOfDay, HOUR_MS)
  const minute = floorDiv(msOfDay - hour * HOUR_MS, MINUTE_MS)
  const second = floorDiv(msOfDay - hour * HOUR_MS - minute * MINUTE_MS, 1000)
  const millis = msOfDay - hour * HOUR_MS - minute * MINUTE_MS - second * 1000

  const sign = offsetMinutes < 0 ? '-' : '+'
  const absOffset = Math.abs(offsetMinutes)
  const offsetHour = floorDiv(absOffset, 60)
  const offsetMinute = absOffset - offsetHour * 60

  return (
    `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}` +
    `T${pad(hour, 2)}:${pad(minute, 2)}:${pad(second, 2)}.${pad(millis, 3)}` +
    `${sign}${pad(offsetHour, 2)}:${pad(offsetMinute, 2)}`
  )
}
