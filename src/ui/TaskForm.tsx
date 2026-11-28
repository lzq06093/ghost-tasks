// Add and edit form of a task inside the shared Modal (Requirements 5, 6, 7
// and 9; design "Behaviour"). Validation is the domain's, through
// form-logic.ts; this component only shows the result and calls the action.

import { useId, useRef, useState } from 'react'
import type { FormEvent, JSX, RefObject } from 'react'
import { taskStatus } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import { nextFullHourInput, useAppState } from '../state/index.ts'
import { FOCUS_RING, INPUT, PILL, SECONDARY_PILL } from './classes.ts'
import { checkEdit, checkNew, valuesOf } from './form-logic.ts'
import type { FormValues } from './form-logic.ts'
import { fieldMessages, HAUNTED_DUE_NOTE, SAVE_FAILED_MESSAGE } from './messages.ts'
import type { FormField } from './messages.ts'
import { Modal } from './Modal.tsx'

export type TaskFormMode = { readonly kind: 'add' } | { readonly kind: 'edit'; readonly task: Task }

export interface TaskFormProps {
  readonly mode: TaskFormMode
  /** Called once the dialog has closed (Save, Cancel or Escape). */
  readonly onClose: () => void
}

const FIELD_ORDER: readonly FormField[] = ['title', 'subject', 'due']

/** Space-separated ids for aria-describedby, or undefined when there are none. */
function describedBy(...ids: (string | false)[]): string | undefined {
  const list = ids.filter((id): id is string => id !== false)
  return list.length > 0 ? list.join(' ') : undefined
}

export function TaskForm({ mode, onClose }: TaskFormProps): JSX.Element {
  const { now, demoMode, addTask, updateTask, addTaskBackdated } = useAppState()
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const subjectRef = useRef<HTMLInputElement>(null)
  const dueRef = useRef<HTMLInputElement>(null)
  const fieldRefs: Record<FormField, RefObject<HTMLInputElement | null>> = {
    title: titleRef,
    subject: subjectRef,
    due: dueRef,
  }

  // Initial values are taken once, when the form opens (5.1, 6.1, D7).
  const [values, setValues] = useState<FormValues>(() =>
    mode.kind === 'add'
      ? { title: '', subject: '', due: nextFullHourInput(now) }
      : valuesOf(mode.task),
  )
  const [messages, setMessages] = useState<Partial<Record<FormField, string>>>({})
  const [saveFailed, setSaveFailed] = useState(false)
  // DEMO-ONLY (GT-06 D1): state of the "Allow past due time (demo)" checkbox.
  const [allowPast, setAllowPast] = useState(false)

  // DEMO-ONLY (GT-06 D1): the checkbox exists only in the add form in Demo_Mode (9.1, 9.2).
  const showDemoCheckbox = mode.kind === 'add' && demoMode
  // Re-read on each render, so a task that turns haunted while open locks Due (6.4).
  const haunted = mode.kind === 'edit' && taskStatus(mode.task, now) === 'haunted'

  const ids = {
    heading: `${id}-heading`,
    title: `${id}-title`,
    subject: `${id}-subject`,
    due: `${id}-due`,
    demo: `${id}-demo`,
    note: `${id}-due-note`,
  }
  const messageId = (field: FormField): string => `${id}-${field}-message`

  function setField(field: FormField, value: string): void {
    setValues((previous) => ({ ...previous, [field]: value }))
  }

  function close(): void {
    dialogRef.current?.close()
  }

  /** Shows the errors; true when there were none. Focuses the first invalid field (D16). */
  function showErrors(errors: Parameters<typeof fieldMessages>[0]): boolean {
    const next = fieldMessages(errors)
    setMessages(next)
    const first = FIELD_ORDER.find((field) => next[field] !== undefined)
    if (first !== undefined) {
      fieldRefs[first].current?.focus()
      return false
    }
    return true
  }

  function onSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    setSaveFailed(false)
    let accepted: boolean
    if (mode.kind === 'add') {
      const pastAllowed = showDemoCheckbox && allowPast
      const { input, errors } = checkNew(values, now, pastAllowed)
      if (!showErrors(errors)) return
      // DEMO-ONLY (GT-06 D1): the checked checkbox submits through Backdated_Add (9.3).
      accepted = pastAllowed ? addTaskBackdated(input) : addTask(input)
    } else {
      const { patch, errors } = checkEdit(mode.task, values, now)
      if (Object.keys(patch).length === 0) {
        // Nothing changed: close without an action (D9).
        close()
        return
      }
      if (!showErrors(errors)) return
      accepted = updateTask(mode.task.id, patch)
    }
    if (accepted) {
      close()
    } else {
      setSaveFailed(true) // D8
    }
  }

  const fieldProps = (field: FormField) => {
    const message = messages[field]
    return {
      id: ids[field],
      value: values[field],
      onChange: (event: { currentTarget: HTMLInputElement }) =>
        setField(field, event.currentTarget.value),
      'aria-invalid': message !== undefined ? true : undefined,
      className: INPUT,
    }
  }

  const messageParagraph = (field: FormField): JSX.Element => (
    <p id={messageId(field)} aria-live="polite" className="text-sm text-[#FF9EB5]">
      {messages[field] ?? ''}
    </p>
  )

  const hasMessage = (field: FormField): boolean => messages[field] !== undefined

  return (
    <Modal labelledBy={ids.heading} initialFocus={titleRef} onClose={onClose} dialogRef={dialogRef}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <h2 id={ids.heading} className="text-xl font-bold">
          {mode.kind === 'add' ? 'Add task' : 'Edit task'}
        </h2>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.title} className="font-semibold">
            Title
          </label>
          {/* No maxLength: the domain counts code points, maxLength counts UTF-16 units (D10). */}
          <input
            ref={titleRef}
            type="text"
            autoComplete="off"
            {...fieldProps('title')}
            aria-describedby={describedBy(hasMessage('title') && messageId('title'))}
          />
          {messageParagraph('title')}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.subject} className="font-semibold">
            Subject (optional)
          </label>
          <input
            ref={subjectRef}
            type="text"
            autoComplete="off"
            {...fieldProps('subject')}
            aria-describedby={describedBy(hasMessage('subject') && messageId('subject'))}
          />
          {messageParagraph('subject')}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.due} className="font-semibold">
            Due
          </label>
          <input
            ref={dueRef}
            type="datetime-local"
            disabled={haunted}
            {...fieldProps('due')}
            aria-describedby={describedBy(
              haunted && ids.note,
              hasMessage('due') && messageId('due'),
            )}
          />
          {haunted && (
            <p id={ids.note} className="text-sm text-[#A99FCB]">
              {HAUNTED_DUE_NOTE}
            </p>
          )}
          {messageParagraph('due')}
        </div>

        {/* DEMO-ONLY (GT-06 D1): lets a demo add a task that is already overdue. */}
        {showDemoCheckbox && (
          <div className="flex items-center gap-2">
            <input
              id={ids.demo}
              type="checkbox"
              checked={allowPast}
              onChange={(event) => setAllowPast(event.currentTarget.checked)}
              className={`size-5 accent-[#FF8A2B] ${FOCUS_RING}`}
            />
            <label htmlFor={ids.demo}>Allow past due time (demo)</label>
          </div>
        )}

        <p aria-live="polite" className="text-sm text-[#FF9EB5]">
          {saveFailed ? SAVE_FAILED_MESSAGE : ''}
        </p>

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={SECONDARY_PILL} onClick={close}>
            Cancel
          </button>
          <button type="submit" className={PILL}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}
