// Conversion between epoch milliseconds, `datetime-local` input values and
// Local_Instants (instants written with the host's UTC offset, never "Z").
// The host time zone is read here, in the state layer, so the domain stays pure.

import { formatInstant, parseInstant } from '../domain/index.ts'

const LOCAL_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

/** 'YYYY-MM-DDTHH:MM' of the date's host-zone wall time, or null outside years 0..9999. */
function dateToLocalInput(date: Date): string | null {
  const year = date.getFullYear()
  if (!Number.isInteger(year) || year < 0 || year > 9999) {
    return null
  }
  return (
    `${pad(year, 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}` +
    `T${pad(date.getHours(), 2)}:${pad(date.getMinutes(), 2)}`
  )
}

/** Local wall time 'YYYY-MM-DDTHH:MM' of a Valid_Instant in the host zone, or null (D14). */
export function instantToLocalInput(instant: string): string | null {
  const ms = parseInstant(instant)
  if (ms === null) {
    return null
  }
  return dateToLocalInput(new Date(ms))
}

/** Next full local hour strictly after App_Now, as 'YYYY-MM-DDTHH:MM'; '' if now is invalid (D7). */
export function nextFullHourInput(now: string): string {
  const ms = parseInstant(now)
  if (ms === null) {
    return ''
  }
  const date = new Date(ms)
  // Minute 60 of the current local hour is the start of the next one, even at HH:00 exactly.
  date.setMinutes(60, 0, 0)
  return dateToLocalInput(date) ?? ''
}

/** Local_Instant of ms with the host offset at that moment. RangeError if ms is not a safe integer. */
export function toLocalInstant(ms: number): string {
  return formatInstant(ms, -new Date(ms).getTimezoneOffset())
}

/** 'YYYY-MM-DDTHH:MM' local wall time -> Local_Instant, or null. Never throws. */
export function localInputToInstant(value: string): string | null {
  const match = LOCAL_INPUT_PATTERN.exec(value)
  if (match === null) {
    return null
  }
  const [year, month, day, hour, minute] = match.slice(1).map(Number)
  const date = new Date(year, month - 1, day, hour, minute)
  // The Date rolls invalid parts over (30 Feb, hour 24), moves a wall time in a
  // DST gap forward, and maps years 0..99 to 19xx. Any of these changes a part (D11).
  if (
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    return null
  }
  try {
    return toLocalInstant(date.getTime())
  } catch {
    // Historic zone offsets with seconds are not whole minutes; formatInstant rejects them.
    return null
  }
}
