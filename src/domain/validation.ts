// Validation of task input and task patches. Pure functions: the current
// time is passed in as `now` and never read from the platform.

import type { NewTaskInput, TaskInputError, TaskPatch } from './types.ts'
import { SUBJECT_MAX_LENGTH, TITLE_MAX_LENGTH } from './constants.ts'
import { parseInstant } from './instant.ts'

/** Number of Unicode code points, so an astral character counts as 1. */
export function codePointLength(value: string): number {
  return [...value].length
}

/** Trimmed string, or '' when value is not a string (DD5). */
export function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function titleErrors(title: unknown, errors: TaskInputError[]): void {
  const length = codePointLength(normalizeText(title))
  if (length === 0) {
    errors.push('title-empty')
  } else if (length > TITLE_MAX_LENGTH) {
    errors.push('title-too-long')
  }
}

function subjectErrors(subject: unknown, errors: TaskInputError[]): void {
  if (codePointLength(normalizeText(subject)) > SUBJECT_MAX_LENGTH) {
    errors.push('subject-too-long')
  }
}

function dueErrors(dueAt: unknown, now: string, errors: TaskInputError[]): void {
  const dueMs = typeof dueAt === 'string' ? parseInstant(dueAt) : null
  if (dueMs === null) {
    errors.push('due-invalid')
    return
  }
  // An invalid `now` skips the past check; the operations reject it on their own.
  const nowMs = typeof now === 'string' ? parseInstant(now) : null
  if (nowMs !== null && dueMs < nowMs) {
    errors.push('due-in-past')
  }
}

/** Error codes in this fixed order: title, subject, due. Empty array = valid. */
export function validateTaskInput(input: NewTaskInput, now: string): TaskInputError[] {
  const errors: TaskInputError[] = []
  titleErrors(input.title, errors)
  subjectErrors(input.subject, errors)
  dueErrors(input.dueAt, now, errors)
  return errors
}

/** Validates only the keys present in the patch (Object.hasOwn). */
export function validateTaskPatch(patch: TaskPatch, now: string): TaskInputError[] {
  const errors: TaskInputError[] = []
  if (Object.hasOwn(patch, 'title')) {
    titleErrors(patch.title, errors)
  }
  if (Object.hasOwn(patch, 'subject')) {
    // A present `subject: undefined` normalizes to '' and is valid.
    subjectErrors(patch.subject, errors)
  }
  if (Object.hasOwn(patch, 'dueAt')) {
    dueErrors(patch.dueAt, now, errors)
  }
  return errors
}
