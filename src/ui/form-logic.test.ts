import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS } from '../domain/index.ts'
import type { Task, TaskInputError } from '../domain/index.ts'
import { localInputToInstant, toLocalInstant } from '../state/index.ts'
import { checkEdit, checkNew, valuesOf } from './form-logic.ts'
import { ERROR_FIELD, ERROR_MESSAGES, fieldMessages } from './messages.ts'

// App_Now: 16 Nov 2026, 12:00 local time, written as a Local_Instant.
const NOW_MS = new Date(2026, 10, 16, 12, 0).getTime()
const NOW = toLocalInstant(NOW_MS)

function openTask(dueMs: number): Task {
  return {
    id: 't1',
    title: 'Essay draft',
    subject: 'History',
    dueAt: toLocalInstant(dueMs),
    createdAt: toLocalInstant(Math.min(dueMs, NOW_MS) - DAY_MS),
    completedAt: null,
  }
}

describe('messages', () => {
  it('maps the five error codes to friendly English with 80 and 40', () => {
    expect(ERROR_MESSAGES).toEqual({
      'title-empty': 'Give your task a title.',
      'title-too-long': 'Keep the title to 80 characters or fewer.',
      'subject-too-long': 'Keep the subject to 40 characters or fewer.',
      'due-invalid': 'Pick a valid due date and time.',
      'due-in-past': 'Pick a due time that is not in the past.',
    })
  })

  it('fieldMessages puts each error next to its field', () => {
    const all: TaskInputError[] = ['title-empty', 'subject-too-long', 'due-in-past']
    expect(fieldMessages(all)).toEqual({
      title: 'Give your task a title.',
      subject: 'Keep the subject to 40 characters or fewer.',
      due: 'Pick a due time that is not in the past.',
    })
    expect(fieldMessages(['title-too-long'])).toEqual({ title: ERROR_MESSAGES['title-too-long'] })
    expect(fieldMessages(['due-invalid'])).toEqual({ due: ERROR_MESSAGES['due-invalid'] })
    expect(fieldMessages([])).toEqual({})
    expect(ERROR_FIELD['title-too-long']).toBe('title')
  })
})

describe('checkNew', () => {
  const future = '2026-11-16T15:00'
  const past = '2026-11-15T09:00'

  it('builds the input and passes valid values', () => {
    const result = checkNew({ title: ' Essay ', subject: '', due: future }, NOW, false)
    expect(result.input).toEqual({ title: ' Essay ', subject: '', dueAt: localInputToInstant(future) })
    expect(result.errors).toEqual([])
  })

  it('reports an empty due as due-invalid', () => {
    expect(checkNew({ title: 'Essay', subject: '', due: '' }, NOW, false).errors).toEqual([
      'due-invalid',
    ])
  })

  it('drops due-in-past only when past due times are allowed', () => {
    const values = { title: 'Essay', subject: '', due: past }
    expect(checkNew(values, NOW, false).errors).toEqual(['due-in-past'])
    expect(checkNew(values, NOW, true).errors).toEqual([])
  })
})

describe('checkEdit', () => {
  it('gives an empty patch for unchanged values', () => {
    const task = openTask(NOW_MS + 3 * HOUR_MS)
    expect(checkEdit(task, valuesOf(task), NOW)).toEqual({ patch: {}, errors: [] })
  })

  it('holds only the changed, trimmed fields', () => {
    const task = openTask(NOW_MS + 3 * HOUR_MS)
    const values = { ...valuesOf(task), title: '  Essay final ', subject: ' History ' }
    expect(checkEdit(task, values, NOW)).toEqual({ patch: { title: 'Essay final' }, errors: [] })
  })

  it('leaves dueAt out for a haunted task', () => {
    const task = openTask(NOW_MS - 2 * DAY_MS)
    const values = { ...valuesOf(task), due: '2026-11-20T10:00' }
    expect(checkEdit(task, values, NOW).patch).toEqual({})
  })

  it('adds a changed due for an active task and validates it', () => {
    const task = openTask(NOW_MS + 3 * HOUR_MS)
    const later = '2026-11-20T10:00'
    expect(checkEdit(task, { ...valuesOf(task), due: later }, NOW)).toEqual({
      patch: { dueAt: localInputToInstant(later) },
      errors: [],
    })
    expect(checkEdit(task, { ...valuesOf(task), due: 'nope' }, NOW)).toEqual({
      patch: { dueAt: '' },
      errors: ['due-invalid'],
    })
  })
})
