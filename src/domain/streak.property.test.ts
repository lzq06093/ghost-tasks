// Property tests for the streak of consecutive Good_Days.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { computeStreak } from './streak.ts'
import { NUM_RUNS, arbHistory, arbTodayFor } from './test-arbitraries.ts'

describe('computeStreak properties', () => {
  // Feature: domain-core, Property 7: The streak is bounded by the history length
  // **Validates: Requirements 10.5, 10.6, 13.1**
  it('returns an integer from 0 to history.length', () => {
    fc.assert(
      fc.property(
        arbHistory.chain((h) => fc.tuple(fc.constant(h), arbTodayFor(h))),
        ([history, today]) => {
          const result = computeStreak(history, today)
          expect(Number.isInteger(result)).toBe(true)
          expect(result).toBeGreaterThanOrEqual(0)
          expect(result).toBeLessThanOrEqual(history.length)
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })
})
