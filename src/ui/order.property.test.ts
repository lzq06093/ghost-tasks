// Property test for grouping and ordering of the Task_List.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseInstant, taskStatus } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import { NUM_RUNS, arbInstant, arbTask } from '../domain/test-arbitraries.ts'
import { groupTasks } from './order.ts'

/** Epoch ms of an instant that the generators guarantee is valid. */
function msOf(instant: string): number {
  const ms = parseInstant(instant)
  if (ms === null) {
    throw new Error('test setup: generated instant is not valid')
  }
  return ms
}

/** True when a comes no later than b under (dueAt ms, createdAt ms, id). */
function inOrder(a: Task, b: Task): boolean {
  const aDue = msOf(a.dueAt)
  const bDue = msOf(b.dueAt)
  if (aDue !== bDue) {
    return aDue < bDue
  }
  const aCreated = msOf(a.createdAt)
  const bCreated = msOf(b.createdAt)
  if (aCreated !== bCreated) {
    return aCreated < bCreated
  }
  return a.id <= b.id
}

function expectSorted(tasks: readonly Task[]): void {
  for (let i = 1; i < tasks.length; i += 1) {
    expect(inOrder(tasks[i - 1], tasks[i])).toBe(true)
  }
}

/** Number of times each task object occurs. */
function counts(tasks: readonly Task[]): Map<Task, number> {
  const result = new Map<Task, number>()
  for (const task of tasks) {
    result.set(task, (result.get(task) ?? 0) + 1)
  }
  return result
}

describe('groupTasks (property)', () => {
  // Feature: task-list, Property 1: Grouping and order
  // **Validates: Requirements 2.1, 2.2**
  it('returns every task once, split by status and sorted by due, created, id', () => {
    // Some tasks copy dueAt and createdAt of the first task, so the
    // createdAt and id tie-breakers are exercised.
    const arbTasks = fc
      .array(fc.tuple(arbTask, fc.boolean()), { maxLength: 20 })
      .map((pairs) =>
        pairs.map(([task, tie]): Task =>
          tie ? { ...task, dueAt: pairs[0][0].dueAt, createdAt: pairs[0][0].createdAt } : task,
        ),
      )
    const arbCase = fc.record({ tasks: arbTasks, now: arbInstant })

    fc.assert(
      fc.property(arbCase, ({ tasks, now }) => {
        const { open, completed } = groupTasks(tasks, now)

        expect(counts([...open, ...completed])).toStrictEqual(counts(tasks))

        for (const task of open) {
          expect(['active', 'haunted']).toContain(taskStatus(task, now))
        }
        for (const task of completed) {
          expect(['done', 'exorcised']).toContain(taskStatus(task, now))
        }

        expectSorted(open)
        expectSorted(completed)
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
