// Grouping and ordering of tasks for the Task_List (Requirement 2, D4, D5).
// Pure helpers: everything is derived from the tasks and App_Now.

import { parseInstant, taskStatus } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'

/**
 * Orders tasks by the parsed moment of dueAt, then of createdAt, then by id
 * (D4). Strings with different offsets do not sort by time, so the moments
 * are compared. An unparsable date falls back to 0 instead of throwing.
 */
export function compareTasks(a: Task, b: Task): number {
  const dueDiff = (parseInstant(a.dueAt) ?? 0) - (parseInstant(b.dueAt) ?? 0)
  if (dueDiff !== 0) {
    return dueDiff
  }
  const createdDiff = (parseInstant(a.createdAt) ?? 0) - (parseInstant(b.createdAt) ?? 0)
  if (createdDiff !== 0) {
    return createdDiff
  }
  // Ordinal comparison, so the order does not depend on the locale.
  if (a.id < b.id) {
    return -1
  }
  return a.id > b.id ? 1 : 0
}

export interface TaskGroups {
  /** Active and haunted tasks, sorted by compareTasks. */
  readonly open: readonly Task[]
  /** Done and exorcised tasks, sorted by compareTasks (D5). */
  readonly completed: readonly Task[]
}

/** Splits tasks by taskStatus at now; throws RangeError when now is invalid. */
export function groupTasks(tasks: readonly Task[], now: string): TaskGroups {
  const open: Task[] = []
  const completed: Task[] = []
  for (const task of tasks) {
    const status = taskStatus(task, now)
    if (status === 'active' || status === 'haunted') {
      open.push(task)
    } else {
      completed.push(task)
    }
  }
  open.sort(compareTasks)
  completed.sort(compareTasks)
  return { open, completed }
}
