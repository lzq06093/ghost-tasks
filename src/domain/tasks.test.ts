import { describe, expect, it } from 'vitest'
import { daysFromCivil, formatLocalDate } from './calendar.ts'
import { DAY_MS, HISTORY_LIMIT, HOUR_MS } from './constants.ts'
import { formatInstant } from './instant.ts'
import { settleEnergy } from './settlement.ts'
import { createInitialState } from './state.ts'
import { addTask, completeTask, deleteTask, updateTask } from './tasks.ts'
import type { AppState, DayRecord, NewTaskInput, Task, TaskPatch } from './types.ts'

/** Offset used for local instants in these tests: +08:00. */
const OFFSET_MINUTES = 480

/** Instant for October `day`, 2025 at local `hour` (+08:00), with extra `ms`. */
function local(day: number, hour: number, ms = 0): string {
  const utcMs = daysFromCivil(2025, 10, day) * DAY_MS + hour * HOUR_MS + ms
  return formatInstant(utcMs - OFFSET_MINUTES * 60_000, OFFSET_MINUTES)
}

function makeTask(
  id: string,
  dueAt: string,
  completedAt: string | null = null,
  createdAt: string = local(1, 0),
): Task {
  return { id, title: `Task ${id}`, subject: '', dueAt, createdAt, completedAt }
}

function makeState(
  tasks: readonly Task[],
  energyUpdatedAt: string,
  soulEnergy = 70,
  history: readonly DayRecord[] = [],
): AppState {
  return { ...createInitialState(energyUpdatedAt), tasks, soulEnergy, history }
}

function goodDay(date: string): DayRecord {
  return { date, onTime: 1, late: 0, newGhosts: 0 }
}

const INVALID_NOWS = ['nonsense', '2025-10-05T10:00:00', '2025-10-05t10:00:00Z', '']

describe('invalid now returns the same reference (Requirement 2.3)', () => {
  const now = local(5, 10)
  const state = makeState([makeTask('a', local(6, 10))], local(5, 9))
  const input: NewTaskInput = { id: 'b', title: 'Read', dueAt: local(6, 10) }

  for (const invalid of INVALID_NOWS) {
    it(`rejects now = ${JSON.stringify(invalid)} for every operation`, () => {
      expect(addTask(state, input, invalid)).toBe(state)
      expect(updateTask(state, 'a', { title: 'New' }, invalid)).toBe(state)
      expect(deleteTask(state, 'a', invalid)).toBe(state)
      expect(completeTask(state, 'a', invalid)).toBe(state)
      expect(settleEnergy(state, invalid)).toBe(state)
    })
  }

  it('accepts the same calls with a valid now', () => {
    expect(addTask(state, input, now)).not.toBe(state)
    expect(updateTask(state, 'a', { title: 'New' }, now)).not.toBe(state)
    expect(deleteTask(state, 'a', now)).not.toBe(state)
    expect(completeTask(state, 'a', now)).not.toBe(state)
  })
})

describe('addTask', () => {
  const now = local(5, 10)
  const state = makeState([makeTask('a', local(6, 10))], local(5, 9))
  const valid: NewTaskInput = { id: 'b', title: '  Read chapter 4 ', subject: ' Bio ', dueAt: local(6, 10) }

  it('appends a trimmed task after settling (Requirement 3.1)', () => {
    const result = addTask(state, valid, now)
    expect(result.energyUpdatedAt).toBe(now)
    expect(result.tasks).toStrictEqual([
      state.tasks[0],
      {
        id: 'b',
        title: 'Read chapter 4',
        subject: 'Bio',
        dueAt: local(6, 10),
        createdAt: now,
        completedAt: null,
      },
    ])
  })

  it('accepts a dueAt equal to now', () => {
    expect(addTask(state, { ...valid, dueAt: now }, now).tasks).toHaveLength(2)
  })

  const rejected: Array<[string, NewTaskInput]> = [
    ['title-empty (empty string)', { ...valid, title: '' }],
    ['title-empty (whitespace only)', { ...valid, title: '   ' }],
    ['title-too-long', { ...valid, title: 'a'.repeat(81) }],
    ['subject-too-long', { ...valid, subject: 'b'.repeat(41) }],
    ['due-invalid', { ...valid, dueAt: 'tomorrow' }],
    ['due-in-past', { ...valid, dueAt: local(5, 10, -1) }],
    ['empty id', { ...valid, id: '' }],
    ['duplicate id', { ...valid, id: 'a' }],
  ]
  for (const [name, input] of rejected) {
    it(`returns the same reference for ${name} (Requirements 3.8, 3.9)`, () => {
      expect(addTask(state, input, now)).toBe(state)
    })
  }
})

describe('updateTask', () => {
  const now = local(5, 10)
  const active = makeTask('a', local(6, 10))
  const completed = makeTask('c', local(6, 10), local(4, 10))
  const haunted = makeTask('h', local(5, 9))
  const state = makeState([active, completed, haunted], local(5, 9, 30 * 60_000))

  it('stores trimmed patched values after settling (Requirement 4.2)', () => {
    const result = updateTask(state, 'a', { title: ' New ', dueAt: local(7, 10) }, now)
    expect(result.energyUpdatedAt).toBe(now)
    expect(result.tasks[0]).toStrictEqual({ ...active, title: 'New', dueAt: local(7, 10) })
    expect(result.tasks[1]).toBe(completed)
  })

  it('returns the same reference for an unknown id (Requirement 4.3)', () => {
    expect(updateTask(state, 'missing', { title: 'New' }, now)).toBe(state)
  })

  it('returns the same reference for a completed task (Requirement 4.4, D6)', () => {
    expect(updateTask(state, 'c', { title: 'New' }, now)).toBe(state)
    expect(updateTask(state, 'c', { dueAt: local(8, 10) }, now)).toBe(state)
  })

  const invalidPatches: Array<[string, TaskPatch]> = [
    ['empty title', { title: '  ' }],
    ['too long title', { title: 'a'.repeat(81) }],
    ['too long subject', { subject: 'b'.repeat(41) }],
    ['invalid dueAt', { dueAt: 'soon' }],
    ['dueAt in the past', { dueAt: local(5, 10, -1) }],
    ['valid title with invalid dueAt', { title: 'Fine', dueAt: 'soon' }],
  ]
  for (const [name, patch] of invalidPatches) {
    it(`returns the same reference for ${name} (Requirement 4.6)`, () => {
      expect(updateTask(state, 'a', patch, now)).toBe(state)
    })
  }

  it('returns the same reference for an empty patch (Requirement 4.7)', () => {
    expect(updateTask(state, 'a', {}, now)).toBe(state)
  })

  it('returns the same reference for a patch with only foreign keys (Requirements 4.1, 4.7)', () => {
    // Cast: the test passes keys that TaskPatch does not declare, as a caller
    // with an untyped object could.
    const foreignOnly = { id: 'x', createdAt: now, completedAt: null } as unknown as TaskPatch
    expect(updateTask(state, 'a', foreignOnly, now)).toBe(state)
  })

  it('ignores foreign keys next to a recognised key (Requirement 4.1)', () => {
    // Cast: see above.
    const mixed = { title: 'New', id: 'x', completedAt: now } as unknown as TaskPatch
    const result = updateTask(state, 'a', mixed, now)
    expect(result.tasks[0]).toStrictEqual({ ...active, title: 'New' })
  })

  describe('haunted task (Requirement 4.5, D13)', () => {
    const rejectedPatches: Array<[string, TaskPatch]> = [
      ['a future dueAt', { dueAt: local(9, 10) }],
      ['a past dueAt', { dueAt: local(1, 10) }],
      ['a nonsense dueAt', { dueAt: 'nonsense' }],
      ['dueAt: undefined', { dueAt: undefined }],
      ['a title and a future dueAt', { title: 'x', dueAt: local(9, 10) }],
    ]
    for (const [name, patch] of rejectedPatches) {
      it(`returns the same reference for ${name}`, () => {
        expect(updateTask(state, 'h', patch, now)).toBe(state)
      })
    }

    it('accepts a title-only patch', () => {
      const result = updateTask(state, 'h', { title: 'x' }, now)
      expect(result).not.toBe(state)
      expect(result.tasks[2]).toStrictEqual({ ...haunted, title: 'x' })
    })
  })
})

describe('deleteTask', () => {
  it('equals settleEnergy(state, now) without the task (Requirement 5.1)', () => {
    const ghost = makeTask('g', local(1, 12))
    const other = makeTask('o', local(9, 12))
    const state = makeState([ghost, other], local(1, 9))
    const now = local(3, 13)

    const settled = settleEnergy(state, now)
    const result = deleteTask(state, 'g', now)
    expect(result).toStrictEqual({ ...settled, tasks: [other] })
    // Two marks (day 2 and day 3 at 12:00) were settled before the delete.
    expect(result.soulEnergy).toBe(60)
    expect(result.history).toStrictEqual([{ date: '2025-10-01', onTime: 0, late: 0, newGhosts: 1 }])
  })

  it('returns the same reference for an unknown id without settling (Requirement 5.2)', () => {
    const state = makeState([makeTask('g', local(1, 12))], local(1, 9))
    expect(deleteTask(state, 'missing', local(3, 13))).toBe(state)
  })
})

describe('completeTask: rejections', () => {
  const now = local(5, 10)
  const state = makeState(
    [makeTask('a', local(6, 10)), makeTask('c', local(6, 10), local(4, 10))],
    local(5, 9),
  )

  it('returns the same reference for an unknown id (Requirement 6.1)', () => {
    expect(completeTask(state, 'missing', now)).toBe(state)
  })

  it('returns the same reference for an already completed task (Requirement 6.2)', () => {
    expect(completeTask(state, 'c', now)).toBe(state)
  })

  it('cannot complete the same task twice', () => {
    const once = completeTask(state, 'a', now)
    expect(completeTask(once, 'a', local(5, 11))).toBe(once)
  })
})

describe('completeTask: rewards and day records', () => {
  it('completion exactly at dueAt is on time: +10 and onTime + 1 (Requirement 6.4)', () => {
    const due = local(5, 12)
    const state = makeState([makeTask('a', due)], local(5, 9))
    const result = completeTask(state, 'a', due)
    expect(result.soulEnergy).toBe(80)
    expect(result.tasks[0].completedAt).toBe(due)
    expect(result.history).toStrictEqual([{ date: '2025-10-05', onTime: 1, late: 0, newGhosts: 0 }])
  })

  it('at 100 an on-time completion stays 100 (Requirement 11.1)', () => {
    const state = makeState([makeTask('a', local(5, 12))], local(5, 9), 100)
    expect(completeTask(state, 'a', local(5, 10)).soulEnergy).toBe(100)
  })

  it('at 100 an on-time completion with the streak bonus stays 100 (Requirements 6.6, 11.1)', () => {
    const history = [goodDay('2025-10-03'), goodDay('2025-10-04')]
    const task = makeTask('a', local(5, 12))

    // Same setup at 50 shows that the bonus is applied: 50 + 10 + 5.
    const at50 = makeState([task], local(5, 9), 50, history)
    expect(completeTask(at50, 'a', local(5, 10)).soulEnergy).toBe(65)

    const at100 = makeState([task], local(5, 9), 100, history)
    expect(completeTask(at100, 'a', local(5, 10)).soulEnergy).toBe(100)
  })

  it('at 0 a late completion gives 4 and late + 1 (Requirement 6.5)', () => {
    const state = makeState([makeTask('a', local(5, 9))], local(5, 10), 0)
    const result = completeTask(state, 'a', local(5, 11))
    expect(result.soulEnergy).toBe(4)
    expect(result.history).toStrictEqual([{ date: '2025-10-05', onTime: 0, late: 1, newGhosts: 0 }])
  })

  it('files a now written with Z under its UTC date (D2)', () => {
    const state: AppState = {
      ...createInitialState('2025-10-31T23:00:00Z'),
      tasks: [makeTask('a', '2025-11-01T02:00:00Z')],
    }
    // In +08:00 this moment would be 2025-11-01T07:30.
    const result = completeTask(state, 'a', '2025-10-31T23:30:00Z')
    expect(result.history).toStrictEqual([{ date: '2025-10-31', onTime: 1, late: 0, newGhosts: 0 }])
  })

  it('keeps 365 records when a completion adds a new date (Requirements 6.7, 9.3)', () => {
    const todayDays = daysFromCivil(2025, 10, 5)
    const history: DayRecord[] = []
    for (let i = HISTORY_LIMIT; i >= 1; i -= 1) {
      history.push({ date: formatLocalDate(todayDays - i), onTime: 0, late: 1, newGhosts: 0 })
    }
    const state = makeState([makeTask('a', local(5, 12))], local(5, 9), 70, history)

    const result = completeTask(state, 'a', local(5, 10))
    expect(result.history).toHaveLength(HISTORY_LIMIT)
    expect(result.history[0]).toStrictEqual(history[1])
    expect(result.history[HISTORY_LIMIT - 1]).toStrictEqual({
      date: '2025-10-05',
      onTime: 1,
      late: 0,
      newGhosts: 0,
    })
  })
})

describe('completeTask: every-third-day streak bonus (Requirement 6.6, D7)', () => {
  /**
   * Adds a task due on October `day` at 20:00 (at 10:00) and completes it on
   * time (at 11:00 plus `extraMs`). Returns the new state.
   */
  function completeOnTimeOn(state: AppState, id: string, day: number, extraMs = 0): AppState {
    const added = addTask(state, { id, title: `Task ${id}`, dueAt: local(day, 20) }, local(day, 10, extraMs))
    expect(added.tasks).toHaveLength(state.tasks.length + 1)
    return completeTask(added, id, local(day, 11, extraMs))
  }

  it('gives +5 on day 3 and day 6 only', () => {
    let state: AppState = { ...createInitialState(local(1, 8)), soulEnergy: 0 }
    const gains: number[] = []
    for (let day = 1; day <= 6; day += 1) {
      const next = completeOnTimeOn(state, `t${day}`, day)
      gains.push(next.soulEnergy - state.soulEnergy)
      state = next
    }
    expect(gains).toStrictEqual([10, 10, 15, 10, 10, 15])
  })

  it('gives no bonus when a ghost already appeared today', () => {
    let state: AppState = { ...createInitialState(local(1, 8)), soulEnergy: 0 }
    state = completeOnTimeOn(state, 't1', 1)
    state = completeOnTimeOn(state, 't2', 2)
    // A task due day 3 at 08:00 that is never completed becomes a ghost today.
    state = addTask(state, { id: 'ghost', title: 'Ghost', dueAt: local(3, 8) }, local(2, 12))
    expect(state.tasks.some((task) => task.id === 'ghost')).toBe(true)

    const before = state.soulEnergy
    const after = completeOnTimeOn(state, 't3', 3)
    expect(after.soulEnergy - before).toBe(10)
    const today = after.history.find((record) => record.date === '2025-10-03')
    expect(today).toStrictEqual({ date: '2025-10-03', onTime: 1, late: 0, newGhosts: 1 })
  })

  it('gives the bonus only once on the same day', () => {
    let state: AppState = { ...createInitialState(local(1, 8)), soulEnergy: 0 }
    state = completeOnTimeOn(state, 't1', 1)
    state = completeOnTimeOn(state, 't2', 2)

    const first = completeOnTimeOn(state, 't3a', 3)
    expect(first.soulEnergy - state.soulEnergy).toBe(15)
    const second = completeOnTimeOn(first, 't3b', 3, 2 * HOUR_MS)
    expect(second.soulEnergy - first.soulEnergy).toBe(10)
  })
})
