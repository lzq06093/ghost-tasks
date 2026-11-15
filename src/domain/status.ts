// Derived task status and ghosts. Nothing here is stored; every value is
// computed from the tasks and the `now` passed in by the caller.

import { PHANTOM_THRESHOLD_MS, WRAITH_THRESHOLD_MS } from './constants.ts'
import { instantToMs, parseInstant } from './instant.ts'
import type { Ghost, GhostKind, Task, TaskStatus } from './types.ts'

function statusAt(task: Task, nowMs: number): TaskStatus {
  const dueMs = instantToMs(task.dueAt)
  if (task.completedAt === null) {
    // A task due exactly at `now` is not overdue yet.
    return dueMs < nowMs ? 'haunted' : 'active'
  }
  return instantToMs(task.completedAt) <= dueMs ? 'done' : 'exorcised'
}

/** Throws RangeError when now is not a Valid_Instant (D12). */
export function taskStatus(task: Task, now: string): TaskStatus {
  const nowMs = parseInstant(now)
  if (nowMs === null) {
    throw new RangeError('taskStatus: now is not a valid instant')
  }
  return statusAt(task, nowMs)
}

/** [] when now is not a Valid_Instant (Requirement 2.4). */
export function deriveGhosts(tasks: readonly Task[], now: string): Ghost[] {
  const nowMs = parseInstant(now)
  if (nowMs === null) {
    return []
  }
  const ghosts: Ghost[] = []
  for (const task of tasks) {
    if (statusAt(task, nowMs) === 'haunted') {
      const overdueMs = nowMs - instantToMs(task.dueAt)
      ghosts.push({ taskId: task.id, kind: ghostKind(overdueMs), overdueMs })
    }
  }
  return ghosts
}

/**
 * Ghost tier for an overdue duration. The comparisons are ordered so that
 * NaN, which fails both, falls through to 'wisp'.
 */
export function ghostKind(overdueMs: number): GhostKind {
  if (overdueMs >= WRAITH_THRESHOLD_MS) {
    return 'wraith'
  }
  if (overdueMs >= PHANTOM_THRESHOLD_MS) {
    return 'phantom'
  }
  return 'wisp'
}
