import { describe, expect, it } from 'vitest'
import {
  ceilDiv,
  civilFromDays,
  daysFromCivil,
  floorDiv,
  isLeapYear,
  isValidLocalDate,
  parseLocalDate,
  previousLocalDate,
} from './calendar.ts'

describe('floorDiv', () => {
  it.each([
    [-8, -2],
    [-7, -1],
    [-1, -1],
    [0, 0],
    [6, 0],
    [7, 1],
  ])('floorDiv(%i, 7) === %i', (a, expected) => {
    expect(floorDiv(a, 7) === expected).toBe(true)
  })
})

describe('ceilDiv', () => {
  // Compared with === because ceilDiv(-1, 7) yields -0, which toBe(0) rejects.
  it.each([
    [-8, -1],
    [-1, 0],
    [0, 0],
    [1, 1],
    [7, 1],
    [8, 2],
  ])('ceilDiv(%i, 7) === %i', (a, expected) => {
    expect(ceilDiv(a, 7) === expected).toBe(true)
  })
})

describe('isLeapYear', () => {
  it.each([
    [1900, false],
    [2000, true],
    [2024, true],
    [2100, false],
  ])('isLeapYear(%i) is %s', (year, expected) => {
    expect(isLeapYear(year)).toBe(expected)
  })
})

describe('daysFromCivil and civilFromDays', () => {
  it('maps 1970-01-01 to day 0', () => {
    expect(daysFromCivil(1970, 1, 1)).toBe(0)
  })

  it.each([
    [1970, 1, 1, 0],
    [2000, 3, 1, 11017],
    [2024, 2, 29, 19782],
  ])('%i-%i-%i is day %i and round-trips', (year, month, day, days) => {
    expect(daysFromCivil(year, month, day)).toBe(days)
    expect(civilFromDays(days)).toEqual({ year, month, day })
  })
})

describe('previousLocalDate', () => {
  it.each([
    ['2025-11-01', '2025-10-31'], // month end
    ['2025-01-01', '2024-12-31'], // year end
    ['2024-03-01', '2024-02-29'], // 1 March in a leap year
    ['2025-03-01', '2025-02-28'], // 1 March in a non-leap year
    ['2000-03-01', '2000-02-29'], // 1 March in a leap century year
    ['2100-03-01', '2100-02-28'], // 1 March in a non-leap century year
    ['2025-10-31', '2025-10-30'], // ordinary day
  ])('previousLocalDate(%s) is %s', (date, expected) => {
    expect(previousLocalDate(date)).toBe(expected)
  })

  it('returns null for 0000-01-01', () => {
    expect(previousLocalDate('0000-01-01')).toBeNull()
  })

  it.each(['2025-02-30', '2025-13-01', '20251031', ''])(
    'returns null for the invalid date %j',
    (date) => {
      expect(previousLocalDate(date)).toBeNull()
    },
  )
})

describe('parseLocalDate and isValidLocalDate', () => {
  it.each(['2025-02-30', '2025-13-01', '20251031', '', '2023-02-29', '2025-00-10', '2025-01-00'])(
    'rejects %j',
    (date) => {
      expect(parseLocalDate(date)).toBeNull()
      expect(isValidLocalDate(date)).toBe(false)
    },
  )

  it.each([
    ['1970-01-01', 0],
    ['2000-03-01', 11017],
    ['2024-02-29', 19782],
  ])('accepts %s as day %i', (date, days) => {
    expect(parseLocalDate(date)).toBe(days)
    expect(isValidLocalDate(date)).toBe(true)
  })

  it('rejects non-string values in isValidLocalDate', () => {
    expect(isValidLocalDate(20251031)).toBe(false)
    expect(isValidLocalDate(null)).toBe(false)
    expect(isValidLocalDate(undefined)).toBe(false)
  })
})
