import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  DAY_MS,
  MINUTE_MS,
  parseInstant,
  taskStatus,
  validateTaskInput,
  validateTaskPatch,
} from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import {
  NUM_RUNS,
  arbInstant,
  arbSpellingOf,
  arbSubject,
  arbTask,
  arbTitle,
} from '../domain/test-arbitraries.ts'
import { instantToLocalInput, localInputToInstant, toLocalInstant } from '../state/index.ts'
import { checkEdit, checkNew, valuesOf } from './form-logic.ts'
import type { FormValues } from './form-logic.ts'

function msOf(instant: string): number {
  const ms = parseInstant(instant)
  if (ms === null) {
    throw new Error(`test: invalid instant ${instant}`)
  }
  return ms
}

/** Offsets from App_Now around zero, so past and future due values both occur. */
const arbDueDeltaMs: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, -MINUTE_MS, MINUTE_MS, -DAY_MS, DAY_MS),
  fc.integer({ min: -5 * DAY_MS, max: 5 * DAY_MS }),
)

/** Due input strings: valid local values near nowMs or anywhere, and invalid ones. */
function arbDue(nowMs: number): fc.Arbitrary<string> {
  return fc.oneof(
    { arbitrary: arbDueDeltaMs.map((delta) => instantToLocalInput(toLocalInstant(nowMs + delta)) ?? ''), weight: 4 },
    { arbitrary: arbInstant.map((instant) => instantToLocalInput(instant) ?? ''), weight: 2 },
    {
      arbitrary: fc.constantFrom('', '2026-02-30T10:00', '2026-11-16T24:00', '2026-11-16 10:00', 'soon'),
      weight: 1,
    },
    { arbitrary: fc.string({ maxLength: 20 }), weight: 1 },
  )
}

const arbSubjectText: fc.Arbitrary<string> = arbSubject.map((subject) => subject ?? '')

/** App_Now and raw form values for a new task. */
const arbNewCase: fc.Arbitrary<[string, FormValues]> = arbInstant.chain((now) =>
  fc.tuple(
    fc.constant(now),
    fc.record({ title: arbTitle, subject: arbSubjectText, due: arbDue(msOf(now)) }),
  ),
)

/** An open task and an App_Now that is often close to its dueAt. */
const arbOpenTaskAndNow: fc.Arbitrary<[Task, string]> = arbTask
  .map((task): Task => ({ ...task, completedAt: null }))
  .chain((task) =>
    fc.tuple(
      fc.constant(task),
      fc.oneof(arbInstant, arbDueDeltaMs.chain((delta) => arbSpellingOf(msOf(task.dueAt) + delta))),
    ),
  )

/** Edit values where each field is kept, re-padded or replaced. */
function arbEditValues(task: Task, now: string): fc.Arbitrary<FormValues> {
  const before = valuesOf(task)
  return fc.record({
    title: fc.oneof(fc.constant(before.title), fc.constant(` ${before.title}\t`), arbTitle),
    subject: fc.oneof(fc.constant(before.subject), fc.constant(`  ${before.subject} `), arbSubjectText),
    due: fc.oneof(fc.constant(before.due), arbDue(msOf(now))),
  })
}

const arbEditCase: fc.Arbitrary<[Task, string, FormValues]> = arbOpenTaskAndNow.chain(([task, now]) =>
  fc.tuple(fc.constant(task), fc.constant(now), arbEditValues(task, now)),
)

describe('form logic properties', () => {
  // Feature: task-list, Property 5: New-task check matches domain validation
  it('checkNew matches domain validation', () => {
    /** **Validates: Requirements 5.2, 7.3, 9.3** */
    fc.assert(
      fc.property(arbNewCase, fc.boolean(), ([now, values], allowPast) => {
        const { input, errors } = checkNew(values, now, allowPast)
        const dueAt = localInputToInstant(values.due) ?? ''
        expect(input).toEqual({ title: values.title, subject: values.subject, dueAt })

        const domainErrors = validateTaskInput({ ...input, id: '' }, now)
        const expected = allowPast ? domainErrors.filter((e) => e !== 'due-in-past') : domainErrors
        expect(errors).toEqual(expected)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: task-list, Property 6: Edit patch holds exactly the changed fields
  it('checkEdit patch holds exactly the changed fields', () => {
    /** **Validates: Requirements 6.2, 6.3, 6.4** */
    fc.assert(
      fc.property(arbEditCase, ([task, now, values]) => {
        const before = valuesOf(task)
        const haunted = taskStatus(task, now) === 'haunted'
        const { patch, errors } = checkEdit(task, values, now)

        const expectedKeys: string[] = []
        if (values.title.trim() !== before.title.trim()) expectedKeys.push('title')
        if (values.subject.trim() !== before.subject.trim()) expectedKeys.push('subject')
        if (!haunted && values.due !== before.due) expectedKeys.push('dueAt')
        expect(Object.keys(patch).sort()).toEqual(expectedKeys.sort())

        if (haunted) expect(Object.hasOwn(patch, 'dueAt')).toBe(false)
        if (patch.title !== undefined) expect(patch.title).toBe(values.title.trim())
        if (patch.subject !== undefined) expect(patch.subject).toBe(values.subject.trim())
        if (patch.dueAt !== undefined) expect(patch.dueAt).toBe(localInputToInstant(values.due) ?? '')

        expect(errors).toEqual(validateTaskPatch(patch, now))
        expect(checkEdit(task, before, now).patch).toEqual({})
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
