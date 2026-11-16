// Turns raw Task_Form values into domain input. No business rules live here:
// validation is the domain's validateTaskInput and validateTaskPatch.

import { taskStatus, validateTaskInput, validateTaskPatch } from '../domain/index.ts'
import type { NewTaskInput, Task, TaskInputError, TaskPatch } from '../domain/index.ts'
import { instantToLocalInput, localInputToInstant } from '../state/index.ts'

/** Raw input strings of the form; `due` is a 'YYYY-MM-DDTHH:MM' value or ''. */
export interface FormValues {
  readonly title: string
  readonly subject: string
  readonly due: string
}

export interface NewTaskCheck {
  readonly input: Omit<NewTaskInput, 'id'>
  readonly errors: TaskInputError[]
}

export interface EditCheck {
  readonly patch: TaskPatch
  readonly errors: TaskInputError[]
}

/** Prefilled values of the edit form (Requirement 6.1). */
export function valuesOf(task: Task): FormValues {
  return {
    title: task.title,
    subject: task.subject,
    due: instantToLocalInput(task.dueAt) ?? '',
  }
}

/** Unconvertible due values become '', which the domain reports as due-invalid. */
function dueInstantOf(due: string): string {
  return localInputToInstant(due) ?? ''
}

/**
 * Input for addTask and its errors at now (Requirement 5.2). The id is left
 * out; the provider makes it, and validateTaskInput ignores it (D21).
 * With allowPast (demo only), due-in-past is dropped (Requirement 9.3).
 */
export function checkNew(values: FormValues, now: string, allowPast: boolean): NewTaskCheck {
  const input: Omit<NewTaskInput, 'id'> = {
    title: values.title,
    subject: values.subject,
    dueAt: dueInstantOf(values.due),
  }
  const errors = validateTaskInput({ ...input, id: '' }, now).filter(
    (error) => !(allowPast && error === 'due-in-past'),
  )
  return { input, errors }
}

/**
 * Patch with only the changed fields and its errors at now (Requirement 6.2).
 * Title and subject are compared trimmed. A haunted task never gets dueAt
 * (Requirement 6.4, domain D13). An empty patch means "nothing changed" (D9).
 * Throws RangeError when now is not a Valid_Instant, like taskStatus.
 */
export function checkEdit(task: Task, values: FormValues, now: string): EditCheck {
  const before = valuesOf(task)
  const patch: { title?: string; subject?: string; dueAt?: string } = {}
  const title = values.title.trim()
  if (title !== before.title.trim()) {
    patch.title = title
  }
  const subject = values.subject.trim()
  if (subject !== before.subject.trim()) {
    patch.subject = subject
  }
  if (taskStatus(task, now) !== 'haunted' && values.due !== before.due) {
    patch.dueAt = dueInstantOf(values.due)
  }
  return { patch, errors: validateTaskPatch(patch, now) }
}
