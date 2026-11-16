import * as fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import { DAY_MS, HOUR_MS, MINUTE_MS, parseInstant } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import { NUM_RUNS, arbInstant, arbSpellingOf, arbTask } from '../domain/test-arbitraries.ts'
import { durationText, statusLine } from './format.ts'
import type { StatusLine } from './format.ts'

function msOf(instant: string): number {
  const ms = parseInstant(instant)
  if (ms === null) {
    throw new Error(`test: invalid instant ${instant}`)
  }
  return ms
}

/** Reference model of D6: floor minutes under 1 h, hours under 1 day, days otherwise. */
function modelDuration(ms: number): string {
  const [count, unit] =
    ms < HOUR_MS
      ? [Math.floor(ms / MINUTE_MS), 'minute']
      : ms < DAY_MS
        ? [Math.floor(ms / HOUR_MS), 'hour']
        : [Math.floor(ms / DAY_MS), 'day']
  return count === 1 ? `1 ${unit}` : `${count} ${unit}s`
}

/** Reference model of Requirement 3.2 to 3.4, with the status derived from the instants. */
function modelStatusLine(task: Task, now: string): StatusLine {
  const nowMs = msOf(now)
  const dueMs = msOf(task.dueAt)
  if (task.completedAt !== null) {
    return msOf(task.completedAt) <= dueMs
      ? { text: 'Done on time', tone: 'done' }
      : { text: 'Done late (exorcised)', tone: 'done' }
  }
  if (dueMs < nowMs) {
    return { text: `${modelDuration(Math.max(MINUTE_MS, nowMs - dueMs))} overdue`, tone: 'overdue' }
  }
  if (dueMs - nowMs < MINUTE_MS) {
    return { text: 'Due now', tone: 'normal' }
  }
  return { text: `Due in ${modelDuration(dueMs - nowMs)}`, tone: 'normal' }
}

/** now - dueAt offsets around the unit boundaries, plus a wide range. */
const arbNowDeltaMs: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(
    0, 1, -1, MINUTE_MS - 1, MINUTE_MS, -(MINUTE_MS - 1), -MINUTE_MS,
    HOUR_MS - 1, HOUR_MS, -HOUR_MS, DAY_MS - 1, DAY_MS, -DAY_MS, -(DAY_MS - 1),
  ),
  fc.integer({ min: -5 * DAY_MS, max: 5 * DAY_MS }),
)

/** A task and a `now` that is often close to its dueAt. */
const arbTaskAndNow: fc.Arbitrary<[Task, string]> = arbTask.chain((task) =>
  fc.tuple(
    fc.constant(task),
    fc.oneof(arbInstant, arbNowDeltaMs.chain((delta) => arbSpellingOf(msOf(task.dueAt) + delta))),
  ),
)

describe('format properties', () => {
  // Feature: task-list, Property 2: Status text model
  it('statusLine and durationText match the reference model', () => {
    /** **Validates: Requirements 3.2, 3.3, 3.4** */
    fc.assert(
      fc.property(arbTaskAndNow, fc.nat({ max: 30 * DAY_MS }), ([task, now], ms) => {
        expect(statusLine(task, now)).toEqual(modelStatusLine(task, now))
        expect(durationText(ms)).toBe(modelDuration(ms))
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
