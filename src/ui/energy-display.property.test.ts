import * as fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import { MIN_SOUL_ENERGY, MAX_SOUL_ENERGY } from '../domain/index.ts'
import { NUM_RUNS } from '../domain/test-arbitraries.ts'
import {
  expireFeedback,
  feedbackDelta,
  feedbackText,
  initialFeedback,
  sceneBrightness,
  stepFeedback,
} from './energy-display.ts'

/** Any Soul_Energy the domain can hold: an integer from 0 to 100. */
const arbSoulEnergy: fc.Arbitrary<number> = fc.integer({
  min: MIN_SOUL_ENERGY,
  max: MAX_SOUL_ENERGY,
})

/** Two Soul_Energy values a and b with a <= b. */
const arbOrderedPair: fc.Arbitrary<[number, number]> = fc
  .tuple(arbSoulEnergy, arbSoulEnergy)
  .map(([x, y]) => (x <= y ? [x, y] : [y, x]))

/** A non-zero change of Soul_Energy: an integer from -100 to 100, never 0. */
const arbNonZeroDelta: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -MAX_SOUL_ENERGY, max: -1 }),
  fc.integer({ min: 1, max: MAX_SOUL_ENERGY }),
)

/**
 * A Soul_Energy from 0 to 100, mixed with a narrow band so that repeated values
 * and returns to the opening value (net change 0) occur often.
 */
const arbStepEnergy: fc.Arbitrary<number> = fc.oneof(arbSoulEnergy, fc.integer({ min: 40, max: 43 }))

/** One step: a new Soul_Energy under the same load key, or expiry of the current token. */
type FeedbackStep = { readonly kind: 'energy'; readonly value: number } | { readonly kind: 'expire' }

const arbFeedbackStep: fc.Arbitrary<FeedbackStep> = fc.oneof(
  { arbitrary: arbStepEnergy.map((value) => ({ kind: 'energy', value }) as const), weight: 4 },
  { arbitrary: fc.constant({ kind: 'expire' } as const), weight: 1 },
)

/**
 * Reference model for Property 3: the value now, and the value held just before
 * the open feedback appeared (null while no feedback is open).
 */
interface FeedbackModel {
  readonly current: number
  readonly opening: number | null
}

function modelStep(model: FeedbackModel, step: FeedbackStep): FeedbackModel {
  if (step.kind === 'expire') return { current: model.current, opening: null }
  if (step.value === model.current) return model
  const opening = model.opening ?? model.current
  return { current: step.value, opening: step.value === opening ? null : opening }
}

describe('energy-display properties', () => {
  // Feature: soul-energy-display, Property 1: Scene_Brightness stays in range and never falls
  it('sceneBrightness stays in [0.5, 1] and never falls as Soul_Energy rises', () => {
    /** **Validates: Requirements 4.1, 6.2** */
    fc.assert(
      fc.property(arbOrderedPair, ([a, b]) => {
        const low = sceneBrightness(a)
        const high = sceneBrightness(b)
        for (const value of [low, high]) {
          expect(value).toBeGreaterThanOrEqual(0.5)
          expect(value).toBeLessThanOrEqual(1)
        }
        expect(low).toBeLessThanOrEqual(high)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: soul-energy-display, Property 2: Feedback text carries the sign and the size of the change
  it('feedbackText is "+" or "-" followed by the absolute value of the change', () => {
    /** **Validates: Requirements 5.1, 6.2** */
    fc.assert(
      fc.property(arbNonZeroDelta, (d) => {
        const text = feedbackText(d)
        const expected = d > 0 ? `+${String(d)}` : `-${String(-d)}`
        expect(text).toBe(expected)
        expect(text).toMatch(/^[+-]\d+$/)
        expect(Number(text.slice(1))).toBe(Math.abs(d))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: soul-energy-display, Property 3: The shown number is the net change since the feedback appeared
  it('the shown number is the current value minus the value held before the feedback appeared', () => {
    /** **Validates: Requirements 5.1, 5.2, 5.3, 6.2** */
    fc.assert(
      fc.property(arbStepEnergy, fc.array(arbFeedbackStep, { maxLength: 30 }), (start, steps) => {
        const loadKey = {}
        let fb = initialFeedback(start, loadKey)
        let model: FeedbackModel = { current: start, opening: null }
        const check = (): void => {
          expect(fb.kind === 'shown').toBe(model.opening !== null)
          expect(feedbackDelta(fb)).toBe(
            model.opening === null ? null : model.current - model.opening,
          )
        }
        check()
        for (const step of steps) {
          fb =
            step.kind === 'expire'
              ? expireFeedback(fb, fb.token)
              : stepFeedback(fb, step.value, loadKey)
          model = modelStep(model, step)
          check()
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
