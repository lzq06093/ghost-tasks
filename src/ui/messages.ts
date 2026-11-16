// English texts of the Task_Form (Requirement 7.1, D8) and the map from a
// domain error code to the form field it belongs to.

import { SUBJECT_MAX_LENGTH, TITLE_MAX_LENGTH } from '../domain/index.ts'
import type { TaskInputError } from '../domain/index.ts'

export type FormField = 'title' | 'subject' | 'due'

/** One friendly message per domain error code; the limits come from the domain. */
export const ERROR_MESSAGES: Readonly<Record<TaskInputError, string>> = {
  'title-empty': 'Give your task a title.',
  'title-too-long': `Keep the title to ${TITLE_MAX_LENGTH} characters or fewer.`,
  'subject-too-long': `Keep the subject to ${SUBJECT_MAX_LENGTH} characters or fewer.`,
  'due-invalid': 'Pick a valid due date and time.',
  'due-in-past': 'Pick a due time that is not in the past.',
}

/** The field each error code is shown next to. */
export const ERROR_FIELD: Readonly<Record<TaskInputError, FormField>> = {
  'title-empty': 'title',
  'title-too-long': 'title',
  'subject-too-long': 'subject',
  'due-invalid': 'due',
  'due-in-past': 'due',
}

/** Shown when an action returns false after validation passed (D8). */
export const SAVE_FAILED_MESSAGE = 'Could not save. Please check the fields and try again.'

/** Shown under the disabled Due field of a haunted task (Requirement 6.4). */
export const HAUNTED_DUE_NOTE = 'Overdue tasks keep their due time.'

/** Message per field; the first error of a field wins. Valid fields are absent. */
export function fieldMessages(
  errors: readonly TaskInputError[],
): Partial<Record<FormField, string>> {
  const messages: Partial<Record<FormField, string>> = {}
  for (const error of errors) {
    const field = ERROR_FIELD[error]
    if (messages[field] === undefined) {
      messages[field] = ERROR_MESSAGES[error]
    }
  }
  return messages
}
