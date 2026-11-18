import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS, formatInstant } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import {
  ANGRY_EXTENT,
  BASE_EXTENT,
  HUFF_EXTENT,
  TIERS,
  assignSlots,
  dissolveExpression,
  dissolveStepAt,
  exitDurationMs,
  exitKind,
  figureBounds,
  ghostBox,
  ghostName,
  growOrigin,
  inwardShift,
  reconcile,
  ringCentre,
  scaleAbout,
  sceneHeight,
  sceneLabel,
  sceneMode,
  slotLayout,
  slotPosition,
} from './ghost-model.ts'
import type { SceneBounds, SceneBox, ScenePoint } from './ghost-model.ts'

// A fixed now, written with a +09:00 offset like a Local_Instant.
const OFFSET_MINUTES = 540
const NOW_MS = Date.UTC(2026, 10, 16, 3, 0)
const NOW = formatInstant(NOW_MS, OFFSET_MINUTES)

function taskDue(dueMs: number, completedMs: number | null = null): Task {
  return {
    id: 't1',
    title: 'Essay draft',
    subject: '',
    dueAt: formatInstant(dueMs, OFFSET_MINUTES),
    createdAt: formatInstant(dueMs - DAY_MS, OFFSET_MINUTES),
    completedAt: completedMs === null ? null : formatInstant(completedMs, OFFSET_MINUTES),
  }
}

// --- 1. Tier parameters -------------------------------------------------------

describe('TIERS', () => {
  it('uses the tier scales and gradients of Requirements 3.3 and 3.6', () => {
    expect(TIERS.wisp.scale).toBe(0.6)
    expect(TIERS.phantom.scale).toBe(0.8)
    expect(TIERS.wraith.scale).toBe(1.0)
    expect(TIERS.wisp.main).toEqual(['#B6FFD0', '#6FE8E0', '#3C9CF2'])
    expect(TIERS.wisp.inner).toEqual(['#E2FFE9', '#8FDCFF'])
    expect(TIERS.phantom.main).toEqual(['#B9E4FF', '#9FA6FF', '#6A55E6'])
    expect(TIERS.phantom.inner).toEqual(['#E6F2FF', '#B7B0FF'])
    expect(TIERS.wraith.main).toEqual(['#FFB4E4', '#C084FF', '#5B33C8'])
    expect(TIERS.wraith.inner).toEqual(['#FFE0F4', '#C9A2FF'])
  })

  it('uses the glow, spark, tongue and motion values of the design tier table', () => {
    expect([TIERS.wisp.glow, TIERS.phantom.glow, TIERS.wraith.glow]).toEqual(['#7FF0E0', '#C9B6FF', '#7C5CD6'])
    expect([TIERS.wisp.spark, TIERS.phantom.spark, TIERS.wraith.spark]).toEqual(['#A8F5E0', '#C2C0FF', '#D79BFF'])
    expect(TIERS.wisp.tongues).toEqual([12, 8, 5])
    expect(TIERS.phantom.tongues).toEqual([15, 10, 6])
    expect(TIERS.wraith.tongues).toEqual([18, 13, 7])
    expect([TIERS.wisp.periodS, TIERS.phantom.periodS, TIERS.wraith.periodS]).toEqual([3.4, 3.0, 2.6])
  })

  it('gives each tier its default face (Requirement 4.2)', () => {
    expect(TIERS.wisp.face).toBe('shy')
    expect(TIERS.phantom.face).toBe('pout')
    expect(TIERS.wraith.face).toBe('angry')
  })

  it('makes the Wraith flame about 1.7 times the Wisp flame (Requirement 5.8)', () => {
    expect(TIERS.wraith.height / TIERS.wisp.height).toBeCloseTo(1.7, 1)
  })
})

// --- 3. Names and exits -------------------------------------------------------

describe('exitKind', () => {
  it('dissolves a task completed on time (done)', () => {
    expect(exitKind(taskDue(NOW_MS + HOUR_MS, NOW_MS), NOW)).toBe('dissolve')
  })

  it('dissolves a task completed late (exorcised)', () => {
    expect(exitKind(taskDue(NOW_MS - 2 * DAY_MS, NOW_MS), NOW)).toBe('dissolve')
  })

  it('fades when the task is missing', () => {
    expect(exitKind(undefined, NOW)).toBe('fade')
  })

  it('fades when the task is active again after time moved back', () => {
    expect(exitKind(taskDue(NOW_MS + HOUR_MS), NOW)).toBe('fade')
  })

  it('fades when now is not a valid instant', () => {
    expect(exitKind(taskDue(NOW_MS - HOUR_MS, NOW_MS), 'not-an-instant')).toBe('fade')
  })
})

describe('exit timing and dissolve faces', () => {
  it('fades for 300 ms and dissolves for 1.5, 2.2 and 4.5 s (Requirements 7.2, 7.5, 7.6, 7.11)', () => {
    expect(exitDurationMs('fade', 'wisp')).toBe(300)
    expect(exitDurationMs('fade', 'wraith')).toBe(300)
    expect(exitDurationMs('dissolve', 'wisp')).toBe(1500)
    expect(exitDurationMs('dissolve', 'phantom')).toBe(2200)
    expect(exitDurationMs('dissolve', 'wraith')).toBe(4500)
  })

  it('makes every exit the 300 ms fade under Reduced_Motion (Requirement 9.6)', () => {
    expect(exitDurationMs('dissolve', 'wisp', true)).toBe(300)
    expect(exitDurationMs('dissolve', 'wraith', true)).toBe(300)
    expect(exitDurationMs('fade', 'phantom', true)).toBe(300)
  })

  it('laughs as a Wisp, turns calm at 0.4 s as a Phantom and panics at 1.1 s as a Wraith', () => {
    expect([0, 1499].map((ms) => dissolveExpression('wisp', ms))).toEqual(['happy', 'happy'])
    expect([0, 399, 400, 2199].map((ms) => dissolveExpression('phantom', ms))).toEqual([
      'pout',
      'pout',
      'calm',
      'calm',
    ])
    expect([0, 1099, 1100].map((ms) => dissolveExpression('wraith', ms))).toEqual(['angry', 'angry', 'panic'])
  })

  it('gives the time of the last face change reached', () => {
    expect(dissolveStepAt('wisp', 1200)).toBe(0)
    expect(dissolveStepAt('phantom', 399)).toBe(0)
    expect(dissolveStepAt('phantom', 1200)).toBe(400)
    expect(dissolveStepAt('wraith', 2900)).toBe(1100)
  })
})

describe('sceneLabel', () => {
  it('names 0, 1 and 2 ghosts', () => {
    expect(sceneLabel(0)).toBe('Graveyard, no ghosts')
    expect(sceneLabel(1)).toBe('Graveyard, 1 ghost')
    expect(sceneLabel(2)).toBe('Graveyard, 2 ghosts')
  })
})

describe('ghostName', () => {
  it('joins the title and the overdue words', () => {
    expect(ghostName('Essay draft', 4 * DAY_MS + HOUR_MS)).toBe('Essay draft, 4 days overdue')
    expect(ghostName('Lab report', 1)).toBe('Lab report, 1 minute overdue')
  })
})

// --- 4. Slot layout -------------------------------------------------------------

function idsOf(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `t${i}`)
}

describe('slotPosition', () => {
  it('places the 12 normal slots of a 328 px scene (D18)', () => {
    // [x, bottom] of the head centre for slots 0..11; columns 50.45 px apart,
    // odd columns 4 px lower, row 1 116k = 123.73 px higher.
    const expected: readonly (readonly [number, number])[] = [
      [187.63, 66.4],
      [86.72, 66.4],
      [288.53, 66.4],
      [137.17, 70.4],
      [238.08, 70.4],
      [36.27, 70.4],
      [187.63, 190.13],
      [86.72, 190.13],
      [288.53, 190.13],
      [137.17, 194.13],
      [238.08, 194.13],
      [36.27, 194.13],
    ]
    const box = { width: 328, height: 300 }
    expected.forEach(([x, bottom], slot) => {
      const pos = slotPosition(slot, 'normal', box)
      expect(pos.x).toBeCloseTo(x, 2)
      expect(pos.bottom).toBeCloseTo(bottom, 2)
      expect(pos.y).toBeCloseTo(300 - bottom, 2)
      expect(pos.z).toBe(Math.round(300 - bottom))
    })
  })

  it('packs Busy_Mode slots into the two-row height', () => {
    const box = { width: 328, height: 300 }
    for (let slot = 0; slot < 30; slot += 1) {
      const pos = slotPosition(slot, 'busy', box)
      expect(pos.x).toBeGreaterThan(0)
      expect(pos.x).toBeLessThan(328)
      expect(pos.bottom).toBeGreaterThan(0)
      expect(pos.bottom).toBeLessThan(300)
    }
  })
})

describe('sceneHeight', () => {
  it('is 240 px with 6 ghosts and 300 px with 7 at 328 px (D30)', () => {
    expect(sceneHeight(328, assignSlots(new Map(), idsOf(6), false).values(), false)).toBe(240)
    expect(sceneHeight(328, assignSlots(new Map(), idsOf(7), false).values(), false)).toBe(300)
  })

  it('is 300 px and 372 px at 480 px and above', () => {
    expect(sceneHeight(480, [0, 5], false)).toBe(300)
    expect(sceneHeight(480, [0, 6], false)).toBe(372)
    expect(sceneHeight(544, [0], true)).toBe(372)
  })
})

describe('scene modes', () => {
  it('turns busy above 12 entries and reduced under Reduced_Motion, which wins (Requirements 9.1, 9.4)', () => {
    expect([0, 12, 13, 30].map((n) => slotLayout(n))).toEqual(['normal', 'normal', 'busy', 'busy'])
    expect([0, 12, 13].map((n) => sceneMode(n, false))).toEqual(['full', 'full', 'busy'])
    expect([0, 12, 13].map((n) => sceneMode(n, true))).toEqual(['reduced', 'reduced', 'reduced'])
  })
})

describe('ghostBox', () => {
  it('sizes a Wisp at 328 px in normal and busy layout', () => {
    const normal = ghostBox('wisp', 328, 'normal')
    expect(normal.bodyWidth).toBeCloseTo(38.4, 6)
    expect(normal.buttonWidth).toBeCloseTo(50.4, 6)
    const busy = ghostBox('wisp', 328, 'busy')
    expect(busy.bodyWidth).toBeCloseTo(26.88, 6)
    expect(busy.buttonWidth).toBeGreaterThanOrEqual(24)
  })
})

describe('assignSlots', () => {
  it('keeps surviving slots and fills the lowest free slot', () => {
    const first = assignSlots(new Map(), ['a', 'b', 'c'], false)
    expect([...first]).toEqual([['a', 0], ['b', 1], ['c', 2]])
    const second = assignSlots(first, ['c', 'd', 'a'], false)
    expect([...second].sort()).toEqual([['a', 0], ['c', 2], ['d', 1]])
  })

  it('moves slots of 12 and above below 12 when Busy_Mode ends (D19)', () => {
    const busy = assignSlots(new Map(), idsOf(14), true)
    expect(busy.get('t13')).toBe(13)
    const calm = assignSlots(busy, ['t0', 't13', 't2'], false)
    expect(calm.get('t0')).toBe(0)
    expect(calm.get('t2')).toBe(2)
    expect(calm.get('t13')).toBe(1)
  })
})

// --- 5. Reconcile ---------------------------------------------------------------

describe('reconcile', () => {
  const open: Task = { ...taskDue(NOW_MS - 2 * DAY_MS), id: 'a' }
  const other: Task = { ...taskDue(NOW_MS - HOUR_MS), id: 'b', title: 'Lab report' }
  const ghostA = { taskId: 'a', kind: 'phantom', overdueMs: 2 * DAY_MS } as const
  const ghostB = { taskId: 'b', kind: 'wisp', overdueMs: HOUR_MS } as const

  it('turns a completed ghost into a dissolving Leaving_Ghost in its slot', () => {
    const live = reconcile([], [ghostA, ghostB], [open, other], NOW, 0)
    expect(live.map((e) => [e.taskId, e.slot, e.leaving])).toEqual([
      ['a', 0, null],
      ['b', 1, null],
    ])
    const done: Task = { ...open, completedAt: NOW }
    const next = reconcile(live, [ghostB], [done, other], NOW, 500)
    expect(next.map((e) => e.taskId)).toEqual(['b', 'a'])
    expect(next[1]).toEqual({
      taskId: 'a',
      slot: 0,
      kind: 'phantom',
      title: 'Essay draft',
      overdueMs: 2 * DAY_MS,
      leaving: { exit: 'dissolve', startedAt: 500 },
    })
  })

  it('fades a deleted ghost and brings a haunted-again ghost back live', () => {
    const live = reconcile([], [ghostA], [open], NOW, 0)
    const gone = reconcile(live, [], [], NOW, 100)
    expect(gone[0].leaving).toEqual({ exit: 'fade', startedAt: 100 })
    const back = reconcile(gone, [ghostA], [open], NOW, 200)
    expect(back).toEqual([{ ...live[0] }])
  })
})

// --- 6. Easter egg fit ----------------------------------------------------------

/** `bounds` scaled by (fx, fy) about `origin`. */
function scaled(bounds: SceneBounds, origin: ScenePoint, fx: number, fy: number): SceneBounds {
  return {
    x0: origin.x + fx * (bounds.x0 - origin.x),
    x1: origin.x + fx * (bounds.x1 - origin.x),
    y0: origin.y + fy * (bounds.y0 - origin.y),
    y1: origin.y + fy * (bounds.y1 - origin.y),
  }
}

function expectInside(bounds: SceneBounds, scene: SceneBox, margin: number): void {
  const slack = 1e-9
  expect(bounds.x0).toBeGreaterThanOrEqual(margin - slack)
  expect(bounds.y0).toBeGreaterThanOrEqual(margin - slack)
  expect(bounds.x1).toBeLessThanOrEqual(scene.width - margin + slack)
  expect(bounds.y1).toBeLessThanOrEqual(scene.height - margin + slack)
}

const FLOAT_PX = 3
const KINDS = ['wisp', 'phantom', 'wraith'] as const

interface EggCase {
  readonly scene: SceneBox
  readonly head: ScenePoint
  readonly unit: number
  readonly kind: (typeof KINDS)[number]
}

/** Every slot of a one-row and a two-row scene at the phone and the wide Base_Width. */
function eggCases(): EggCase[] {
  const cases: EggCase[] = []
  for (const width of [328, 544]) {
    for (const rows of [1, 2]) {
      const height = sceneHeight(width, rows === 1 ? [0] : [0, 6], false)
      const scene = { width, height }
      for (let slot = 0; slot < rows * 6; slot += 1) {
        const pos = slotPosition(slot, 'normal', scene)
        for (const kind of KINDS) {
          cases.push({ scene, head: { x: pos.x, y: pos.y }, unit: ghostBox(kind, width, 'normal').unit, kind })
        }
      }
    }
  }
  return cases
}

describe('easter egg fit (task 11.1 note E1)', () => {
  it('grows the angry ghost about an origin that keeps it and its anger mark inside the scene', () => {
    for (const { scene, head, unit } of eggCases()) {
      const bounds = figureBounds(head, unit, ANGRY_EXTENT, FLOAT_PX)
      const origin = growOrigin(bounds, head, { x: 1.2, y: 1.2 }, scene, 2)
      // The pop peak keeps the 2 px margin; the 1.15 hold lies between it and the rest pose.
      expectInside(scaled(bounds, origin, 1.2, 1.2), scene, 2)
      expectInside(scaled(bounds, origin, 1.15, 1.15), scene, 0)
    }
  })

  it('keeps the head centre as the origin where the angry ghost fits', () => {
    const scene = { width: 328, height: 240 }
    const pos = slotPosition(0, 'normal', scene)
    const head = { x: pos.x, y: pos.y }
    const bounds = figureBounds(head, ghostBox('phantom', 328, 'normal').unit, ANGRY_EXTENT, FLOAT_PX)
    expect(growOrigin(bounds, head, { x: 1.2, y: 1.2 }, scene, 2)).toEqual(head)
  })

  it('moves the rightmost Wraith about 8 px inwards and keeps its anger mark box 1 px inside at 328 px', () => {
    const scene = { width: 328, height: 240 }
    const pos = slotPosition(2, 'normal', scene)
    const head = { x: pos.x, y: pos.y }
    const bounds = figureBounds(head, ghostBox('wraith', 328, 'normal').unit, ANGRY_EXTENT, FLOAT_PX)
    const origin = growOrigin(bounds, head, { x: 1.2, y: 1.2 }, scene, 2)
    // The box reaches 0.7 units past the drawn mark, so the mark itself is about 2 px inside.
    expect(scaleAbout({ x: bounds.x1, y: head.y }, origin, 1.15).x).toBeLessThanOrEqual(328 - 1)
    const shift = scaleAbout(head, origin, 1.15).x - head.x
    expect(shift).toBeLessThan(-5)
    expect(shift).toBeGreaterThan(-10)
  })

  it('squashes the jelly about an origin that keeps the widest and tallest frames inside the scene', () => {
    for (const { scene, head, unit } of eggCases()) {
      const bounds = figureBounds(head, unit, BASE_EXTENT, FLOAT_PX)
      const pivot = { x: head.x - 2 * unit, y: head.y + 22 * unit }
      const origin = growOrigin(bounds, pivot, { x: 1.18, y: 1.14 }, scene, 0)
      expectInside(scaled(bounds, origin, 1.18, 1.14), scene, 0)
    }
  })

  it('shifts the wobbling huff ghost so its steam puffs stay inside, and not at all in the middle', () => {
    for (const { scene, head, unit } of eggCases()) {
      const bounds = figureBounds(head, unit, HUFF_EXTENT, FLOAT_PX)
      const dx = inwardShift(bounds, scene, 2)
      expect(bounds.x0 + dx).toBeGreaterThanOrEqual(2 - 1e-9)
      expect(bounds.x1 + dx).toBeLessThanOrEqual(scene.width - 2 + 1e-9)
    }
    const scene = { width: 328, height: 240 }
    const pos = slotPosition(0, 'normal', scene)
    const bounds = figureBounds({ x: pos.x, y: pos.y }, ghostBox('wraith', 328, 'normal').unit, HUFF_EXTENT, FLOAT_PX)
    expect(inwardShift(bounds, scene, 2)).toBe(0)
  })

  it('centres the 40 px blob ring on the ghost where it fits and inside the scene everywhere', () => {
    for (const { scene, head, kind } of eggCases()) {
      const reach = 40 + 3 + 3 * TIERS[kind].scale
      const c = ringCentre(head, reach, scene, 2, FLOAT_PX)
      expectInside({ x0: c.x - reach, x1: c.x + reach, y0: c.y - reach - FLOAT_PX, y1: c.y + reach + FLOAT_PX }, scene, 2)
    }
    const scene = { width: 328, height: 240 }
    const pos = slotPosition(0, 'normal', scene)
    expect(ringCentre({ x: pos.x, y: pos.y }, 46, scene, 2, FLOAT_PX)).toEqual({ x: pos.x, y: pos.y })
  })
})
