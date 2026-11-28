// Confirmation before a delete (Requirement 8.1 to 8.3). Cancel has the
// initial focus, so Enter right after opening never deletes.

import { useId, useRef } from 'react'
import type { JSX } from 'react'
import type { Task } from '../domain/index.ts'
import { useAppState } from '../state/index.ts'
import { PILL, SECONDARY_PILL } from './classes.ts'
import { Modal } from './Modal.tsx'

export interface DeleteDialogProps {
  readonly task: Task
  /** Called after a successful delete, before the dialog closes (8.5). */
  readonly onDeleted: () => void
  /** Called once the dialog has closed (Cancel, Delete or Escape). */
  readonly onClose: () => void
}

export function DeleteDialog({ task, onDeleted, onClose }: DeleteDialogProps): JSX.Element {
  const { deleteTask } = useAppState()
  const textId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  function onDelete(): void {
    if (deleteTask(task.id)) onDeleted()
    dialogRef.current?.close()
  }

  return (
    <Modal labelledBy={textId} initialFocus={cancelRef} onClose={onClose} dialogRef={dialogRef}>
      {/* Curly quotes as escapes keep the source ASCII (D17). */}
      <p id={textId} className="text-lg font-semibold">
        {`Delete \u201C${task.title}\u201D? This cannot be undone.`}
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button
          ref={cancelRef}
          type="button"
          className={SECONDARY_PILL}
          onClick={() => dialogRef.current?.close()}
        >
          Cancel
        </button>
        <button type="button" className={PILL} onClick={onDelete}>
          Delete
        </button>
      </div>
    </Modal>
  )
}
