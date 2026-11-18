// Property test for the easter-egg state machine.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { NUM_RUNS } from '../domain/test-arbitraries.ts'
import { EGG_IDLE, eggReducer } from './easter-egg.ts'
import type { EggEvent, EggPhase, EggState } from './easter-egg.ts'

const arbEvent: fc.Arbitrary<EggEvent> = fc.constantFrom('tap', 'phaseDone', 'idleTimeout')

/** The only phase that may follow each locked phase (or the phase itself). */
const LOCKED_NEXT: Partial<Record<EggPhase, EggPhase>> = {
  burst: 'merge',
  merge: 'angry',
  angry: 'idle',
}

/** Count that each non-idle phase must carry. */
const PHASE_COUNT: Partial<Record<EggPhase, number>> = {
  react1: 1,
  react2: 2,
  burst: 3,
  merge: 3,
  angry: 3,
}

describe('eggReducer (property)', () => {
  // Feature: graveyard-ghosts, Property 11: The easter egg follows its machine
  // **Validates: Requirements 8.2, 8.3, 8.4, 8.5, 8.6**
  it('keeps count in 0..3, ignores taps while locked, runs the full sequence after tap 3 and resets on idle timeout', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 60 }), (events) => {
        let state: EggState = EGG_IDLE
        for (const event of events) {
          const prev = state
          state = eggReducer(prev, event)

          // Count stays in range and matches the phase.
          expect([0, 1, 2, 3]).toContain(state.count)
          const required = PHASE_COUNT[state.phase]
          if (required === undefined) {
            expect(state.count).toBeLessThan(3)
          } else {
            expect(state.count).toBe(required)
          }

          const lockedNext = LOCKED_NEXT[prev.phase]
          if (lockedNext !== undefined) {
            // Burst, merge and angry: taps and the idle timeout change nothing,
            // and phaseDone moves one step along burst -> merge -> angry -> idle.
            if (event === 'phaseDone') {
              expect(state.phase).toBe(lockedNext)
              if (lockedNext === 'idle') {
                expect(state.count).toBe(0)
              }
            } else {
              expect(state).toBe(prev)
            }
            continue
          }

          // Idle or a reaction.
          if (event === 'idleTimeout') {
            expect(state).toStrictEqual(EGG_IDLE)
          } else if (event === 'tap') {
            // Every tap here is counted; the third one always starts the burst.
            expect(state.count).toBe(prev.count + 1)
            if (state.count === 3) {
              expect(state.phase).toBe('burst')
            }
          } else {
            expect(state).toStrictEqual({ phase: 'idle', count: prev.count })
          }
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
