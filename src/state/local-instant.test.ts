import { describe, expect, it } from 'vitest'
import { parseInstant } from '../domain/index.ts'
import {
  instantToLocalInput,
  localInputToInstant,
  nextFullHourInput,
  toLocalInstant,
} from './local-instant.ts'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Offset in minutes written at the end of an instant, e.g. '+09:00' -> 540. */
function writtenOffset(instant: string): number {
  const sign = instant.slice(-6, -5) === '-' ? -1 : 1
  return sign * (Number(instant.slice(-5, -3)) * 60 + Number(instant.slice(-2)))
}

/** First local wall time in 2026 that the host zone skips (DST gap), or null. */
function findGapIn2026(): string | null {
  for (let month = 0; month < 12; month++) {
    for (let day = 1; day <= new Date(2026, month + 1, 0).getDate(); day++) {
      for (let hour = 0; hour < 24; hour++) {
        for (const minute of [0, 30]) {
          const date = new Date(2026, month, day, hour, minute)
          if (date.getHours() !== hour || date.getMinutes() !== minute) {
            return `2026-${pad(month + 1)}-${pad(day)}T${pad(hour)}:${pad(minute)}`
          }
        }
      }
    }
  }
  return null
}

describe('toLocalInstant', () => {
  for (const ms of [Date.UTC(2026, 0, 15, 12), Date.UTC(2026, 6, 15, 12)]) {
    it(`writes the host offset for ${new Date(ms).toISOString()}`, () => {
      const result = toLocalInstant(ms)
      expect(writtenOffset(result)).toBe(0 - new Date(ms).getTimezoneOffset()) // 0 - x avoids -0 in UTC, which Object.is rejects
      expect(result.endsWith('Z')).toBe(false)
      expect(parseInstant(result)).toBe(ms)
    })
  }

  it('throws RangeError for a non-integer ms', () => {
    expect(() => toLocalInstant(1.5)).toThrow(RangeError)
  })
})

describe('localInputToInstant', () => {
  it('gives the instant of a valid local wall time', () => {
    const result = localInputToInstant('2026-10-31T10:00')
    expect(result).not.toBeNull()
    const instant = result as string
    expect(instant.slice(0, 16)).toBe('2026-10-31T10:00')
    expect(instant.endsWith('Z')).toBe(false)
    const date = new Date(parseInstant(instant) as number)
    expect([
      date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(),
    ]).toEqual([2026, 10, 31, 10, 0])
  })

  for (const value of [
    '',
    '2026-02-30T10:00',
    '2026-10-31T24:00',
    '2026-10-31 10:00',
    '2026-10-31T10:00:00',
    '0099-01-01T10:00',
  ]) {
    it(`gives null for ${JSON.stringify(value)}`, () => {
      expect(localInputToInstant(value)).toBeNull()
    })
  }

  const gap = findGapIn2026()
  it.skipIf(gap === null)(`gives null for a wall time in a DST gap (${gap ?? 'none in host zone'})`, () => {
    expect(localInputToInstant(gap as string)).toBeNull()
  })
})

/** Local_Instant of a host-zone wall time (month is 1-based). */
function localAt(year: number, month: number, day: number, hour: number, minute: number): string {
  return toLocalInstant(new Date(year, month - 1, day, hour, minute).getTime())
}

describe('instantToLocalInput', () => {
  it('gives the host-zone wall time of a known instant', () => {
    expect(instantToLocalInput(localAt(2026, 10, 31, 10, 5))).toBe('2026-10-31T10:05')
  })

  it('gives null for an invalid instant', () => {
    expect(instantToLocalInput('not a date')).toBeNull()
  })
})

describe('nextFullHourInput', () => {
  it('gives 16:00 at 15:20', () => {
    expect(nextFullHourInput(localAt(2026, 11, 16, 15, 20))).toBe('2026-11-16T16:00')
  })

  it('gives 16:00 at 15:00 exactly', () => {
    expect(nextFullHourInput(localAt(2026, 11, 16, 15, 0))).toBe('2026-11-16T16:00')
  })

  it('gives an empty string for an invalid now', () => {
    expect(nextFullHourInput('')).toBe('')
    expect(nextFullHourInput('2026-11-16T15:20')).toBe('')
  })
})
