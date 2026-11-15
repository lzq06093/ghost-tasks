import { describe, expect, it } from 'vitest'
import {
  formatInstant,
  instantToMs,
  isValidInstant,
  localDate,
  parseInstant,
} from './instant.ts'

// Expected epoch values are written as literals so that these tests do not
// depend on the Date object.
const OCT_31_2025_10H_UTC = 1_761_904_800_000 // 2025-10-31T10:00:00.000Z
const FEB_29_2024_UTC = 1_709_164_800_000 // 2024-02-29T00:00:00.000Z
const YEAR_0_START = -62_167_219_200_000 // 0000-01-01T00:00:00.000Z
const YEAR_9999_END = 253_402_300_799_999 // 9999-12-31T23:59:59.999Z

describe('parseInstant accepts valid instants', () => {
  it.each([
    ['2025-10-31T18:00+08:00', OCT_31_2025_10H_UTC],
    ['2025-10-31T18:00:00+08:00', OCT_31_2025_10H_UTC],
    ['2025-10-31T10:00:00.000Z', OCT_31_2025_10H_UTC],
    ['2025-10-31T10:00Z', OCT_31_2025_10H_UTC],
    ['2025-10-31T10:00:00-00:00', OCT_31_2025_10H_UTC],
    ['2025-10-31T10:00:00+00:00', OCT_31_2025_10H_UTC],
    ['2025-10-31T05:00:00-05:00', OCT_31_2025_10H_UTC],
    ['2024-02-29T00:00:00Z', FEB_29_2024_UTC],
    ['2024-02-29T08:00+08:00', FEB_29_2024_UTC],
    ['0000-01-01T00:00Z', YEAR_0_START],
    ['9999-12-31T23:59:59.999Z', YEAR_9999_END],
  ])('%s', (value, expected) => {
    expect(parseInstant(value)).toBe(expected)
    expect(isValidInstant(value)).toBe(true)
  })

  it('accepts 29 February in 2000 (divisible by 400)', () => {
    expect(isValidInstant('2000-02-29T00:00Z')).toBe(true)
  })
})

describe('parseInstant rejects invalid instants', () => {
  it.each([
    ['non-leap 29 February', '2023-02-29T00:00Z'],
    ['29 February 1900 (divisible by 100)', '1900-02-29T00:00Z'],
    ['30 February', '2024-02-30T00:00Z'],
    ['31 April', '2025-04-31T00:00Z'],
    ['month 00', '2025-00-10T00:00Z'],
    ['month 13', '2025-13-10T00:00Z'],
    ['day 00', '2025-10-00T00:00Z'],
    ['day 32', '2025-10-32T00:00Z'],
    ['hour 24:00', '2025-10-31T24:00Z'],
    ['minute 60', '2025-10-31T10:60Z'],
    ['second 60', '2025-10-31T10:00:60Z'],
    ['offset +24:00', '2025-10-31T10:00+24:00'],
    ['offset minute 60', '2025-10-31T10:00+05:60'],
    ['lower-case z', '2025-10-31T10:00:00z'],
    ['lower-case t', '2025-10-31t10:00:00Z'],
    ['missing offset', '2025-10-31T10:00:00'],
    ['space separator', '2025-10-31 10:00:00Z'],
    ['offset without colon', '2025-10-31T10:00:00+0800'],
    ['empty fraction', '2025-10-31T10:00:00.Z'],
    ['fraction without seconds', '2025-10-31T10:00.5Z'],
    ['date only', '2025-10-31'],
    ['two-digit year', '25-10-31T10:00Z'],
    ['non-ASCII digits', '\u0662\u0660\u0662\u0665-10-31T10:00Z'],
    ['trailing whitespace', '2025-10-31T10:00Z '],
    ['empty string', ''],
  ])('%s: %s', (_label, value) => {
    expect(parseInstant(value)).toBeNull()
    expect(isValidInstant(value)).toBe(false)
  })

  it('isValidInstant rejects non-string values', () => {
    expect(isValidInstant(OCT_31_2025_10H_UTC)).toBe(false)
    expect(isValidInstant(null)).toBe(false)
    expect(isValidInstant(undefined)).toBe(false)
  })
})

describe('fractional seconds are truncated to milliseconds', () => {
  it.each([
    ['2025-10-31T10:00:00.1Z', 100],
    ['2025-10-31T10:00:00.12Z', 120],
    ['2025-10-31T10:00:00.123Z', 123],
    ['2025-10-31T10:00:00.123999Z', 123],
    ['2025-10-31T10:00:00.9999Z', 999],
  ])('%s', (value, extraMs) => {
    expect(parseInstant(value)).toBe(OCT_31_2025_10H_UTC + extraMs)
  })

  it('a fraction never rounds up into the next second', () => {
    const before = parseInstant('2025-10-31T10:00:00.9999Z')
    const next = parseInstant('2025-10-31T10:00:01Z')
    expect(before).not.toBeNull()
    expect(next).not.toBeNull()
    expect((before as number) < (next as number)).toBe(true)
  })
})

describe('comparison is by moment, not by spelling', () => {
  it('Z and +08:00 spellings of one moment compare equal', () => {
    expect(parseInstant('2025-10-31T18:00:00+08:00')).toBe(
      parseInstant('2025-10-31T10:00Z'),
    )
  })

  it('a later local time with a larger offset can be an earlier moment', () => {
    const a = parseInstant('2025-10-31T18:00+08:00') as number
    const b = parseInstant('2025-10-31T11:00Z') as number
    expect(a < b).toBe(true)
  })
})

describe('instantToMs', () => {
  it('returns the epoch ms of a valid instant', () => {
    expect(instantToMs('2025-10-31T18:00+08:00')).toBe(OCT_31_2025_10H_UTC)
  })

  it('throws RangeError for an invalid instant', () => {
    expect(() => instantToMs('2025-02-30T00:00Z')).toThrow(RangeError)
  })
})

describe('localDate', () => {
  it('files a Z instant under its UTC date (D2)', () => {
    expect(localDate('2025-10-31T23:30:00Z')).toBe('2025-10-31')
  })

  it('uses the date as written, not the UTC date', () => {
    expect(localDate('2025-11-01T01:00:00+08:00')).toBe('2025-11-01')
  })
})

describe('formatInstant', () => {
  it.each([
    [OCT_31_2025_10H_UTC, 480, '2025-10-31T18:00:00.000+08:00'],
    [OCT_31_2025_10H_UTC, 0, '2025-10-31T10:00:00.000+00:00'],
    [OCT_31_2025_10H_UTC, -300, '2025-10-31T05:00:00.000-05:00'],
    [OCT_31_2025_10H_UTC + 123, 0, '2025-10-31T10:00:00.123+00:00'],
    // 2025-11-01T00:00:00Z seen from +05:30 and -12:00.
    [OCT_31_2025_10H_UTC + 14 * 3_600_000, 330, '2025-11-01T05:30:00.000+05:30'],
    [OCT_31_2025_10H_UTC + 14 * 3_600_000, -720, '2025-10-31T12:00:00.000-12:00'],
    [0, 0, '1970-01-01T00:00:00.000+00:00'],
    [-1, 0, '1969-12-31T23:59:59.999+00:00'],
    [FEB_29_2024_UTC, 0, '2024-02-29T00:00:00.000+00:00'],
    [YEAR_0_START, 0, '0000-01-01T00:00:00.000+00:00'],
    [YEAR_9999_END, 0, '9999-12-31T23:59:59.999+00:00'],
  ])('formatInstant(%i, %i) === %s', (epochMs, offset, expected) => {
    expect(formatInstant(epochMs, offset)).toBe(expected)
  })

  it('writes offset 0 as +00:00, never Z', () => {
    expect(formatInstant(OCT_31_2025_10H_UTC, 0).endsWith('+00:00')).toBe(true)
  })

  it('round-trips through parseInstant', () => {
    expect(parseInstant(formatInstant(OCT_31_2025_10H_UTC + 7, 345))).toBe(
      OCT_31_2025_10H_UTC + 7,
    )
  })

  it.each([
    ['1 ms before year 0', YEAR_0_START - 1, 0],
    ['year 0 pushed back by a negative offset', YEAR_0_START, -1],
    ['1 ms after year 9999', YEAR_9999_END + 1, 0],
    ['year 9999 pushed forward by a positive offset', YEAR_9999_END, 1],
  ])('throws RangeError for a year outside 0..9999: %s', (_label, epochMs, offset) => {
    expect(() => formatInstant(epochMs, offset)).toThrow(RangeError)
  })

  it.each([
    ['fractional epochMs', 1.5, 0],
    ['NaN epochMs', Number.NaN, 0],
    ['infinite epochMs', Number.POSITIVE_INFINITY, 0],
    ['fractional offset', 0, 0.5],
    ['NaN offset', 0, Number.NaN],
    ['offset 1440', 0, 1440],
    ['offset -1440', 0, -1440],
  ])('throws RangeError for invalid input: %s', (_label, epochMs, offset) => {
    expect(() => formatInstant(epochMs, offset)).toThrow(RangeError)
  })
})
