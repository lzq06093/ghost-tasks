import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS, MINUTE_MS } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import { toLocalInstant } from '../state/index.ts'
import { dueLabel, durationText, statusLine } from './format.ts'

// App_Now: 16 Nov 2026, 12:00 local time, written as a Local_Instant.
const NOW_MS = new Date(2026, 10, 16, 12, 0).getTime()
const NOW = toLocalInstant(NOW_MS)

function taskDue(dueMs: number, completedMs: number | null = null): Task {
  return {
    id: 't1',
    title: 'Essay draft',
    subject: '',
    dueAt: toLocalInstant(dueMs),
    createdAt: toLocalInstant(Math.min(dueMs, NOW_MS) - DAY_MS),
    completedAt: completedMs === null ? null : toLocalInstant(completedMs),
  }
}

describe('durationText', () => {
  it('uses the singular for 1 and rounds down', () => {
    expect(durationText(MINUTE_MS)).toBe('1 minute')
    expect(durationText(59 * MINUTE_MS + 59_999)).toBe('59 minutes')
    expect(durationText(HOUR_MS)).toBe('1 hour')
    expect(durationText(DAY_MS - 1)).toBe('23 hours')
    expect(durationText(DAY_MS)).toBe('1 day')
    expect(durationText(4 * DAY_MS + 23 * HOUR_MS)).toBe('4 days')
  })
})

describe('statusLine', () => {
  it('says "Due now" when less than one minute is left', () => {
    expect(statusLine(taskDue(NOW_MS), NOW)).toEqual({ text: 'Due now', tone: 'normal' })
    expect(statusLine(taskDue(NOW_MS + MINUTE_MS - 1), NOW).text).toBe('Due now')
  })

  it('says "Due in 1 minute", "Due in 1 hour" and "Due in 3 hours"', () => {
    expect(statusLine(taskDue(NOW_MS + MINUTE_MS), NOW).text).toBe('Due in 1 minute')
    expect(statusLine(taskDue(NOW_MS + HOUR_MS + 59 * MINUTE_MS), NOW).text).toBe('Due in 1 hour')
    expect(statusLine(taskDue(NOW_MS + 3 * HOUR_MS), NOW)).toEqual({
      text: 'Due in 3 hours',
      tone: 'normal',
    })
  })

  it('says "4 days overdue" with the overdue tone', () => {
    expect(statusLine(taskDue(NOW_MS - 4 * DAY_MS - 5 * HOUR_MS), NOW)).toEqual({
      text: '4 days overdue',
      tone: 'overdue',
    })
  })

  it('shows at least 1 minute overdue', () => {
    expect(statusLine(taskDue(NOW_MS - 1), NOW).text).toBe('1 minute overdue')
  })

  it('says "Done on time" and "Done late (exorcised)"', () => {
    const dueMs = NOW_MS - DAY_MS
    expect(statusLine(taskDue(dueMs, dueMs), NOW)).toEqual({ text: 'Done on time', tone: 'done' })
    expect(statusLine(taskDue(dueMs, dueMs + 1), NOW)).toEqual({
      text: 'Done late (exorcised)',
      tone: 'done',
    })
  })
})

describe('dueLabel', () => {
  const due = toLocalInstant(new Date(2026, 10, 16, 15, 0).getTime())

  it('leaves the year out when it matches App_Now', () => {
    expect(dueLabel(due, NOW)).toBe('Mon, Nov 16, 3:00 PM')
  })

  it('adds the year when it differs from App_Now', () => {
    const nowLastYear = toLocalInstant(new Date(2025, 11, 31, 12, 0).getTime())
    expect(dueLabel(due, nowLastYear)).toBe('Mon, Nov 16, 2026, 3:00 PM')
  })

  it('gives an empty label for an invalid dueAt', () => {
    expect(dueLabel('not a date', NOW)).toBe('')
  })
})
