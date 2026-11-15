// Pure proleptic Gregorian calendar arithmetic on integers.
// This is the lowest domain module and imports nothing. It never uses the
// Date object; day numbers count days since 1970-01-01 (negative before it).
// The day-number conversions follow Howard Hinnant's public-domain
// days_from_civil and civil_from_days algorithms.

/** Floor division for integers a and positive integer b, exact (uses %). */
export function floorDiv(a: number, b: number): number {
  const r = ((a % b) + b) % b
  return (a - r) / b
}

/** Ceiling division for integers a and positive integer b, exact. */
export function ceilDiv(a: number, b: number): number {
  return -floorDiv(-a, b)
}

export interface CivilDate {
  readonly year: number // proleptic Gregorian, 0..9999 for formatted values
  readonly month: number // 1..12
  readonly day: number // 1..31
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

const MONTH_LENGTHS: readonly number[] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

export function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) {
    return 29
  }
  return MONTH_LENGTHS[month - 1]
}

/** Days since 1970-01-01 (may be negative). Inputs must be integers. */
export function daysFromCivil(year: number, month: number, day: number): number {
  // Shift the year so that it starts on 1 March; the leap day is then last.
  const y = month <= 2 ? year - 1 : year
  const era = floorDiv(y, 400)
  const yoe = y - era * 400 // year of era, 0..399
  const mp = month > 2 ? month - 3 : month + 9 // month index from March, 0..11
  const doy = floorDiv(153 * mp + 2, 5) + day - 1 // day of year, 0..365
  const doe = yoe * 365 + floorDiv(yoe, 4) - floorDiv(yoe, 100) + doy // day of era, 0..146096
  return era * 146097 + doe - 719468
}

export function civilFromDays(days: number): CivilDate {
  const z = days + 719468
  const era = floorDiv(z, 146097)
  const doe = z - era * 146097 // day of era, 0..146096
  const yoe = floorDiv(
    doe - floorDiv(doe, 1460) + floorDiv(doe, 36524) - floorDiv(doe, 146096),
    365,
  ) // year of era, 0..399
  const doy = doe - (365 * yoe + floorDiv(yoe, 4) - floorDiv(yoe, 100)) // day of year, 0..365
  const mp = floorDiv(5 * doy + 2, 153) // month index from March, 0..11
  const day = doy - floorDiv(153 * mp + 2, 5) + 1
  const month = mp < 10 ? mp + 3 : mp - 9
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0)
  return { year, month, day }
}

const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/** Day number of a valid `YYYY-MM-DD` string, else null. */
export function parseLocalDate(value: string): number | null {
  const match = LOCAL_DATE_PATTERN.exec(value)
  if (match === null) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12) {
    return null
  }
  if (day < 1 || day > daysInMonth(year, month)) {
    return null
  }
  return daysFromCivil(year, month, day)
}

export function isValidLocalDate(value: unknown): value is string {
  return typeof value === 'string' && parseLocalDate(value) !== null
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

/** `YYYY-MM-DD`; throws RangeError when the year is outside 0..9999. */
export function formatLocalDate(days: number): string {
  if (!Number.isSafeInteger(days)) {
    throw new RangeError('formatLocalDate: day number is not a safe integer')
  }
  const { year, month, day } = civilFromDays(days)
  if (year < 0 || year > 9999) {
    throw new RangeError('formatLocalDate: year is outside 0..9999')
  }
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

/** The calendar day before `date`, or null when `date` is invalid or is 0000-01-01. */
export function previousLocalDate(date: string): string | null {
  const days = parseLocalDate(date)
  if (days === null) {
    return null
  }
  const previous = days - 1
  if (civilFromDays(previous).year < 0) {
    return null
  }
  return formatLocalDate(previous)
}
