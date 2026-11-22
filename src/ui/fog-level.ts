// Fog_Level and Fog_Hint (GT-10 visual-polish Requirement 5, D8, D20, D21): a
// pure mapping from the tasks, the current instant `now`, the Scene_Ghost count
// and the history counts to the Fog_Level, its opacity and whether the Fog_Hint
// shows. The only import is the domain barrel; no browser globals, no clock and
// no random source. Nothing here is stored: the scene derives it on every
// render (5.1, 5.12).

import { DAY_MS, parseInstant, taskStatus } from '../domain/index.ts'
import type { DayRecord, Task } from '../domain/index.ts'

export type FogLevel = 0 | 1 | 2 | 3

/** Fog opacity per Fog_Level: 0 at level 0, rising, at most 0.6 (5.2, 5.3). */
export const FOG_OPACITY: Readonly<Record<FogLevel, number>> = { 0: 0, 1: 0.25, 2: 0.42, 3: 0.6 }

/** The Fog_Hint (5.9). */
export const FOG_HINT_TEXT = 'Fog gathers when a task is due within a day.'

/** Upcoming_Task: `active` at now and due at most 24 h after now; false for an invalid now. */
export function isUpcoming(task: Task, now: string): boolean {
  const nowMs = parseInstant(now)
  const dueMs = parseInstant(task.dueAt)
  // Checked before taskStatus, which throws a RangeError for an invalid now.
  if (nowMs === null || dueMs === null) {
    return false
  }
  return taskStatus(task, now) === 'active' && dueMs - nowMs <= DAY_MS
}

/** min(3, number of Upcoming_Tasks); 0 when now is not a Valid_Instant (5.1, D8). */
export function fogLevel(tasks: readonly Task[], now: string): FogLevel {
  if (parseInstant(now) === null) {
    return 0
  }
  let count = 0
  for (const task of tasks) {
    if (isUpcoming(task, now)) {
      count += 1
      if (count === 3) {
        return 3
      }
    }
  }
  // count is 0, 1 or 2 here, because the loop returns at 3.
  return count as FogLevel
}

/**
 * The Fog_Hint_Conditions (5.10 to 5.12, D21): Fog_Level above 0, no Scene_Ghost
 * in the derived `ghosts`, and no DayRecord with newGhosts or late above 0.
 */
export function showFogHint(
  level: FogLevel,
  ghostCount: number,
  history: readonly Pick<DayRecord, 'newGhosts' | 'late'>[],
): boolean {
  return level > 0 && ghostCount === 0 && !history.some((r) => r.newGhosts > 0 || r.late > 0)
}
