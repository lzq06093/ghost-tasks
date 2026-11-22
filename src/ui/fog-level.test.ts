import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS, formatInstant } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import { FOG_HINT_TEXT, FOG_OPACITY, fogLevel, isUpcoming } from './fog-level.ts'
import type { FogLevel } from './fog-level.ts'

// A fixed now, written with a +09:00 offset like a Local_Instant.
const OFFSET_MINUTES = 540
const NOW_MS = Date.UTC(2026, 10, 16, 3, 0)
const NOW = formatInstant(NOW_MS, OFFSET_MINUTES)

function taskDue(dueMs: number, completedMs: number | null = null): Task {
  return {
    id: 't1',
    title: 'Essay draft',
    subject: '',
    dueAt: formatInstant(dueMs, OFFSET_MINUTES),
    createdAt: formatInstant(dueMs - DAY_MS, OFFSET_MINUTES),
    completedAt: completedMs === null ? null : formatInstant(completedMs, OFFSET_MINUTES),
  }
}

describe('isUpcoming and fogLevel at the window edges (5.1)', () => {
  it('uses a now with a +09:00 offset', () => {
    expect(NOW).toBe('2026-11-16T12:00:00.000+09:00')
  })

  it('counts a task due exactly at now', () => {
    const task = taskDue(NOW_MS)
    expect(isUpcoming(task, NOW)).toBe(true)
    expect(fogLevel([task], NOW)).toBe(1)
  })

  it('does not count a task due 1 ms before now', () => {
    const task = taskDue(NOW_MS - 1)
    expect(isUpcoming(task, NOW)).toBe(false)
    expect(fogLevel([task], NOW)).toBe(0)
  })

  it('counts a task due exactly now + DAY_MS', () => {
    const task = taskDue(NOW_MS + DAY_MS)
    expect(isUpcoming(task, NOW)).toBe(true)
    expect(fogLevel([task], NOW)).toBe(1)
  })

  it('does not count a task due now + DAY_MS + 1', () => {
    const task = taskDue(NOW_MS + DAY_MS + 1)
    expect(isUpcoming(task, NOW)).toBe(false)
    expect(fogLevel([task], NOW)).toBe(0)
  })

  it('does not count a completed task due in 1 h', () => {
    const task = taskDue(NOW_MS + HOUR_MS, NOW_MS - HOUR_MS)
    expect(isUpcoming(task, NOW)).toBe(false)
    expect(fogLevel([task], NOW)).toBe(0)
  })

  it('gives 0 for an invalid now, even with upcoming tasks', () => {
    const tasks = [taskDue(NOW_MS), taskDue(NOW_MS + HOUR_MS)]
    for (const invalidNow of ['2026-11-16T12:00:00.000', 'not a time', '']) {
      expect(fogLevel(tasks, invalidNow)).toBe(0)
      expect(isUpcoming(tasks[0], invalidNow)).toBe(false)
    }
  })
})

describe('FOG_OPACITY (5.2, 5.3)', () => {
  it('is 0 at Fog_Level 0', () => {
    expect(FOG_OPACITY[0]).toBe(0)
  })

  it('rises strictly from level 0 to 3 and stays at or below 0.6', () => {
    const levels: FogLevel[] = [0, 1, 2, 3]
    for (let i = 1; i < levels.length; i += 1) {
      expect(FOG_OPACITY[levels[i]]).toBeGreaterThan(FOG_OPACITY[levels[i - 1]])
    }
    expect(FOG_OPACITY[3]).toBeLessThanOrEqual(0.6)
  })
})

describe('FOG_HINT_TEXT (5.9)', () => {
  it('is the Fog_Hint literal', () => {
    expect(FOG_HINT_TEXT).toBe('Fog gathers when a task is due within a day.')
  })
})
