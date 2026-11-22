import * as fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import { DAY_MS, formatInstant } from '../domain/index.ts'
import type { DayRecord, Task } from '../domain/index.ts'
import {
  NUM_RUNS,
  arbEpochMs,
  arbInvalidInstant,
  arbOffsetMinutes,
} from '../domain/test-arbitraries.ts'
import { fogLevel, showFogHint } from './fog-level.ts'
import type { FogLevel } from './fog-level.ts'

/**
 * A generated task together with the epoch milliseconds it was built from, so
 * the model counts on numbers and never parses or derives a status itself.
 */
interface GeneratedTask {
  readonly task: Task
  readonly dueMs: number
}

/** Due-time deltas from now: the 0 and 24 h boundaries and 1 ms either side, or anything in +-3 days. */
const arbDueDelta: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(-1, 0, 1, DAY_MS - 1, DAY_MS, DAY_MS + 1),
  fc.integer({ min: -3 * DAY_MS, max: 3 * DAY_MS }),
)

/** Builds one Task whose instants are written with `offset`. createdAt is 4 days before now, so before any dueAt. */
function buildTask(
  index: number,
  nowMs: number,
  delta: number,
  offset: number,
  completionDelta: number | null,
): GeneratedTask {
  const dueMs = nowMs + delta
  return {
    task: {
      id: `fog-${String(index)}`,
      title: 'Read chapter 4',
      subject: '',
      dueAt: formatInstant(dueMs, offset),
      createdAt: formatInstant(nowMs - 4 * DAY_MS, offset),
      completedAt: completionDelta === null ? null : formatInstant(nowMs + completionDelta, offset),
    },
    dueMs,
  }
}

/** Raw draw for one task of the design's generator: completedAt null in three cases out of four. */
const arbTaskDraw = fc.record({
  delta: arbDueDelta,
  offset: arbOffsetMinutes,
  completionDelta: fc.option(fc.integer({ min: -3 * DAY_MS, max: 3 * DAY_MS }), {
    nil: null,
    freq: 4,
  }),
})

/** Lists of 0 to 12 tasks around `nowMs`. */
function arbTasksAround(nowMs: number): fc.Arbitrary<GeneratedTask[]> {
  return fc
    .array(arbTaskDraw, { maxLength: 12 })
    .map((draws) =>
      draws.map((d, i) => buildTask(i, nowMs, d.delta, d.offset, d.completionDelta)),
    )
}

/** A valid `now`, its epoch milliseconds and a task list around it. */
const arbValidScene = fc
  .tuple(arbEpochMs, arbOffsetMinutes)
  .chain(([nowMs, nowOffset]) =>
    arbTasksAround(nowMs).map((tasks) => ({
      nowMs,
      now: formatInstant(nowMs, nowOffset),
      tasks,
    })),
  )

/** Plain model: count unfinished tasks due from now to 24 h after now, then cap at 3. */
function modelFogLevel(tasks: readonly GeneratedTask[], nowMs: number): number {
  let n = 0
  for (const t of tasks) {
    if (t.task.completedAt === null && t.dueMs >= nowMs && t.dueMs - nowMs <= DAY_MS) {
      n += 1
    }
  }
  return Math.min(3, n)
}

/** The extra task of Property 3: completed, overdue or far, never upcoming. */
type ExtraKind = 'completed' | 'overdue' | 'far'

const arbExtraDraw = fc.oneof(
  fc.record({
    kind: fc.constant<ExtraKind>('completed'),
    delta: arbDueDelta,
    offset: arbOffsetMinutes,
    completionDelta: fc
      .integer({ min: -3 * DAY_MS, max: 3 * DAY_MS })
      .map((d): number | null => d),
  }),
  fc.record({
    kind: fc.constant<ExtraKind>('overdue'),
    delta: fc.integer({ min: -3 * DAY_MS, max: -1 }),
    offset: arbOffsetMinutes,
    completionDelta: fc.constant<number | null>(null),
  }),
  fc.record({
    kind: fc.constant<ExtraKind>('far'),
    delta: fc.integer({ min: DAY_MS + 1, max: 3 * DAY_MS }),
    offset: arbOffsetMinutes,
    completionDelta: fc.constant<number | null>(null),
  }),
)

/** A history record of Property 5: only newGhosts above 0, only late above 0, or both 0. */
type HintRecord = Pick<DayRecord, 'newGhosts' | 'late'>

const arbHintRecord: fc.Arbitrary<HintRecord> = fc.oneof(
  fc.integer({ min: 1, max: 5 }).map((newGhosts): HintRecord => ({ newGhosts, late: 0 })),
  fc.integer({ min: 1, max: 5 }).map((late): HintRecord => ({ newGhosts: 0, late })),
  fc.constant<HintRecord>({ newGhosts: 0, late: 0 }),
)

/** Plain model of the Fog_Hint_Conditions, one condition at a time. */
function modelShowFogHint(level: number, ghostCount: number, history: readonly HintRecord[]): boolean {
  const fogPresent = level > 0
  if (!fogPresent) return false
  const noGhost = ghostCount === 0
  if (!noGhost) return false
  let cleanHistory = true
  for (const record of history) {
    if (record.newGhosts > 0) cleanHistory = false
    if (record.late > 0) cleanHistory = false
  }
  return cleanHistory
}

describe('fog-level properties', () => {
  // Feature: visual-polish, Property 1: Fog_Level stays from 0 to 3
  it('fogLevel is 0, 1, 2 or 3 for any tasks and any now, valid or not', () => {
    /** **Validates: Requirements 5.1, 9.2** */
    const arbScene = arbEpochMs.chain((nowMs) =>
      fc.record({
        tasks: arbTasksAround(nowMs),
        now: fc.oneof(
          {
            arbitrary: arbOffsetMinutes.map((offset) => formatInstant(nowMs, offset)),
            weight: 4,
          },
          { arbitrary: arbInvalidInstant, weight: 1 },
        ),
      }),
    )
    fc.assert(
      fc.property(arbScene, ({ tasks, now }) => {
        const level = fogLevel(
          tasks.map((t) => t.task),
          now,
        )
        expect([0, 1, 2, 3]).toContain(level)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: visual-polish, Property 2: Fog_Level counts the Upcoming_Tasks
  it('fogLevel equals min(3, n) for n counted on epoch milliseconds', () => {
    /** **Validates: Requirements 5.1, 9.2** */
    fc.assert(
      fc.property(arbValidScene, ({ nowMs, now, tasks }) => {
        expect(
          fogLevel(
            tasks.map((t) => t.task),
            now,
          ),
        ).toBe(modelFogLevel(tasks, nowMs))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: visual-polish, Property 3: Tasks that are not upcoming leave the Fog as it is
  it('inserting a completed, overdue or far task anywhere leaves fogLevel unchanged', () => {
    /** **Validates: Requirements 5.1, 9.2** */
    const arbCase = arbValidScene.chain((scene) =>
      fc.record({
        extra: arbExtraDraw.map((d) =>
          buildTask(scene.tasks.length, scene.nowMs, d.delta, d.offset, d.completionDelta),
        ),
        index: fc.integer({ min: 0, max: scene.tasks.length }),
      }).map(({ extra, index }) => ({ ...scene, extra, index })),
    )
    fc.assert(
      fc.property(arbCase, ({ now, tasks, extra, index }) => {
        const before = tasks.map((t) => t.task)
        const after = [...before.slice(0, index), extra.task, ...before.slice(index)]
        expect(after).toHaveLength(before.length + 1)
        expect(fogLevel(after, now)).toBe(fogLevel(before, now))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: visual-polish, Property 5: The Fog_Hint shows exactly when its three conditions hold
  it('showFogHint is true exactly when level > 0, no ghost and no record with newGhosts or late', () => {
    /** **Validates: Requirements 5.10, 5.11, 5.12, 9.2** */
    fc.assert(
      fc.property(
        fc.constantFrom<FogLevel>(0, 1, 2, 3),
        fc.integer({ min: 0, max: 3 }),
        fc.array(arbHintRecord, { maxLength: 6 }),
        (level, ghostCount, history) => {
          expect(showFogHint(level, ghostCount, history)).toBe(
            modelShowFogHint(level, ghostCount, history),
          )
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })
})
