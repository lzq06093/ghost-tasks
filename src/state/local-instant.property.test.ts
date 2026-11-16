import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { HOUR_MS, MINUTE_MS, parseInstant } from '../domain/index.ts'
import { NUM_RUNS, arbInstant } from '../domain/test-arbitraries.ts'
import {
  instantToLocalInput,
  localInputToInstant,
  nextFullHourInput,
  toLocalInstant,
} from './local-instant.ts'

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

/** 'YYYY-MM-DDTHH:MM' strings in 2020..2034; some name no real day (e.g. 31 Feb). */
const arbLocalInput: fc.Arbitrary<string> = fc
  .record({
    year: fc.integer({ min: 2020, max: 2034 }),
    month: fc.integer({ min: 1, max: 12 }),
    day: fc.integer({ min: 1, max: 31 }),
    hour: fc.integer({ min: 0, max: 23 }),
    minute: fc.integer({ min: 0, max: 59 }),
  })
  .map(
    ({ year, month, day, hour, minute }) =>
      `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}T${pad(hour, 2)}:${pad(minute, 2)}`,
  )

/**
 * True when ms is a full local hour that a datetime-local value can name:
 * the wall clock reads HH:00 and that wall time converts back to ms.
 * The second pass of a repeated hour (DST end) is not nameable, so it is skipped.
 */
function isNameableFullHour(ms: number): boolean {
  const input = instantToLocalInput(toLocalInstant(ms))
  if (input === null || !input.endsWith(':00')) {
    return false
  }
  const back = localInputToInstant(input)
  return back !== null && parseInstant(back) === ms
}

describe('local input helpers (properties)', () => {
  it('Property 3: Local input round trip', () => {
    // Feature: task-list, Property 3: Local input round trip
    // **Validates: Requirements 6.1**
    fc.assert(
      fc.property(arbLocalInput, (value) => {
        const instant = localInputToInstant(value)
        fc.pre(instant !== null)
        expect(instantToLocalInput(instant as string)).toBe(value)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  it('Property 4: Next full hour', () => {
    // Feature: task-list, Property 4: Next full hour
    // **Validates: Requirements 5.1**
    fc.assert(
      fc.property(arbInstant, (now) => {
        const nowMs = parseInstant(now) as number
        const result = nextFullHourInput(now)
        expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00$/)

        const instant = localInputToInstant(result)
        expect(instant).not.toBeNull()
        const resultMs = parseInstant(instant as string) as number
        expect(resultMs).toBeGreaterThan(nowMs)
        // One hour, plus at most one more across a DST shift.
        expect(resultMs - nowMs).toBeLessThanOrEqual(2 * HOUR_MS)

        // Full hours fall on whole UTC minutes in zones with whole-minute offsets.
        const firstMinute = Math.floor(nowMs / MINUTE_MS) * MINUTE_MS + MINUTE_MS
        for (let ms = firstMinute; ms < resultMs; ms += MINUTE_MS) {
          expect(isNameableFullHour(ms)).toBe(false)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
