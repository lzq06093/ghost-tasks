// Pure text helpers for a Task_Card: the Status_Text (Requirement 3, D6)
// and the local due label (D15). The status follows taskStatus at App_Now.

import { DAY_MS, HOUR_MS, MINUTE_MS, parseInstant, taskStatus } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'

export type StatusTone = 'normal' | 'overdue' | 'done'

export interface StatusLine {
  readonly text: string
  readonly tone: StatusTone
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? '' : 's'}`
}

/** Whole units rounded down: minutes under 1 hour, hours under 1 day, days otherwise (D6). */
export function durationText(ms: number): string {
  if (ms < HOUR_MS) {
    return plural(Math.floor(ms / MINUTE_MS), 'minute')
  }
  if (ms < DAY_MS) {
    return plural(Math.floor(ms / HOUR_MS), 'hour')
  }
  return plural(Math.floor(ms / DAY_MS), 'day')
}

/**
 * Status_Text of a task at App_Now, a Local_Instant (D18).
 * Throws RangeError when now is not a Valid_Instant, like taskStatus.
 */
export function statusLine(task: Task, now: string): StatusLine {
  const status = taskStatus(task, now)
  if (status === 'done') {
    return { text: 'Done on time', tone: 'done' }
  }
  if (status === 'exorcised') {
    return { text: 'Done late (exorcised)', tone: 'done' }
  }
  // taskStatus succeeded, so both instants parse.
  const nowMs = parseInstant(now) ?? 0
  const dueMs = parseInstant(task.dueAt) ?? 0
  if (status === 'haunted') {
    // N is at least 1 (Requirement 3.3).
    return { text: `${durationText(Math.max(MINUTE_MS, nowMs - dueMs))} overdue`, tone: 'overdue' }
  }
  const leftMs = dueMs - nowMs
  if (leftMs < MINUTE_MS) {
    return { text: 'Due now', tone: 'normal' }
  }
  return { text: `Due in ${durationText(leftMs)}`, tone: 'normal' }
}

const LABEL_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
}
const LABEL_FORMAT = new Intl.DateTimeFormat('en-US', LABEL_OPTIONS)
const LABEL_FORMAT_WITH_YEAR = new Intl.DateTimeFormat('en-US', { ...LABEL_OPTIONS, year: 'numeric' })

/**
 * Due date and time in English in the host time zone, for example
 * "Mon, Nov 16, 3:00 PM". Adds the year only when it differs from App_Now's
 * local year (D15). '' when dueAt is not a Valid_Instant.
 */
export function dueLabel(dueAt: string, now: string): string {
  const dueMs = parseInstant(dueAt)
  if (dueMs === null) {
    return ''
  }
  const nowMs = parseInstant(now)
  const due = new Date(dueMs)
  const sameYear = nowMs === null || new Date(nowMs).getFullYear() === due.getFullYear()
  const text = (sameYear ? LABEL_FORMAT : LABEL_FORMAT_WITH_YEAR).format(due)
  // Newer ICU versions put a narrow no-break space before AM/PM; use a plain space.
  return text.replace(/\u202F/g, ' ')
}
