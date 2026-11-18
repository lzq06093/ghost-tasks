import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS, MINUTE_MS, deriveGhosts, isValidInstant, parseInstant, taskStatus } from '../domain/index.ts'
import type { GhostKind, Task } from '../domain/index.ts'
import { NUM_RUNS, arbEpochMs, arbInvalidInstant, arbSpellingOf, arbTask } from '../domain/test-arbitraries.ts'
import { BODY_PIVOT, FACE, HANDS, HEAD, bodyOutline, insideBody } from './figure-geometry.ts'
import type { Box, Point } from './figure-geometry.ts'
import { layerBedFrame, tongueFrame } from './flame-model.ts'
import type { FlameEllipse, FlameLayer } from './flame-model.ts'
import { statusLine } from './format.ts'
import {
  BUSY_SCALE,
  NORMAL_SLOTS,
  TIERS,
  assignSlots,
  baseWidth,
  ghostBox,
  ghostName,
  hash01,
  mulberry32,
  reconcile,
  sceneHeight,
  sceneLabel,
  seedOf,
  slotPosition,
} from './ghost-model.ts'
import type { SceneEntry, SlotPosition } from './ghost-model.ts'

function msOf(instant: string): number {
  const ms = parseInstant(instant)
  if (ms === null) {
    throw new Error(`test: invalid instant ${instant}`)
  }
  return ms
}

// --- Arbitraries ----------------------------------------------------------------

/** Task ids: the domain ids, generated UUID-like ids and any string. */
const arbId: fc.Arbitrary<string> = fc.oneof(
  arbTask.map((task) => task.id),
  fc.uuid(),
  fc.string({ unit: 'binary', maxLength: 40 }),
)

/** Integers as the flame code passes them: small indexes, negatives and 32-bit extremes. */
const arbInt: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -64, max: 64 }),
  fc.integer({ min: -2_147_483_648, max: 2_147_483_647 }),
)

/** now - dueAt for a haunted task, weighted on the unit boundaries. */
const arbOverdueMs: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(1, MINUTE_MS - 1, MINUTE_MS, HOUR_MS - 1, HOUR_MS, DAY_MS - 1, DAY_MS, 3 * DAY_MS),
  fc.integer({ min: 1, max: 30 * DAY_MS }),
)

/** A task that is haunted at now, with now in any supported spelling. */
const arbHauntedTaskAndNow: fc.Arbitrary<[Task, string]> = fc
  .tuple(arbTask, arbOverdueMs)
  .chain(([task, overdueMs]) =>
    fc.tuple(
      fc.constant<Task>({ ...task, completedAt: null }),
      arbSpellingOf(msOf(task.dueAt) + overdueMs),
    ),
  )

// --- 2. Seeded_Random -------------------------------------------------------------

describe('ghost-model properties', () => {
  // Feature: graveyard-ghosts, Property 1: Seeded random is deterministic and in range
  it('seedOf, hash01 and mulberry32 are deterministic and in [0, 1)', () => {
    /** **Validates: Requirements 5.11, 11.2** */
    fc.assert(
      fc.property(arbId, fc.array(arbInt, { maxLength: 5 }), fc.integer({ min: 1, max: 40 }), (id, ints, length) => {
        const seed = seedOf(id)
        expect(seedOf(id)).toBe(seed)
        expect(Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32).toBe(true)

        const value = hash01(seed, ...ints)
        expect(hash01(seed, ...ints)).toBe(value)
        expect(value >= 0 && value < 1).toBe(true)

        const first = mulberry32(seed)
        const second = mulberry32(seedOf(id))
        const a = Array.from({ length }, () => first())
        const b = Array.from({ length }, () => second())
        expect(b).toEqual(a)
        for (const x of a) {
          expect(x >= 0 && x < 1).toBe(true)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // --- 3. Names and exits -----------------------------------------------------------

  // Feature: graveyard-ghosts, Property 5: Accessible names match the card text
  it('ghostName matches the card Status_Text and sceneLabel counts ghosts', () => {
    /** **Validates: Requirements 1.7, 10.1** */
    fc.assert(
      fc.property(arbHauntedTaskAndNow, fc.nat({ max: 1000 }), ([task, now], n) => {
        const overdueMs = msOf(now) - msOf(task.dueAt)
        expect(ghostName(task.title, overdueMs)).toBe(`${task.title}, ${statusLine(task, now).text}`)

        const expected = n === 0 ? 'Graveyard, no ghosts' : n === 1 ? 'Graveyard, 1 ghost' : `Graveyard, ${n} ghosts`
        expect(sceneLabel(n)).toBe(expected)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // --- 4. Slot layout ---------------------------------------------------------------

  // Feature: graveyard-ghosts, Property 2: Slots are stable, distinct and deterministic
  it('assignSlots keeps surviving slots, fills the lowest free slot and is deterministic', () => {
    /** **Validates: Requirements 2.3, 2.4, 11.2** */
    const arbIds = fc.uniqueArray(
      fc.integer({ min: 0, max: 29 }).map((n) => `t${n}`),
      { maxLength: 30 },
    )
    fc.assert(
      fc.property(fc.array(arbIds, { minLength: 1, maxLength: 8 }), (steps) => {
        let prev = new Map<string, number>()
        for (const ids of steps) {
          const busy = ids.length > NORMAL_SLOTS
          const next = assignSlots(prev, ids, busy)

          expect([...next.keys()].sort()).toEqual([...ids].sort())
          expect(new Set(next.values()).size).toBe(ids.length)
          if (!busy) {
            expect([...next.values()].every((s) => s >= 0 && s < NORMAL_SLOTS)).toBe(true)
          }

          // Survivors below 12 (all survivors in Busy_Mode) keep their slot.
          const placedBefore = new Set<number>()
          for (const id of ids) {
            const old = prev.get(id)
            if (old !== undefined) {
              if (old < NORMAL_SLOTS || busy) {
                expect(next.get(id)).toBe(old)
              }
              placedBefore.add(next.get(id) ?? -1)
            }
          }
          // New ids take the lowest free slot, in list order.
          const used = new Set(placedBefore)
          for (const id of ids) {
            if (prev.has(id)) {
              continue
            }
            let lowest = 0
            while (used.has(lowest)) {
              lowest += 1
            }
            expect(next.get(id)).toBe(lowest)
            used.add(lowest)
          }

          expect(assignSlots(new Map(), ids, busy)).toEqual(assignSlots(new Map(), ids, busy))
          prev = next
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: graveyard-ghosts, Property 3: Normal layout keeps faces clear and flames inside
  it('normal layout keeps faces clear of front ghosts and flames inside the scene', () => {
    /** **Validates: Requirements 1.2, 2.5, 2.6** */
    fc.assert(
      fc.property(arbLayout, ({ width, slots, i, j, a, b }) => {
        const height = sceneHeight(width, slots, false)
        const [oneRow, twoRows] = width < 480 ? [240, 300] : [300, 372]
        expect(height === oneRow).toBe(slots.every((s) => s < 6))
        expect(height === oneRow || height === twoRows).toBe(true)
        expect(sceneHeight(width, slots, true)).toBe(twoRows)

        const box = { width, height }
        const ga = place(a, slotPosition(slots[i], 'normal', box), width)
        const gb = place(b, slotPosition(slots[j], 'normal', box), width)

        for (const g of [ga, gb]) {
          for (const f of flameBoxes(g)) {
            expect(f.x0).toBeGreaterThanOrEqual(0)
            expect(f.x1).toBeLessThanOrEqual(width)
            expect(f.y0).toBeGreaterThanOrEqual(0)
            expect(f.y1).toBeLessThanOrEqual(height)
          }
        }
        if (ga.pos.y > gb.pos.y) {
          expect(ga.pos.z).toBeGreaterThan(gb.pos.z)
        }
        if (gb.pos.y > ga.pos.y) {
          expect(gb.pos.z).toBeGreaterThan(ga.pos.z)
        }
        // A ghost drawn in front (equal y: either may be) must not cover the other's face.
        if (ga.pos.y >= gb.pos.y) {
          expectFaceClear(ga, gb)
        }
        if (gb.pos.y >= ga.pos.y) {
          expectFaceClear(gb, ga)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: graveyard-ghosts, Property 4: Reconcile shows one ghost per Ghost plus leaving ghosts
  it('reconcile keeps one live entry per Ghost and the leaving entries', () => {
    /** **Validates: Requirements 2.1, 7.1, 7.2, 7.4** */
    fc.assert(
      fc.property(arbScenes, ([s1, s2, s3]) => {
        const e1 = reconcile([], deriveGhosts(s1.tasks, s1.now), s1.tasks, s1.now, 1)
        const prev = reconcile(e1, deriveGhosts(s2.tasks, s2.now), s2.tasks, s2.now, 2)
        const ghosts = deriveGhosts(s3.tasks, s3.now)
        const next = reconcile(prev, ghosts, s3.tasks, s3.now, 3)

        const live = next.filter((e) => e.leaving === null)
        expect(next.slice(0, live.length)).toEqual(live)
        expect(live.map((e) => [e.taskId, e.kind, e.overdueMs])).toEqual(
          ghosts.map((g) => [g.taskId, g.kind, g.overdueMs]),
        )
        for (const e of live) {
          expect(e.title).toBe(s3.tasks.find((t) => t.id === e.taskId)?.title)
        }

        const ghostIds = new Set(ghosts.map((g) => g.taskId))
        const leavingIds = next.filter((e) => e.leaving !== null).map((e) => e.taskId)
        expect([...leavingIds].sort()).toEqual(prev.map((e) => e.taskId).filter((id) => !ghostIds.has(id)).sort())
        expect(new Set(next.map((e) => e.slot)).size).toBe(next.length)

        const busy = next.length > NORMAL_SLOTS
        const prevById = new Map(prev.map((e): [string, SceneEntry] => [e.taskId, e]))
        for (const e of next) {
          const p = prevById.get(e.taskId)
          if (p === undefined) {
            continue
          }
          if (p.slot < NORMAL_SLOTS || busy) {
            expect(e.slot).toBe(p.slot)
          }
          if (e.leaving !== null && p.leaving !== null) {
            expect(e.leaving).toEqual(p.leaving)
          }
          if (e.leaving !== null && p.leaving === null) {
            const task = s3.tasks.find((t) => t.id === e.taskId)
            const completed =
              task !== undefined && isValidInstant(s3.now) && ['done', 'exorcised'].includes(taskStatus(task, s3.now))
            expect(e.leaving).toEqual({ exit: completed ? 'dissolve' : 'fade', startedAt: 3 })
          }
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: graveyard-ghosts, Property 6: Tier parameters grow with overdue time
  it('tier parameters increase from Wisp to Wraith and boxes keep their sizes', () => {
    /** **Validates: Requirements 3.6, 5.8, 10.4, 11.2** */
    fc.assert(
      fc.property(
        fc.integer({ min: 200, max: 1600 }),
        fc.constantFrom<GhostKind>('wisp', 'phantom', 'wraith'),
        fc.constantFrom('normal' as const, 'busy' as const),
        (width, kind, mode) => {
          const order: readonly GhostKind[] = ['wisp', 'phantom', 'wraith']
          for (let n = 0; n + 1 < order.length; n += 1) {
            const lo = TIERS[order[n]]
            const hi = TIERS[order[n + 1]]
            expect(hi.scale).toBeGreaterThan(lo.scale)
            expect(hi.height).toBeGreaterThan(lo.height)
            expect(hi.speed).toBeGreaterThan(lo.speed)
            expect(hi.pulse).toBeGreaterThan(lo.pulse)
            lo.tongues.forEach((count, layer) => expect(hi.tongues[layer]).toBeGreaterThan(count))
          }

          const g = ghostBox(kind, width, mode)
          const factor = mode === 'busy' ? BUSY_SCALE : 1
          expect(g.bodyWidth).toBeCloseTo(baseWidth(width) * TIERS[kind].scale * factor, 9)
          const min = mode === 'busy' ? 24 : 44
          expect(g.buttonWidth).toBeGreaterThanOrEqual(min)
          expect(g.buttonHeight).toBeGreaterThanOrEqual(min)
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })
})

// --- Property 3 helpers -------------------------------------------------------------

interface GhostDraw {
  readonly kind: GhostKind
  readonly seed: number
  readonly t: number
  /** CSS float offset in px, -3..3. */
  readonly float: number
}

interface Placed extends GhostDraw {
  readonly pos: SlotPosition
  /** Px per figure unit. */
  readonly unit: number
}

const arbDraw: fc.Arbitrary<GhostDraw> = fc.record({
  kind: fc.oneof(
    { arbitrary: fc.constant<GhostKind>('wraith'), weight: 2 },
    { arbitrary: fc.constantFrom<GhostKind>('wisp', 'phantom'), weight: 1 },
  ),
  seed: fc.integer({ min: 0, max: 0xffffffff }),
  t: fc.integer({ min: 0, max: 600_000 }),
  float: fc.oneof(fc.constantFrom(-3, 3), fc.double({ min: -3, max: 3, noNaN: true })),
})

const arbLayout = fc
  .record({
    width: fc.oneof(fc.constantFrom(328, 479, 480), fc.integer({ min: 328, max: 544 })),
    slots: fc.uniqueArray(fc.integer({ min: 0, max: NORMAL_SLOTS - 1 }), { minLength: 2, maxLength: NORMAL_SLOTS }),
  })
  .chain(({ width, slots }) =>
    fc.record({
      width: fc.constant(width),
      slots: fc.constant(slots),
      i: fc.constant(0),
      j: fc.integer({ min: 1, max: slots.length - 1 }),
      a: arbDraw,
      b: arbDraw,
    }),
  )

function place(draw: GhostDraw, pos: SlotPosition, width: number): Placed {
  return { ...draw, pos, unit: ghostBox(draw.kind, width, 'normal').unit }
}

/** Figure point to scene px (y from the top), with the float offset. */
function toPx(g: Placed, q: Point): Point {
  return { x: g.pos.x + (q.x - HEAD.cx) * g.unit, y: g.pos.y + (q.y - HEAD.cy) * g.unit + g.float }
}

/** Scene px point back to the figure units of g. */
function toFigure(g: Placed, q: Point): Point {
  return { x: HEAD.cx + (q.x - g.pos.x) / g.unit, y: HEAD.cy + (q.y - g.pos.y - g.float) / g.unit }
}

function boxToPx(g: Placed, b: Box): Box {
  const p0 = toPx(g, { x: b.x0, y: b.y0 })
  const p1 = toPx(g, { x: b.x1, y: b.y1 })
  return { x0: p0.x, y0: p0.y, x1: p1.x, y1: p1.y }
}

/** Bounding box of a rotated ellipse, scaled by s about the body pivot. */
function ellipseBox(cx: number, cy: number, rx: number, ry: number, angleDeg: number, s: number): Box {
  const rad = (angleDeg * Math.PI) / 180
  const hx = Math.hypot(rx * Math.cos(rad), ry * Math.sin(rad)) * s
  const hy = Math.hypot(rx * Math.sin(rad), ry * Math.cos(rad)) * s
  const x = BODY_PIVOT.x + (cx - BODY_PIVOT.x) * s
  const y = BODY_PIVOT.y + (cy - BODY_PIVOT.y) * s
  return { x0: x - hx, y0: y - hy, x1: x + hx, y1: y + hy }
}

const LAYER_SCALES: readonly [number, number, number] = [1, 0.8, 0.58]
const FRAME_STEPS_MS = [0, 37, 113, 251, 397, 641]

/** Flame ellipse boxes in scene px over a few frames from t on. */
function flameBoxes(g: Placed): Box[] {
  const tier = TIERS[g.kind]
  const out: Box[] = []
  for (const step of FRAME_STEPS_MS) {
    const t = g.t + step
    for (const layer of [0, 1, 2] as const satisfies readonly FlameLayer[]) {
      const s = LAYER_SCALES[layer]
      const pieces: FlameEllipse[] = [layerBedFrame(g.seed, tier, layer, t)]
      for (let n = 0; n < tier.tongues[layer]; n += 1) {
        const frame = tongueFrame(g.seed, tier, layer, n, t)
        pieces.push(frame)
        if (frame.tip !== null) {
          pieces.push(frame.tip)
        }
      }
      for (const e of pieces) {
        out.push(boxToPx(g, ellipseBox(e.x, e.y, e.rx, e.ry, e.angle, s)))
      }
    }
  }
  return out
}

function cubicPoint(a: Point, c1: Point, c2: Point, b: Point, t: number): Point {
  const u = 1 - t
  return {
    x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
    y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
  }
}

/** Rest-pose outline points in figure units. */
const OUTLINE: readonly Point[] = (() => {
  const o = bodyOutline(0)
  const pts: Point[] = []
  let from = o.start
  for (const seg of o.segments) {
    for (let n = 0; n < 96; n += 1) {
      pts.push(cubicPoint(from, seg.c1, seg.c2, seg.to, n / 96))
    }
    from = seg.to
  }
  return pts
})()

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
}

function strictlyInside(q: Point, b: Box): boolean {
  return q.x > b.x0 && q.x < b.x1 && q.y > b.y0 && q.y < b.y1
}

/** Eye and mouth boxes of a ghost's default Expression, in scene px. */
function faceBoxes(g: Placed): Box[] {
  const face = TIERS[g.kind].face
  return [...FACE.eyeBoxes[face], FACE.mouthBoxes[face]].map((b) => boxToPx(g, b))
}

/** The front ghost's body, hands and flames do not cover the back ghost's eyes and mouth. */
function expectFaceClear(front: Placed, back: Placed): void {
  const hands = HANDS.map((h) => boxToPx(front, ellipseBox(h.cx, h.cy, h.rx, h.ry, h.rotate, 1)))
  const flames = flameBoxes(front)
  const outline = OUTLINE.map((q) => toPx(front, q))
  for (const face of faceBoxes(back)) {
    for (const shape of [...hands, ...flames]) {
      expect(overlaps(shape, face)).toBe(false)
    }
    expect(outline.some((q) => strictlyInside(q, face))).toBe(false)
    // A face box wholly inside the body has no outline point in it: sample the box too.
    for (let fx = 0; fx <= 8; fx += 1) {
      for (let fy = 0; fy <= 8; fy += 1) {
        const q = { x: face.x0 + ((face.x1 - face.x0) * fx) / 8, y: face.y0 + ((face.y1 - face.y0) * fy) / 8 }
        const local = toFigure(front, q)
        expect(insideBody(local.x, local.y)).toBe(false)
      }
    }
  }
}

// --- Property 4 helpers -------------------------------------------------------------

interface Scene {
  readonly tasks: readonly Task[]
  readonly now: string
}

type Variant = 'absent' | 'asIs' | 'open'

/** A pool of tasks with unique ids, seen at three moments with tasks added, completed or deleted. */
const arbScenes: fc.Arbitrary<readonly [Scene, Scene, Scene]> = fc
  .uniqueArray(arbTask, { selector: (task) => task.id, maxLength: 16 })
  .chain((pool) => {
    const dueTimes = pool.map((task) => msOf(task.dueAt))
    const arbNowMs: fc.Arbitrary<number> =
      dueTimes.length === 0
        ? arbEpochMs
        : fc.oneof(
            { arbitrary: arbEpochMs, weight: 1 },
            {
              arbitrary: fc
                .tuple(fc.constantFrom(...dueTimes), fc.integer({ min: -3 * DAY_MS, max: 5 * DAY_MS }))
                .map(([due, delta]) => due + delta),
              weight: 4,
            },
          )
    const arbNow: fc.Arbitrary<string> = fc.oneof(
      { arbitrary: arbNowMs.chain(arbSpellingOf), weight: 9 },
      { arbitrary: arbInvalidInstant, weight: 1 },
    )
    const arbScene: fc.Arbitrary<Scene> = fc
      .tuple(
        fc.array(fc.constantFrom<Variant>('absent', 'asIs', 'open', 'open'), {
          minLength: pool.length,
          maxLength: pool.length,
        }),
        arbNow,
      )
      .map(([variants, now]) => ({
        now,
        tasks: pool.flatMap((task, n): Task[] => {
          const v = variants[n]
          return v === 'absent' ? [] : v === 'open' ? [{ ...task, completedAt: null }] : [task]
        }),
      }))
    return fc.tuple(arbScene, arbScene, arbScene)
  })
