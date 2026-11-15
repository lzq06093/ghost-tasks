// Property tests for derived task status and ghosts.
//
// The oracles below compute moments with parseInstant (whose exactness is
// covered by Property 14 in instant.property.test.ts) and classify ghost
// tiers from the hour thresholds of Requirement 7 directly, without calling
// ghostKind.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { formatInstant, parseInstant } from './instant.ts'
import { deriveGhosts, taskStatus } from './status.ts'
import { completeTask } from './tasks.ts'
import {
  NUM_RUNS,
  arbEpochMs,
  arbInstant,
  arbOffsetMinutes,
  arbReachable,
  arbSpellingOf,
  arbTask,
} from './test-arbitraries.ts'
import type { Ghost, GhostKind, Task, TaskStatus } from './types.ts'

// ---------------------------------------------------------------------------
// Oracles and local generators
// ---------------------------------------------------------------------------

const ORACLE_HOUR_MS = 60 * 60 * 1000
const ORACLE_PHANTOM_MS = 24 * ORACLE_HOUR_MS
const ORACLE_WRAITH_MS = 72 * ORACLE_HOUR_MS

/** Epoch ms of an instant that the generators guarantee is valid. */
function msOf(instant: string): number {
  const ms = parseInstant(instant)
  if (ms === null) {
    throw new Error('test setup: generated instant is not valid')
  }
  return ms
}

/** Oracle for taskStatus (Requirements 7.1, 7.5, 7.6, 7.7, 7.9). */
function oracleStatus(task: Task, nowMs: number): TaskStatus {
  const dueMs = msOf(task.dueAt)
  if (task.completedAt === null) {
    return dueMs < nowMs ? 'haunted' : 'active'
  }
  return msOf(task.completedAt) <= dueMs ? 'done' : 'exorcised'
}

/** Oracle for the ghost tier (Requirements 7.2, 7.3, 7.4). */
function oracleKind(overdueMs: number): GhostKind {
  if (overdueMs < ORACLE_PHANTOM_MS) {
    return 'wisp'
  }
  if (overdueMs < ORACLE_WRAITH_MS) {
    return 'phantom'
  }
  return 'wraith'
}

/** Oracle for deriveGhosts: filter then map, keeping task order. */
function oracleGhosts(tasks: readonly Task[], nowMs: number): Ghost[] {
  return tasks
    .filter((task) => task.completedAt === null && msOf(task.dueAt) < nowMs)
    .map((task) => {
      const overdueMs = nowMs - msOf(task.dueAt)
      return { taskId: task.id, kind: oracleKind(overdueMs), overdueMs }
    })
}

/** Offsets from a dueAt that sit on or next to a status or tier boundary. */
const arbBoundaryDeltaMs: fc.Arbitrary<number> = fc.constantFrom(
  0,
  -1,
  1,
  ORACLE_PHANTOM_MS - 1,
  ORACLE_PHANTOM_MS,
  ORACLE_PHANTOM_MS + 1,
  -ORACLE_PHANTOM_MS,
  ORACLE_WRAITH_MS - 1,
  ORACLE_WRAITH_MS,
  ORACLE_WRAITH_MS + 1,
  -ORACLE_WRAITH_MS,
)

/**
 * A `now` for the given tasks: any instant, or a respelling of one task's
 * dueAt moved by a boundary offset (0 gives a plain respelling, Requirement 7.9).
 */
function arbNowFor(tasks: readonly Task[]): fc.Arbitrary<string> {
  if (tasks.length === 0) {
    return arbInstant
  }
  const arbNearDue = fc
    .tuple(fc.nat({ max: tasks.length - 1 }), arbBoundaryDeltaMs)
    .chain(([index, deltaMs]) => arbSpellingOf(msOf(tasks[index].dueAt) + deltaMs))
  return fc.oneof(
    { arbitrary: arbInstant, weight: 1 },
    { arbitrary: arbNearDue, weight: 3 },
  )
}

/** Thirty days, the longest wait after completion in Property 3. */
const ORACLE_THIRTY_DAYS_MS = 30 * ORACLE_PHANTOM_MS

/**
 * Non-negative time steps up to 30 days. 0, 1 ms and exact 24 h and 72 h
 * steps are drawn often, so completion and observation land on tier
 * boundaries of the task's dueAt in some runs.
 */
const arbNonNegativeDeltaMs: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1, ORACLE_PHANTOM_MS, ORACLE_WRAITH_MS),
  fc.integer({ min: 0, max: ORACLE_THIRTY_DAYS_MS }),
)

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe('status and ghosts (property)', () => {
  // Feature: domain-core, Property 2: Ghosts are exactly the not completed, already due tasks
  // **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 13.1**
  it('derives exactly one ghost per not completed, already due task, in order', () => {
    const arbCase = fc
      .array(arbTask, { maxLength: 20 })
      .chain((tasks) => fc.record({ tasks: fc.constant(tasks), now: arbNowFor(tasks) }))

    fc.assert(
      fc.property(arbCase, ({ tasks, now }) => {
        const nowMs = msOf(now)

        expect(deriveGhosts(tasks, now)).toStrictEqual(oracleGhosts(tasks, nowMs))

        for (const task of tasks) {
          expect(taskStatus(task, now)).toBe(oracleStatus(task, nowMs))
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 14: Instant parsing is exact and spelling-independent
  // **Validates: Requirements 2.2**
  it('gives the same status for now written with two different offsets', () => {
    const arbCase = arbTask.chain((task) =>
      fc.record({
        task: fc.constant(task),
        nowMs: fc.oneof(
          arbEpochMs,
          arbBoundaryDeltaMs.map((deltaMs) => msOf(task.dueAt) + deltaMs),
        ),
        offsets: fc.uniqueArray(arbOffsetMinutes, { minLength: 2, maxLength: 2 }),
      }),
    )

    fc.assert(
      fc.property(arbCase, ({ task, nowMs, offsets }) => {
        const [o1, o2] = offsets
        const status1 = taskStatus(task, formatInstant(nowMs, o1))
        const status2 = taskStatus(task, formatInstant(nowMs, o2))

        expect(status1).toBe(status2)
        expect(status1).toBe(oracleStatus(task, nowMs))
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 3: A completed task never haunts again
  // **Validates: Requirements 6.3, 7.5, 13.1**
  it('never derives a ghost for a task once it is completed', () => {
    const arbCase = fc.record({
      reachable: arbReachable,
      openIndex: fc.nat({ max: 15 }),
      completionDeltaMs: arbNonNegativeDeltaMs,
      laterDeltaMs: arbNonNegativeDeltaMs,
    })

    fc.assert(
      fc.property(arbCase, ({ reachable, openIndex, completionDeltaMs, laterDeltaMs }) => {
        const { state, nowMs, offsetMinutes } = reachable
        const openTasks = state.tasks.filter((task) => task.completedAt === null)
        fc.pre(openTasks.length > 0)
        const { id } = openTasks[openIndex % openTasks.length]

        const completedMs = nowMs + completionDeltaMs
        const completedAt = formatInstant(completedMs, offsetMinutes)
        const s1 = completeTask(state, id, completedAt)

        // Guard against a vacuous pass: the completion must be accepted.
        expect(s1.tasks.find((task) => task.id === id)?.completedAt).toBe(completedAt)

        const later = formatInstant(completedMs + laterDeltaMs, offsetMinutes)
        const ghostIds = deriveGhosts(s1.tasks, later).map((ghost) => ghost.taskId)
        expect(ghostIds).not.toContain(id)
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
