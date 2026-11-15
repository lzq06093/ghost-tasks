// Property tests for instant parsing and formatting.
// Date.parse is used here as a test-only oracle; production modules never
// use the Date object.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { formatInstant, parseInstant } from './instant.ts'
import {
  NUM_RUNS,
  arbEpochMs,
  arbInvalidInstant,
  arbOffsetMinutes,
  arbSpellingOf,
} from './test-arbitraries.ts'

/** Number of fraction digits in an instant string (0 when there is none). */
function fractionDigits(instant: string): number {
  const match = /\.(\d+)/.exec(instant)
  return match === null ? 0 : match[1].length
}

describe('instant parsing (property)', () => {
  // Feature: domain-core, Property 14: Instant parsing is exact and spelling-independent
  // **Validates: Requirements 2.1, 2.2**
  it('parses every spelling of a moment to the same epoch ms and rejects invalid instants', () => {
    const arbCase = arbEpochMs.chain((epochMs) =>
      fc.record({
        epochMs: fc.constant(epochMs),
        o1: arbOffsetMinutes,
        o2: arbOffsetMinutes,
        spelling: arbSpellingOf(epochMs),
        invalid: arbInvalidInstant,
      }),
    )

    fc.assert(
      fc.property(arbCase, ({ epochMs, o1, o2, spelling, invalid }) => {
        const written1 = formatInstant(epochMs, o1)
        const written2 = formatInstant(epochMs, o2)

        // Round trip through formatInstant with either offset is exact.
        expect(parseInstant(written1)).toBe(epochMs)
        expect(parseInstant(written2)).toBe(epochMs)

        // Any respelling (no seconds, no fraction, Z, extra fraction digits)
        // parses to the same moment after truncation to milliseconds.
        expect(parseInstant(spelling)).toBe(epochMs)

        // Test-only oracle: Date.parse agrees for zero or three fraction digits.
        for (const value of [written1, written2, spelling]) {
          const digits = fractionDigits(value)
          if (digits === 0 || digits === 3) {
            expect(parseInstant(value)).toBe(Date.parse(value))
          }
        }

        // Every generated invalid instant is rejected.
        expect(parseInstant(invalid)).toBeNull()
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
