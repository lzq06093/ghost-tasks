import { describe, expect, it } from 'vitest'
import {
  addTask,
  completeTask,
  createInitialState,
  DAY_MS,
  deleteTask,
  formatInstant,
  HOUR_MS,
  settleEnergy,
  updateTask,
} from '../domain/index.ts'
import type { AppState, Task } from '../domain/index.ts'
import type { LoadResult } from '../storage/index.ts'
import { appReducer } from './reducer.ts'

/** Local instants in +09:00, counted from 2026-10-31T10:00+09:00. */
const OFFSET_MINUTES = 540
const BASE_MS = Date.UTC(2026, 9, 31, 1, 0)
function at(ms: number): string {
  return formatInstant(BASE_MS + ms, OFFSET_MINUTES)
}

const start = at(0)
const now = at(2 * HOUR_MS)

function task(id: string, dueAt: string): Task {
  return { id, title: `Task ${id}`, subject: '', dueAt, createdAt: start, completedAt: null }
}

// One task still due, one that turns haunted before `now`.
const state: AppState = {
  ...createInitialState(start),
  tasks: [task('a', at(DAY_MS)), task('b', at(HOUR_MS))],
}

describe('appReducer', () => {
  it('loaded settles the loaded state at now', () => {
    const result: LoadResult = { kind: 'loaded', state, safeToSave: true }
    const placeholder = createInitialState(start)
    expect(appReducer(placeholder, { type: 'loaded', result, now })).toStrictEqual(
      settleEnergy(state, now),
    )
  })

  it('tick settles the current state at now', () => {
    expect(appReducer(state, { type: 'tick', now: at(3 * DAY_MS) })).toStrictEqual(
      settleEnergy(state, at(3 * DAY_MS)),
    )
  })

  it('addTask equals the domain addTask', () => {
    const input = { id: 'c', title: 'Read chapter 4', subject: 'Biology', dueAt: at(DAY_MS) }
    expect(appReducer(state, { type: 'addTask', input, now })).toStrictEqual(
      addTask(state, input, now),
    )
  })

  it('updateTask equals the domain updateTask', () => {
    const patch = { title: 'Read chapter 5' }
    expect(appReducer(state, { type: 'updateTask', id: 'a', patch, now })).toStrictEqual(
      updateTask(state, 'a', patch, now),
    )
  })

  it('deleteTask equals the domain deleteTask, and an unknown id returns the same state', () => {
    expect(appReducer(state, { type: 'deleteTask', id: 'a', now })).toStrictEqual(
      deleteTask(state, 'a', now),
    )
    expect(appReducer(state, { type: 'deleteTask', id: 'missing', now })).toBe(state)
  })

  it('completeTask equals the domain completeTask', () => {
    expect(appReducer(state, { type: 'completeTask', id: 'b', now })).toStrictEqual(
      completeTask(state, 'b', now),
    )
  })
})
