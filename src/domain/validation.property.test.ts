// Property tests for task input validation.
//
// The oracle below is written independently of validation.ts: it trims with
// String.prototype.trim, counts code points with Array.from, and classifies
// `dueAt` from how the generator built it instead of by parsing it.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { TaskInputError } from './types.ts'
import { formatInstant, parseInstant } from './instant.ts'
import { validateTaskInput } from './validation.ts'
import {
  NUM_RUNS,
  arbInstant,
  arbInvalidInstant,
  arbOffsetMinutes,
  arbSubject,
  arbTitle,
} from './test-arbitraries.ts'

const DAY = 86_400_000

/** How the generated `dueAt` relates to `now`. */
type DueCase =
  | { readonly kind: 'before' | 'at' | 'after'; readonly deltaMs: number; readonly offsetMinutes: number }
  | { readonly kind: 'invalid'; readonly value: string }

const arbDueCase: fc.Arbitrary<DueCase> = fc.oneof(
  fc.record({
    kind: fc.constant('before' as const),
    deltaMs: fc.oneof(fc.constant(-1), fc.integer({ min: -10 * DAY, max: -1 })),
    offsetMinutes: arbOffsetMinutes,
  }),
  fc.record({
    kind: fc.constant('at' as const),
    deltaMs: fc.constant(0),
    offsetMinutes: arbOffsetMinutes,
  }),
  fc.record({
    kind: fc.constant('after' as const),
    deltaMs: fc.oneof(fc.constant(1), fc.integer({ min: 1, max: 10 * DAY })),
    offsetMinutes: arbOffsetMinutes,
  }),
  fc.record({
    kind: fc.constant('invalid' as const),
    value: arbInvalidInstant,
  }),
)

/** Code point length counted with Array.from (independent of validation.ts). */
function oracleLength(value: string | undefined): number {
  return Array.from((value ?? '').trim()).length
}

/** Expected error list in the fixed order title, subject, due. */
function oracleErrors(
  title: string,
  subject: string | undefined,
  due: DueCase,
): TaskInputError[] {
  const expected: TaskInputError[] = []
  const titleLength = oracleLength(title)
  if (titleLength === 0) expected.push('title-empty')
  if (titleLength > 80) expected.push('title-too-long')
  if (oracleLength(subject) > 40) expected.push('subject-too-long')
  if (due.kind === 'invalid') expected.push('due-invalid')
  if (due.kind === 'before') expected.push('due-in-past')
  return expected
}

describe('validateTaskInput (property)', () => {
  // Feature: domain-core, Property 13: Validation matches the field rules
  // **Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**
  it('returns exactly the errors given by the field rules, in fixed order', () => {
    fc.assert(
      fc.property(arbTitle, arbSubject, arbInstant, arbDueCase, (title, subject, now, due) => {
        const nowMs = parseInstant(now)
        expect(nowMs).not.toBeNull()
        const dueAt =
          due.kind === 'invalid'
            ? due.value
            : formatInstant((nowMs as number) + due.deltaMs, due.offsetMinutes)

        const input = subject === undefined ? { id: 't', title, dueAt } : { id: 't', title, subject, dueAt }
        expect(validateTaskInput(input, now)).toEqual(oracleErrors(title, subject, due))
      }),
      { numRuns: NUM_RUNS },
    )
  })
})
