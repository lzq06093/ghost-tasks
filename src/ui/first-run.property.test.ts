import * as fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import { NUM_RUNS } from '../domain/test-arbitraries.ts'
import { isFirstRun } from './first-run.ts'

/** A task or history count: 0 often, otherwise any count up to 400. */
const arbCount: fc.Arbitrary<number> = fc.oneof(fc.constant(0), fc.nat({ max: 400 }))

describe('isFirstRun properties', () => {
  // Feature: visual-polish, Property 4: First_Run exactly when nothing exists
  // **Validates: Requirements 6.1, 9.2**
  it('Feature: visual-polish, Property 4: First_Run exactly when nothing exists', () => {
    fc.assert(
      fc.property(arbCount, arbCount, (taskCount, historyCount) => {
        expect(isFirstRun(taskCount, historyCount)).toBe(taskCount === 0 && historyCount === 0)
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
