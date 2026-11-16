// Conversion between epoch milliseconds, `datetime-local` input values and
// Local_Instants (instants written with the host's UTC offset, never "Z").
// The host time zone is read here, in the state layer, so the domain stays pure.

import { formatInstant } from '../domain/index.ts'

const LOCAL_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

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
