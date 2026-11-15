import { describe, expect, it } from 'vitest'
import { daysFromCivil } from './calendar.ts'
import { DAY_MS, HOUR_MS } from './constants.ts'
import { formatInstant } from './instant.ts'
import { countChargedMarks, settleEnergy } from './settlement.ts'
import { createInitialState } from './state.ts'
import type { AppState, DayRecord, Task } from './types.ts'

/** 2025-10-01T00:00:00Z in epoch milliseconds. */
const BASE_MS = daysFromCivil(2025, 10, 1) * DAY_MS

/** Instant at `ms`, written with offset +00:00. */
function at(ms: number): string {
  return formatInstant(ms, 0)
}

function makeTask(id: string, dueMs: number, completedMs: number | null = null): Task {
  return {
    id,
    title: `Task ${id}`,
    subject: '',
    dueAt: at(dueMs),
    createdAt: at(dueMs - DAY_MS),
    completedAt: completedMs === null ? null : at(completedMs),
  }
}

function makeState(
  tasks: readonly Task[],
  soulEnergy: number,
  updatedMs: number,
  history: readonly DayRecord[] = [],
): AppState {
  return { ...createInitialState(at(updatedMs)), tasks, soulEnergy, history }
}

describe('settleEnergy: 24-Hour_Mark boundaries', () => {
  it('charges a mark that lies exactly at energyUpdatedAt (range start is closed)', () => {
    const task = makeTask('a', BASE_MS - DAY_MS)
    const state = makeState([task], 70, BASE_MS)
    const now = at(BASE_MS + 1)

    expect(countChargedMarks(task, BASE_MS, BASE_MS + 1)).toBe(1)
    const result = settleEnergy(state, now)
    expect(result.soulEnergy).toBe(65)
    expect(result.energyUpdatedAt).toBe(now)
  })

  it('does not charge a mark that lies exactly at now (range end is open)', () => {
    const task = makeTask('a', BASE_MS)
    const state = makeState([task], 70, BASE_MS + 1)

    const atMark = settleEnergy(state, at(BASE_MS + DAY_MS))
    expect(atMark.soulEnergy).toBe(70)
    expect(atMark.energyUpdatedAt).toBe(at(BASE_MS + DAY_MS))

    // The same mark is charged once the range moves past it.
    const pastMark = settleEnergy(atMark, at(BASE_MS + DAY_MS + 1))
    expect(pastMark.soulEnergy).toBe(65)
  })

  it('does not charge a mark when the task was completed exactly at it (D9)', () => {
    const fromMs = BASE_MS + 1
    const toMs = BASE_MS + 3 * DAY_MS
    const exactly = makeTask('a', BASE_MS, BASE_MS + DAY_MS)
    const oneMsLater = makeTask('b', BASE_MS, BASE_MS + DAY_MS + 1)

    expect(countChargedMarks(exactly, fromMs, toMs)).toBe(0)
    expect(countChargedMarks(oneMsLater, fromMs, toMs)).toBe(1)

    expect(settleEnergy(makeState([exactly], 70, fromMs), at(toMs)).soulEnergy).toBe(70)
    expect(settleEnergy(makeState([oneMsLater], 70, fromMs), at(toMs)).soulEnergy).toBe(65)
  })
})

describe('settleEnergy: long absence and clamping', () => {
  it('charges every mark of 3 ghosts over 10 days in one call', () => {
    const tasks = [
      makeTask('a', BASE_MS + HOUR_MS), // marks on days 1..9 -> 9
      makeTask('b', BASE_MS + 7 * DAY_MS + HOUR_MS), // marks on days 8, 9 -> 2
      makeTask('c', BASE_MS + 8 * DAY_MS + HOUR_MS), // mark on day 9 -> 1
    ]
    const state = makeState(tasks, 100, BASE_MS)
    const now = at(BASE_MS + 10 * DAY_MS)

    const result = settleEnergy(state, now)
    expect(result.soulEnergy).toBe(100 - 5 * 12)
    expect(result.energyUpdatedAt).toBe(now)
    expect(result.tasks).toBe(state.tasks)
    expect(result.history).toEqual([
      { date: '2025-10-01', onTime: 0, late: 0, newGhosts: 1 },
      { date: '2025-10-08', onTime: 0, late: 0, newGhosts: 1 },
      { date: '2025-10-09', onTime: 0, late: 0, newGhosts: 1 },
    ])
  })

  it('clamps energy 3 with one mark to 0', () => {
    const state = makeState([makeTask('a', BASE_MS - DAY_MS)], 3, BASE_MS)
    expect(settleEnergy(state, at(BASE_MS + HOUR_MS)).soulEnergy).toBe(0)
  })

  it('keeps energy 0 at 0 when more marks are charged', () => {
    const state = makeState([makeTask('a', BASE_MS - DAY_MS)], 0, BASE_MS)
    expect(settleEnergy(state, at(BASE_MS + 5 * DAY_MS)).soulEnergy).toBe(0)
  })
})

describe('settleEnergy: new ghosts in the day history', () => {
  // 2025-10-31T20:00:00Z, which is 2025-11-01T04:00 at +08:00.
  const lateEveningUtcMs = daysFromCivil(2025, 10, 31) * DAY_MS + 20 * HOUR_MS

  it('files a new ghost under localDate(dueAt) as written', () => {
    const task: Task = { ...makeTask('a', 0), dueAt: formatInstant(lateEveningUtcMs, 480) }
    expect(task.dueAt).toBe('2025-11-01T04:00:00.000+08:00')
    const state = makeState([task], 70, lateEveningUtcMs - HOUR_MS)

    const result = settleEnergy(state, at(lateEveningUtcMs + HOUR_MS))
    expect(result.history).toEqual([
      { date: '2025-11-01', onTime: 0, late: 0, newGhosts: 1 },
    ])
  })

  it('files a dueAt written with Z under its UTC date, not the +08:00 date (D2)', () => {
    const task: Task = { ...makeTask('a', 0), dueAt: '2025-10-31T20:00:00Z' }
    const existing: DayRecord = { date: '2025-10-31', onTime: 1, late: 0, newGhosts: 0 }
    const state = makeState([task], 70, lateEveningUtcMs - HOUR_MS, [existing])

    const result = settleEnergy(state, '2025-11-01T05:00:00+08:00')
    expect(result.history).toEqual([
      { date: '2025-10-31', onTime: 1, late: 0, newGhosts: 1 },
    ])
  })

  it('does not count a task completed at or before its due time', () => {
    const task = makeTask('a', BASE_MS + HOUR_MS, BASE_MS + HOUR_MS)
    const state = makeState([task], 70, BASE_MS)
    expect(settleEnergy(state, at(BASE_MS + 2 * HOUR_MS)).history).toEqual([])
  })
})

describe('settleEnergy: rejected calls return the same reference', () => {
  const state = makeState([makeTask('a', BASE_MS - DAY_MS)], 70, BASE_MS)

  it('returns the state itself for an invalid now (2.3)', () => {
    expect(settleEnergy(state, 'not an instant')).toBe(state)
    expect(settleEnergy(state, '2025-10-01T24:00:00Z')).toBe(state)
    expect(settleEnergy(state, '')).toBe(state)
  })

  it('returns the state itself when now equals energyUpdatedAt (8.1)', () => {
    expect(settleEnergy(state, at(BASE_MS))).toBe(state)
    // Same moment, different spelling.
    expect(settleEnergy(state, '2025-10-01T08:00+08:00')).toBe(state)
  })

  it('returns the state itself when now is earlier than energyUpdatedAt (8.1)', () => {
    expect(settleEnergy(state, at(BASE_MS - 1))).toBe(state)
    expect(settleEnergy(state, at(BASE_MS - 3 * DAY_MS))).toBe(state)
  })
})
