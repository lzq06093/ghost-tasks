import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS } from './constants.ts'
import { formatInstant } from './instant.ts'
import { deriveGhosts, ghostKind, taskStatus } from './status.ts'
import type { Task } from './types.ts'

// 2025-10-31T10:00:00.000Z
const DUE_MS = 1_761_904_800_000
const OFFSET = 480 // +08:00
const DUE_AT = formatInstant(DUE_MS, OFFSET)

/** Instant at an exact offset in ms from the due time, written in +08:00. */
function at(deltaMs: number): string {
  return formatInstant(DUE_MS + deltaMs, OFFSET)
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't-1',
    title: 'Read chapter 4',
    subject: 'Biology',
    dueAt: DUE_AT,
    createdAt: at(-DAY_MS),
    completedAt: null,
    ...overrides,
  }
}

describe('taskStatus and deriveGhosts around the due time', () => {
  it('now exactly at dueAt is active and gives no ghost (7.9)', () => {
    const task = makeTask()
    expect(taskStatus(task, DUE_AT)).toBe('active')
    expect(deriveGhosts([task], DUE_AT)).toEqual([])
  })

  it('now exactly at dueAt in another spelling is still active (7.9)', () => {
    const task = makeTask()
    const sameMomentZ = '2025-10-31T10:00:00Z'
    expect(taskStatus(task, sameMomentZ)).toBe('active')
    expect(deriveGhosts([task], sameMomentZ)).toEqual([])
  })

  it('1 ms before dueAt is active', () => {
    expect(taskStatus(makeTask(), at(-1))).toBe('active')
  })

  it('1 ms overdue is haunted with a wisp', () => {
    const task = makeTask()
    expect(taskStatus(task, at(1))).toBe('haunted')
    expect(deriveGhosts([task], at(1))).toEqual([
      { taskId: 't-1', kind: 'wisp', overdueMs: 1 },
    ])
  })

  it('24 h minus 1 ms overdue gives a wisp', () => {
    const now = at(24 * HOUR_MS - 1)
    expect(deriveGhosts([makeTask()], now)).toEqual([
      { taskId: 't-1', kind: 'wisp', overdueMs: 24 * HOUR_MS - 1 },
    ])
  })

  it('exactly 24 h overdue gives a phantom', () => {
    const now = at(24 * HOUR_MS)
    expect(deriveGhosts([makeTask()], now)).toEqual([
      { taskId: 't-1', kind: 'phantom', overdueMs: 24 * HOUR_MS },
    ])
  })

  it('72 h minus 1 ms overdue gives a phantom', () => {
    const now = at(72 * HOUR_MS - 1)
    expect(deriveGhosts([makeTask()], now)).toEqual([
      { taskId: 't-1', kind: 'phantom', overdueMs: 72 * HOUR_MS - 1 },
    ])
  })

  it('exactly 72 h overdue gives a wraith', () => {
    const now = at(72 * HOUR_MS)
    expect(deriveGhosts([makeTask()], now)).toEqual([
      { taskId: 't-1', kind: 'wraith', overdueMs: 72 * HOUR_MS },
    ])
  })

  it('returns one ghost per haunted task, in task order, skipping others', () => {
    const now = at(2 * DAY_MS)
    const tasks: Task[] = [
      makeTask({ id: 'a', dueAt: at(DAY_MS) }), // 24 h overdue
      makeTask({ id: 'b', dueAt: at(3 * DAY_MS) }), // not due yet
      makeTask({ id: 'c', completedAt: at(1) }), // completed
      makeTask({ id: 'd' }), // 48 h overdue
    ]
    expect(deriveGhosts(tasks, now)).toEqual([
      { taskId: 'a', kind: 'phantom', overdueMs: DAY_MS },
      { taskId: 'd', kind: 'phantom', overdueMs: 2 * DAY_MS },
    ])
  })
})

describe('taskStatus of completed tasks', () => {
  it('completedAt equal to dueAt is done', () => {
    const task = makeTask({ completedAt: DUE_AT })
    expect(taskStatus(task, at(10 * DAY_MS))).toBe('done')
    expect(deriveGhosts([task], at(10 * DAY_MS))).toEqual([])
  })

  it('completedAt 1 ms after dueAt is exorcised', () => {
    const task = makeTask({ completedAt: at(1) })
    expect(taskStatus(task, at(10 * DAY_MS))).toBe('exorcised')
    expect(deriveGhosts([task], at(10 * DAY_MS))).toEqual([])
  })
})

describe('invalid now and ghostKind edge cases', () => {
  it('taskStatus throws RangeError for an invalid now (2.5)', () => {
    expect(() => taskStatus(makeTask(), 'not an instant')).toThrow(RangeError)
    expect(() => taskStatus(makeTask(), '2025-10-31T24:00:00Z')).toThrow(
      RangeError,
    )
  })

  it('deriveGhosts returns [] for an invalid now (2.4)', () => {
    const tasks = [makeTask(), makeTask({ id: 't-2' })]
    expect(deriveGhosts(tasks, '')).toEqual([])
    expect(deriveGhosts(tasks, '2025-11-05T10:00:00')).toEqual([])
  })

  it('ghostKind(NaN) is wisp', () => {
    expect(ghostKind(Number.NaN)).toBe('wisp')
  })
})
