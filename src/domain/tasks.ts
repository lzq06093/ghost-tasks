// Task operations: add, update, delete and complete. Pure functions.
// Every operation first checks all of its inputs and returns the input state
// itself (same reference) on any rejection (D1). Only then does it settle
// energy up to `now` (D4) and apply its change to the settled state.

import type { AppState, DayRecord, NewTaskInput, Task, TaskId, TaskPatch } from './types.ts'
import {
  LATE_REWARD,
  ON_TIME_REWARD,
  STREAK_BONUS,
  STREAK_BONUS_INTERVAL,
} from './constants.ts'
import { instantToMs, localDate, parseInstant } from './instant.ts'
import { applyEnergyChange } from './energy.ts'
import { addToDayRecord, applyHistoryLimit, emptyDayRecord, findDayRecord } from './history.ts'
import { normalizeText, validateTaskInput, validateTaskPatch } from './validation.ts'
import { taskStatus } from './status.ts'
import { settleEnergy } from './settlement.ts'
import { computeStreak } from './streak.ts'

function findTask(state: AppState, id: TaskId): Task | undefined {
  return state.tasks.find((task) => task.id === id)
}

/** Copy of `tasks` with the task whose id is `id` replaced by `replacement`. */
function replaceTask(tasks: readonly Task[], id: TaskId, replacement: Task): Task[] {
  return tasks.map((task) => (task.id === id ? replacement : task))
}

/**
 * Appends a new task (Requirement 3). The id comes from the caller (12.3).
 * Rejects an invalid `now`, input that validateTaskInput rejects, and an
 * empty or duplicate id.
 */
export function addTask(state: AppState, input: NewTaskInput, now: string): AppState {
  if (parseInstant(now) === null) {
    return state
  }
  if (validateTaskInput(input, now).length > 0) {
    return state
  }
  if (typeof input.id !== 'string' || input.id === '' || findTask(state, input.id) !== undefined) {
    return state
  }

  const settled = settleEnergy(state, now)
  const task: Task = {
    id: input.id,
    title: normalizeText(input.title),
    subject: normalizeText(input.subject),
    dueAt: input.dueAt,
    createdAt: now,
    completedAt: null,
  }
  return { ...settled, tasks: [...settled.tasks, task] }
}

/**
 * Changes title, subject and/or dueAt of a task that is not completed
 * (Requirement 4). Only those keys are read, by Object.hasOwn; every other
 * key is ignored. A haunted task may not change its dueAt (D13), and a new
 * dueAt must not be earlier than `now` (D5).
 */
export function updateTask(
  state: AppState,
  id: TaskId,
  patch: TaskPatch,
  now: string,
): AppState {
  if (parseInstant(now) === null) {
    return state
  }

  const hasTitle = Object.hasOwn(patch, 'title')
  const hasSubject = Object.hasOwn(patch, 'subject')
  const hasDueAt = Object.hasOwn(patch, 'dueAt')
  if (!hasTitle && !hasSubject && !hasDueAt) {
    return state
  }

  const task = findTask(state, id)
  if (task === undefined || task.completedAt !== null) {
    return state
  }
  if (hasDueAt && taskStatus(task, now) === 'haunted') {
    return state
  }
  if (validateTaskPatch(patch, now).length > 0) {
    return state
  }
  // A present dueAt passed validation, so it is a Valid_Instant string.
  const dueAt = hasDueAt && typeof patch.dueAt === 'string' ? patch.dueAt : task.dueAt

  const settled = settleEnergy(state, now)
  const updated: Task = {
    ...task,
    title: hasTitle ? normalizeText(patch.title) : task.title,
    subject: hasSubject ? normalizeText(patch.subject) : task.subject,
    dueAt,
  }
  return { ...settled, tasks: replaceTask(settled.tasks, id, updated) }
}

/**
 * Removes a task (Requirement 5). An unknown id returns the input state
 * without settling; otherwise energy is settled first (D4).
 */
export function deleteTask(state: AppState, id: TaskId, now: string): AppState {
  if (parseInstant(now) === null) {
    return state
  }
  if (findTask(state, id) === undefined) {
    return state
  }

  const settled = settleEnergy(state, now)
  return { ...settled, tasks: settled.tasks.filter((task) => task.id !== id) }
}

/**
 * Marks a task as completed at `now` (Requirement 6).
 * On time (now not later than dueAt): +10 and onTime + 1. Late: +4 and
 * late + 1. Counts are filed under localDate(now) (D2). When an on-time
 * completion turns today into a Good_Day and the streak is then a positive
 * multiple of STREAK_BONUS_INTERVAL, a separately clamped +5 follows (D7).
 */
export function completeTask(state: AppState, id: TaskId, now: string): AppState {
  const nowMs = parseInstant(now)
  if (nowMs === null) {
    return state
  }
  const task = findTask(state, id)
  if (task === undefined || task.completedAt !== null) {
    return state
  }

  // 1. Settle first; settlement may add new ghosts to today's record.
  const settled = settleEnergy(state, now)

  // 2. Complete the task.
  const tasks = replaceTask(settled.tasks, id, { ...task, completedAt: now })

  // 3. Reward.
  const onTime = nowMs <= instantToMs(task.dueAt)
  let soulEnergy = applyEnergyChange(settled.soulEnergy, onTime ? ON_TIME_REWARD : LATE_REWARD)

  // 4. Today's counts before this completion, read after settlement.
  const today = localDate(now)
  const before: DayRecord = findDayRecord(settled.history, today) ?? emptyDayRecord(today)

  // 5 and 6. File the completion, then apply the History_Limit.
  const history = applyHistoryLimit(
    addToDayRecord(settled.history, today, onTime ? 'onTime' : 'late', 1),
  )

  // 7. Streak bonus, only at the moment today first becomes a Good_Day.
  if (onTime && before.onTime === 0 && before.newGhosts === 0) {
    const streak = computeStreak(history, today)
    if (streak > 0 && streak % STREAK_BONUS_INTERVAL === 0) {
      soulEnergy = applyEnergyChange(soulEnergy, STREAK_BONUS)
    }
  }

  // 8. New state.
  return { ...settled, tasks, history, soulEnergy }
}
