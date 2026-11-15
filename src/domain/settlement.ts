// Soul Energy settlement over the settlement range [fromMs, toMs).
// Every 24-Hour_Mark of a task that is not completed by that mark costs
// GHOST_DECAY_PER_MARK energy, and every due time inside the range of a task
// that is not completed by then adds one new ghost to the day record of
// localDate(dueAt). Mark counts use closed-form integer formulas, O(1) per
// task, so a long absence costs no loop per day.

import type { AppState, DayRecord, Task } from './types.ts'
import { DAY_MS, GHOST_DECAY_PER_MARK, MIN_SOUL_ENERGY } from './constants.ts'
import { ceilDiv } from './calendar.ts'
import { instantToMs, localDate, parseInstant } from './instant.ts'
import { clampEnergy } from './energy.ts'
import { addToDayRecord, applyHistoryLimit } from './history.ts'

/** Moment the task was completed, or Infinity while it is not completed. */
function completedMs(task: Task): number {
  return task.completedAt === null ? Infinity : instantToMs(task.completedAt)
}

/**
 * Number of 24-Hour_Marks of `task` charged in the range [fromMs, toMs).
 * Mark k >= 1 sits at dueMs + k * DAY_MS. It is charged when it lies in the
 * range and the task was not completed at or before it (D9). Both upper
 * conditions combine into mark < upper with upper = min(toMs, doneMs).
 */
export function countChargedMarks(task: Task, fromMs: number, toMs: number): number {
  const dueMs = instantToMs(task.dueAt)
  const upper = Math.min(toMs, completedMs(task))
  // First k with mark >= fromMs, and last k with mark < upper.
  const kLo = Math.max(1, ceilDiv(fromMs - dueMs, DAY_MS))
  const kHi = ceilDiv(upper - dueMs, DAY_MS) - 1
  return Math.max(0, kHi - kLo + 1)
}

/**
 * Settles Soul Energy from state.energyUpdatedAt up to `now`.
 * Returns `state` itself when `now` is not a Valid_Instant or is not later
 * than energyUpdatedAt. Otherwise returns a new state with the energy
 * decrease, the new-ghost counts merged into the history (History_Limit
 * applied) and energyUpdatedAt set to `now`. Tasks are passed through by
 * reference.
 */
export function settleEnergy(state: AppState, now: string): AppState {
  const nowMs = parseInstant(now)
  if (nowMs === null) {
    return state
  }
  const fromMs = instantToMs(state.energyUpdatedAt)
  const toMs = nowMs
  if (toMs <= fromMs) {
    return state
  }

  let totalMarks = 0
  const newGhosts = new Map<string, number>()
  for (const task of state.tasks) {
    totalMarks += countChargedMarks(task, fromMs, toMs)

    const dueMs = instantToMs(task.dueAt)
    if (fromMs <= dueMs && dueMs < toMs && completedMs(task) > dueMs) {
      const date = localDate(task.dueAt)
      newGhosts.set(date, (newGhosts.get(date) ?? 0) + 1)
    }
  }

  // Successive decrements, each clamped at MIN_SOUL_ENERGY, equal one
  // decrement of the sum clamped once. The upper clamp cannot trigger here;
  // clampEnergy keeps the result in range for any valid input energy.
  const soulEnergy = clampEnergy(
    Math.max(MIN_SOUL_ENERGY, state.soulEnergy - GHOST_DECAY_PER_MARK * totalMarks),
  )

  let history: readonly DayRecord[] = state.history
  const dates = [...newGhosts.keys()].sort()
  for (const date of dates) {
    history = addToDayRecord(history, date, 'newGhosts', newGhosts.get(date) ?? 0)
  }

  return {
    ...state,
    soulEnergy,
    history: applyHistoryLimit(history),
    energyUpdatedAt: now,
  }
}
