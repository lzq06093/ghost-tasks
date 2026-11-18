// Property tests for the flame and body-motion math (GT-07 design,
// Properties 7 to 9).

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { NUM_RUNS } from '../domain/test-arbitraries.ts'
import { BODY_PIVOT } from './figure-geometry.ts'
import {
  blinkClosed,
  blinkInterval,
  bodyScaleAt,
  ellipseTransform,
  floatParams,
  layerBedFrame,
  peakHeight,
  pulseAt,
  surgeFor,
  swayAt,
  tongueCycle,
  tongueFrame,
  tongueLife,
} from './flame-model.ts'
import type { FlameLayer, FlameTier } from './flame-model.ts'

// The flame fields of the design's tier table (Wisp, Phantom, Wraith).
const WISP: FlameTier = { tongues: [12, 8, 5], height: 0.72, speed: 0.85, pulse: 0.75, periodS: 3.4 }
const PHANTOM: FlameTier = { tongues: [15, 10, 6], height: 1, speed: 1, pulse: 1, periodS: 3.0 }
const WRAITH: FlameTier = { tongues: [18, 13, 7], height: 1.25, speed: 1.4, pulse: 1.4, periodS: 2.6 }

const arbSeed = fc.integer({ min: 0, max: 0xffffffff })
const arbTier = fc.constantFrom(WISP, PHANTOM, WRAITH)
const arbLayer = fc.constantFrom<FlameLayer>(0, 1, 2)
const arbTime = fc.double({ min: 0, max: 1e8, noNaN: true })

describe('flame-model (property)', () => {
  // Feature: graveyard-ghosts, Property 7: Tongues rise, drift right, thin out and stay elongated
  // **Validates: Requirements 5.1, 5.2, 5.3, 5.5**
  it('tongues rise, drift right, thin out and stay elongated', () => {
    const arbCase = fc.record({
      seed: arbSeed,
      tier: arbTier,
      layer: arbLayer,
      index: fc.nat({ max: 1000 }),
      k: fc.integer({ min: 0, max: 100000 }),
      a1: fc.double({ min: 0.001, max: 0.998, noNaN: true }),
      step: fc.double({ min: 0.01, max: 1, noNaN: true }),
      uSmall: fc.integer({ min: 0, max: 999 }),
      uExtra: fc.integer({ min: 1, max: 1000 }),
      r: fc.double({ min: 0, max: 0.999, noNaN: true }),
      surge: fc.double({ min: 1, max: 1.3, noNaN: true }),
      sign: fc.constantFrom(-1, 1),
    })

    fc.assert(
      fc.property(arbCase, (c) => {
        const i = c.index % c.tier.tongues[c.layer]
        const { periodMs, offsetMs } = tongueLife(c.seed, c.tier, c.layer, i)
        const a2 = c.a1 + c.step * (0.999 - c.a1)
        const t1 = (c.k + c.a1) * periodMs - offsetMs
        const t2 = (c.k + a2) * periodMs - offsetMs

        const f1 = tongueFrame(c.seed, c.tier, c.layer, i, t1)
        const f2 = tongueFrame(c.seed, c.tier, c.layer, i, t2)

        expect(tongueFrame(c.seed, c.tier, c.layer, i, t1)).toStrictEqual(f1)
        expect(f1.cycle).toBe(c.k)
        expect(f2.cycle).toBe(c.k)
        expect(f1.age).toBeLessThan(f2.age)

        expect(f2.y).toBeLessThan(f1.y)
        expect(f2.x).toBeGreaterThanOrEqual(f1.x)
        expect(f2.rx).toBeLessThanOrEqual(f1.rx)

        for (const f of [f1, f2]) {
          expect(f.ry).toBeGreaterThanOrEqual(2.2 * f.rx)
          expect(f.angle).toBeGreaterThanOrEqual(0)
          expect(f.angle).toBeLessThanOrEqual(45)
          expect(Math.abs(f.baseX - 60)).toBeLessThanOrEqual(17)
          const dx = f.baseX - 60
          const dy = f.baseY - 3 - 96
          expect(Math.sqrt(dx * dx + dy * dy)).toBeCloseTo(30, 9)
        }

        // Peak height falls as the tongue moves away from the middle.
        const uNear = (c.sign * c.uSmall) / 1000
        const uFar = (c.sign * Math.min(1000, c.uSmall + c.uExtra)) / 1000
        expect(peakHeight(c.tier, uFar, c.r, c.surge)).toBeLessThan(peakHeight(c.tier, uNear, c.r, c.surge))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: graveyard-ghosts, Property 8: The flame outline keeps changing
  // **Validates: Requirements 5.1, 5.6**
  it('the flame outline keeps changing', () => {
    const arbCase = fc.record({
      seed: arbSeed,
      tier: arbTier,
      t: arbTime,
      k: fc.integer({ min: 0, max: 1000000 }),
    })

    fc.assert(
      fc.property(arbCase, ({ seed, tier, t, k }) => {
        const count = tier.tongues[0]
        const indices = Array.from({ length: count }, (_, i) => i)
        const frameAt = (time: number): string[] =>
          indices.map((i) => ellipseTransform(tongueFrame(seed, tier, 0, i, time)))

        expect(frameAt(t + 500)).not.toStrictEqual(frameAt(t))

        const changed = indices.some((i) => {
          const now = tongueCycle(seed, 0, i, k)
          const next = tongueCycle(seed, 0, i, k + 1)
          return now.u !== next.u || now.r !== next.r
        })
        expect(changed).toBe(true)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: graveyard-ghosts, Property 9: Pulse, surge, sway, blink and float stay in range
  // **Validates: Requirements 2.7, 4.4, 5.9, 5.10**
  it('pulse, surge, sway, blink and float stay in range', () => {
    const arbCase = fc.record({
      seed: arbSeed,
      tier: arbTier,
      t: arbTime,
      p1: fc.double({ min: -1, max: 1, noNaN: true }),
      p2: fc.double({ min: -1, max: 1, noNaN: true }),
      blinkStart: fc.integer({ min: 0, max: 1e9 }),
    })

    fc.assert(
      fc.property(arbCase, (c) => {
        const scale = bodyScaleAt(c.seed, c.tier, c.t)
        expect(scale).toBeGreaterThanOrEqual(0.92)
        expect(scale).toBeLessThanOrEqual(1.08)

        expect(c.tier.periodS).toBeGreaterThanOrEqual(2.5)
        expect(c.tier.periodS).toBeLessThanOrEqual(3.5)
        const later = pulseAt(c.seed, c.tier, c.t + c.tier.periodS * 1000)
        expect(later).toBeCloseTo(pulseAt(c.seed, c.tier, c.t), 6)

        const [low, high] = c.p1 <= c.p2 ? [c.p1, c.p2] : [c.p2, c.p1]
        expect(surgeFor(c.tier, low)).toBeLessThanOrEqual(surgeFor(c.tier, high))
        expect(surgeFor(c.tier, high)).toBeLessThanOrEqual(surgeFor(c.tier, 1))

        expect(swayAt(c.seed, c.tier, c.t)).toBe(3 * pulseAt(c.seed, c.tier, c.t))

        const interval = blinkInterval(c.seed)
        expect(Number.isInteger(interval)).toBe(true)
        expect(interval).toBeGreaterThanOrEqual(3000)
        expect(interval).toBeLessThanOrEqual(6000)
        let closedMs = 0
        for (let ms = 0; ms < interval; ms += 1) {
          if (blinkClosed(c.seed, c.blinkStart + ms)) {
            closedMs += 1
          }
        }
        expect(closedMs).toBe(150)

        const float = floatParams(c.seed)
        expect(float.amplitudePx).toBeGreaterThanOrEqual(2)
        expect(float.amplitudePx).toBeLessThanOrEqual(4)
        expect(float.durationMs).toBeGreaterThanOrEqual(3000)
        expect(float.durationMs).toBeLessThanOrEqual(5000)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // D67: the middle layer's wider bed, drawn at its 0.8 scale about P0,
  // stays inside the outer bed's box, so the flame envelope is unchanged.
  it('the middle-layer bed stays inside the outer bed', () => {
    fc.assert(
      fc.property(arbSeed, arbTier, arbTime, (seed, tier, t) => {
        const outer = layerBedFrame(seed, tier, 0, t)
        const middle = layerBedFrame(seed, tier, 1, t)
        expect(layerBedFrame(seed, tier, 2, t)).toEqual(outer)
        expect(middle.rx).toBeGreaterThan(outer.rx)
        const s = 0.8
        const cx = BODY_PIVOT.x + (middle.x - BODY_PIVOT.x) * s
        const cy = BODY_PIVOT.y + (middle.y - BODY_PIVOT.y) * s
        expect(cx - middle.rx * s).toBeGreaterThanOrEqual(outer.x - outer.rx)
        expect(cx + middle.rx * s).toBeLessThanOrEqual(outer.x + outer.rx)
        expect(cy - middle.ry * s).toBeGreaterThanOrEqual(outer.y - outer.ry)
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
