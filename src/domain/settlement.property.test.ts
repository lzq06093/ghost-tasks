// Property tests for Soul Energy settlement (Properties 4, 5 and 9).
//
// The helpers at the top generate instants relative to a state's
// energyUpdatedAt, so every settlement property can draw a `now` that is
// earlier than, equal to or later than the start of the settlement range.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  DAY_MS,
  GHOST_DECAY_PER_MARK,
  HISTORY_LIMIT,
  HOUR_MS,
  MAX_SOUL_ENERGY,
  MIN_SOUL_ENERGY,
} from './constants.ts'
import { ceilDiv } from './calendar.ts'
import { formatInstant, instantToMs, localDate, parseInstant } from './instant.ts'
import { settleEnergy } from './settlement.ts'
import type { AppState, DayRecord, Task } from './types.ts'
import {
  NUM_RUNS,
  arbInvalidInstant,
  arbReachable,
  arbSpellingOf,
  arbTask,
} from './test-arbitraries.ts'

/** Largest generated distance from energyUpdatedAt: 30 days. */
const MAX_DISTANCE_MS = 30 * DAY_MS

/**
 * Non-negative durations that are aware of 24-Hour_Marks: 0, exact multiples
 * of 24 h, multiples of 24 h plus or minus 1 ms, short spans up to 2 h and
 * anything up to 30 days.
 */
const arbDurationMs: fc.Arbitrary<number> = fc.oneof(
  { arbitrary: fc.constant(0), weight: 1 },
  { arbitrary: fc.integer({ min: 1, max: 30 }).map((k) => k * DAY_MS), weight: 2 },
  {
    arbitrary: fc
      .tuple(fc.integer({ min: 1, max: 30 }), fc.constantFrom(-1, 1))
      .map(([k, sign]) => k * DAY_MS + sign),
    weight: 2,
  },
  { arbitrary: fc.integer({ min: 1, max: 2 * HOUR_MS }), weight: 1 },
  { arbitrary: fc.integer({ min: 1, max: MAX_DISTANCE_MS }), weight: 2 },
)

/** Positive durations, same distribution as arbDurationMs without 0. */
const arbPositiveDurationMs: fc.Arbitrary<number> = arbDurationMs.filter((ms) => ms > 0)

/** Where a generated `now` lies relative to energyUpdatedAt. */
type NowKind = 'earlier' | 'equal' | 'later' | 'invalid'

interface RelativeNow {
  readonly kind: NowKind
  readonly now: string
}

/**
 * A `now` relative to the moment `fromMs` (the energyUpdatedAt of a state):
 * earlier by 1 ms to 30 days, the same moment in any spelling, later by
 * 1 ms to 30 days, or an invalid string.
 */
function arbNowRelativeTo(fromMs: number): fc.Arbitrary<RelativeNow> {
  const spelled = (kind: NowKind, ms: number): fc.Arbitrary<RelativeNow> =>
    arbSpellingOf(ms).map((now): RelativeNow => ({ kind, now }))
  return fc.oneof(
    arbPositiveDurationMs.chain((d) => spelled('earlier', fromMs - d)),
    spelled('equal', fromMs),
    arbPositiveDurationMs.chain((d) => spelled('later', fromMs + d)),
    arbInvalidInstant.map((now): RelativeNow => ({ kind: 'invalid', now })),
  )
}

/**
 * A moment at, or 1 ms either side of, a 24-Hour_Mark (or the due time,
 * k = 0) of one of the state's tasks, at or after `fromMs`, skipping up to
 * 10 further marks. Returns the non-negative distance from `fromMs` to that
 * moment, so a split point can land exactly on a task's mark.
 */
function arbDistanceToTaskMark(state: AppState, fromMs: number): fc.Arbitrary<number> {
  if (state.tasks.length === 0) {
    return arbDurationMs
  }
  return fc
    .record({
      index: fc.nat({ max: state.tasks.length - 1 }),
      extraMarks: fc.nat({ max: 10 }),
      delta: fc.constantFrom(-1, 0, 1),
    })
    .map(({ index, extraMarks, delta }) => {
      const dueMs = instantToMs(state.tasks[index].dueAt)
      // First k >= 0 whose mark lies at or after fromMs.
      const kFirst = Math.max(0, ceilDiv(fromMs - dueMs, DAY_MS))
      const markMs = dueMs + (kFirst + extraMarks) * DAY_MS + delta
      return Math.max(0, markMs - fromMs)
    })
}

/**
 * Split durations (a, b) for Property 5: either both from the mark-aware
 * generic distribution, or with t1 and/or t2 placed at, or 1 ms either side
 * of, a task's 24-Hour_Mark.
 */
function arbSplitDurations(
  state: AppState,
  fromMs: number,
): fc.Arbitrary<{ readonly a: number; readonly b: number }> {
  const generic = fc.record({ a: arbDurationMs, b: arbDurationMs })
  const t1AtMark = fc.record({ a: arbDistanceToTaskMark(state, fromMs), b: arbDurationMs })
  const bothAtMarks = arbDistanceToTaskMark(state, fromMs).chain((a) =>
    arbDistanceToTaskMark(state, fromMs + a).map((b) => ({ a, b })),
  )
  const t2AtMark = arbDurationMs.chain((a) =>
    arbDistanceToTaskMark(state, fromMs + a).map((b) => ({ a, b })),
  )
  return fc.oneof(generic, t1AtMark, t2AtMark, bothAtMarks)
}

/**
 * Signed offset of an extra task's due time from energyUpdatedAt: anything
 * within 5 days either side, or exactly k days (k in -5..5) plus or minus
 * 1 ms, so due times and 24-Hour_Marks land on the range start and close to
 * it on both sides.
 */
const arbDueOffsetMs: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -5 * DAY_MS, max: 5 * DAY_MS }),
  fc
    .tuple(fc.integer({ min: -5, max: 5 }), fc.constantFrom(-1, 0, 1))
    .map(([k, delta]) => k * DAY_MS + delta),
)

/**
 * `task` moved in time so that its due time is `fromMs + dueOffsetMs`.
 * createdAt and completedAt move by the same amount, so the task keeps the
 * generator's createdAt-to-dueAt and dueAt-to-completedAt distances. Every
 * moved instant is spelled again with arbSpellingOf.
 */
function arbTaskMovedNear(task: Task, fromMs: number, dueOffsetMs: number): fc.Arbitrary<Task> {
  const shiftMs = fromMs + dueOffsetMs - instantToMs(task.dueAt)
  const moved = (instant: string): number => instantToMs(instant) + shiftMs
  return fc
    .record({
      dueAt: arbSpellingOf(moved(task.dueAt)),
      createdAt: arbSpellingOf(moved(task.createdAt)),
      completedAt:
        task.completedAt === null
          ? fc.constant<string | null>(null)
          : arbSpellingOf(moved(task.completedAt)).map((s): string | null => s),
    })
    .map(({ dueAt, createdAt, completedAt }): Task => ({ ...task, dueAt, createdAt, completedAt }))
}

/**
 * Up to 10 extra tasks with unique ids and due times near `fromMs`. arbTask
 * ids are `task-<n>`, so they never collide with the reachable state's ids
 * (`t0`..`t7`).
 */
function arbExtraTasksNear(fromMs: number): fc.Arbitrary<Task[]> {
  return fc
    .uniqueArray(fc.tuple(arbTask, arbDueOffsetMs), {
      maxLength: 10,
      selector: ([task]) => task.id,
    })
    .chain((pairs) =>
      fc.tuple(...pairs.map(([task, dueOffsetMs]) => arbTaskMovedNear(task, fromMs, dueOffsetMs))),
    )
}

/**
 * Brute-force model of settleEnergy (Property 9). It walks every
 * 24-Hour_Mark dueMs + k * DAY_MS (k = 1, 2, ...) below `now` one by one,
 * applies -GHOST_DECAY_PER_MARK with a clamp after each charged mark, counts
 * new ghosts per localDate(dueAt), merges them into a copy of the history,
 * keeps the HISTORY_LIMIT most recent dates and sets energyUpdatedAt = now.
 * Returns `state` itself when `now` is invalid or not later than
 * energyUpdatedAt.
 */
function naiveSettle(state: AppState, now: string): AppState {
  const toMs = parseInstant(now)
  if (toMs === null) {
    return state
  }
  const fromMs = instantToMs(state.energyUpdatedAt)
  if (toMs <= fromMs) {
    return state
  }

  let energy = state.soulEnergy
  const ghostsByDate = new Map<string, number>()
  for (const task of state.tasks) {
    const dueMs = instantToMs(task.dueAt)
    const doneMs = task.completedAt === null ? Infinity : instantToMs(task.completedAt)

    for (let k = 1; dueMs + k * DAY_MS < toMs; k += 1) {
      const markMs = dueMs + k * DAY_MS
      if (markMs >= fromMs && doneMs > markMs) {
        energy = Math.min(MAX_SOUL_ENERGY, Math.max(MIN_SOUL_ENERGY, energy - GHOST_DECAY_PER_MARK))
      }
    }

    if (fromMs <= dueMs && dueMs < toMs && doneMs > dueMs) {
      const date = localDate(task.dueAt)
      ghostsByDate.set(date, (ghostsByDate.get(date) ?? 0) + 1)
    }
  }

  const byDate = new Map<string, DayRecord>()
  for (const record of state.history) {
    byDate.set(record.date, record)
  }
  for (const [date, count] of ghostsByDate) {
    const record = byDate.get(date) ?? { date, onTime: 0, late: 0, newGhosts: 0 }
    byDate.set(date, { ...record, newGhosts: record.newGhosts + count })
  }
  const history = [...byDate.values()]
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
    .slice(-HISTORY_LIMIT)

  return { ...state, soulEnergy: energy, history, energyUpdatedAt: now }
}

describe('settleEnergy (property)', () => {
  // Feature: domain-core, Property 4: Settlement is idempotent
  // **Validates: Requirements 8.1, 8.5, 13.1**
  it('settling twice with the same now equals settling once', () => {
    const arbCase = arbReachable.chain((reachable) =>
      fc.record({
        state: fc.constant(reachable.state),
        relative: arbNowRelativeTo(instantToMs(reachable.state.energyUpdatedAt)),
      }),
    )

    fc.assert(
      fc.property(arbCase, ({ state, relative }) => {
        const { kind, now } = relative
        const once = settleEnergy(state, now)
        const twice = settleEnergy(once, now)

        // Requirement 8.5: idempotent.
        expect(twice).toStrictEqual(once)

        if (kind === 'later') {
          // A later `now` settles and moves energyUpdatedAt to `now`; the
          // second call then sees a `now` that is not later (8.1).
          expect(once).not.toBe(state)
          expect(once.energyUpdatedAt).toBe(now)
          expect(twice).toBe(once)
        } else {
          // Requirement 8.1 (and 2.3 for invalid): same reference, no change.
          expect(once).toBe(state)
          expect(twice).toBe(state)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 5: Settlement is splittable
  // **Validates: Requirements 8.2, 8.3, 8.4, 8.6, 9.3, 11.2, 13.1**
  it('settling up to t1 and then t2 equals settling up to t2 at once', () => {
    const arbCase = arbReachable.chain((reachable) => {
      const fromMs = instantToMs(reachable.state.energyUpdatedAt)
      return fc.record({
        state: fc.constant(reachable.state),
        offsetMinutes: fc.constant(reachable.offsetMinutes),
        fromMs: fc.constant(fromMs),
        durations: arbSplitDurations(reachable.state, fromMs),
      })
    })

    fc.assert(
      fc.property(arbCase, ({ state, offsetMinutes, fromMs, durations }) => {
        const { a, b } = durations
        const t1 = formatInstant(fromMs + a, offsetMinutes)
        const t2 = formatInstant(fromMs + a + b, offsetMinutes)

        const split = settleEnergy(settleEnergy(state, t1), t2)
        const once = settleEnergy(state, t2)

        expect(split.schemaVersion).toBe(once.schemaVersion)
        expect(split.tasks).toStrictEqual(once.tasks)
        expect(split.history).toStrictEqual(once.history)
        expect(split.soulEnergy).toBe(once.soulEnergy)
        // Requirement 8.6 compares energyUpdatedAt as a moment.
        expect(parseInstant(split.energyUpdatedAt)).toBe(parseInstant(once.energyUpdatedAt))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 9: Closed-form settlement matches a naive model
  // **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 11.2**
  it('closed-form settlement matches a mark-by-mark model', () => {
    const arbCase = arbReachable.chain((reachable) => {
      const fromMs = instantToMs(reachable.state.energyUpdatedAt)
      return fc.record({
        state: arbExtraTasksNear(fromMs).map(
          (extras): AppState => ({
            ...reachable.state,
            tasks: [...reachable.state.tasks, ...extras],
          }),
        ),
        relative: arbNowRelativeTo(fromMs),
      })
    })

    fc.assert(
      fc.property(arbCase, ({ state, relative }) => {
        const { kind, now } = relative
        const actual = settleEnergy(state, now)
        const expected = naiveSettle(state, now)

        if (kind === 'later') {
          expect(actual).not.toBe(state)
          // Settlement never changes tasks; they pass through by reference.
          expect(actual.tasks).toBe(state.tasks)
          expect(actual).toStrictEqual(expected)
        } else {
          // Requirement 8.1 (and 2.3 for invalid): same reference.
          expect(expected).toBe(state)
          expect(actual).toBe(state)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
