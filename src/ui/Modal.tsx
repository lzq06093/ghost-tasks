// Native modal <dialog> shared by the Task_Form and the Delete_Dialog
// (Requirement 10.2). showModal() makes the rest of the page inert, so the
// focus trap is the browser's own. Escape, Cancel and Save all end in the
// dialog's `close` event, which calls onClose; the parent then restores focus
// (design "Closing").

import { useEffect } from 'react'
import type { JSX, ReactNode, RefObject } from 'react'
import { DIALOG } from './classes.ts'

export interface ModalProps {
  /** Id of the element that names the dialog. */
  readonly labelledBy: string
  /** Element that receives focus when the dialog opens. */
  readonly initialFocus: RefObject<HTMLElement | null>
  /** Called once the dialog has closed, by Escape or by dialog.close(). */
  readonly onClose: () => void
  /** Ref to the dialog, so the parent can call close(). */
  readonly dialogRef: RefObject<HTMLDialogElement | null>
  readonly children?: ReactNode
}

export function Modal({
  labelledBy,
  initialFocus,
  onClose,
  dialogRef,
  children,
}: ModalProps): JSX.Element {
  useEffect(() => {
    const el = dialogRef.current
    if (el === null) return
    // StrictMode runs this effect twice; a second showModal() would throw.
    if (!el.open) el.showModal()
    initialFocus.current?.focus()
    // No cleanup: closing here would fire `close` during StrictMode's
    // simulated unmount and make the parent drop the dialog.
  }, [dialogRef, initialFocus])

  return (
    <dialog ref={dialogRef} aria-labelledby={labelledBy} className={DIALOG} onClose={onClose}>
      {children}
    </dialog>
  )
}
