// The Task_Screen (Requirement 1): the heading row with the Demo_Pill, the
// Storage_Notice and the Overdue_Announcer (GT-09), the Graveyard_Scene
// (GT-07), the Status_Row (GT-08), the Task_List, the fixed Add_Button
// and at most one dialog. App only holds which dialog is open, where focus
// goes when it closes (design "Behaviour") and which card glows after a tap
// on its ghost (GT-07 8.7); every rule lives in the domain.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { JSX, MouseEvent } from 'react'
import type { TaskId } from './domain/index.ts'
import { useAppState } from './state/index.ts'
import { ADD_BUTTON } from './ui/classes.ts'
import { DeleteDialog } from './ui/DeleteDialog.tsx'
import { DemoPill } from './ui/DemoTimeControl.tsx'
import { GraveyardScene } from './ui/GraveyardScene.tsx'
import { OverdueAnnouncer } from './ui/OverdueAnnouncer.tsx'
import { StatusRow } from './ui/StatusRow.tsx'
import { StorageNotice } from './ui/StorageNotice.tsx'
import { TaskForm } from './ui/TaskForm.tsx'
import { TaskList } from './ui/TaskList.tsx'

type DialogState =
  | { readonly kind: 'none' }
  | { readonly kind: 'add' }
  | { readonly kind: 'edit' | 'delete'; readonly taskId: TaskId }

/** Where focus goes when the open dialog closes (10.3, 8.5). */
type FocusAfter = 'opener' | 'heading'

const NO_DIALOG: DialogState = { kind: 'none' }

/**
 * The Task_Card that glows after a tap on its Scene_Ghost (GT-07 8.7, D12).
 * Each tap gets a new token, so a second tap restarts the 1.2 s glow.
 */
interface Highlight {
  readonly taskId: TaskId
  readonly token: number
}

/** How long a card glows after a tap on its ghost, ms (Requirement 8.7). */
const HIGHLIGHT_MS = 1200

function App(): JSX.Element {
  const { state, now, ghosts, completeTask, fogHintSeen, markFogHintSeen } = useAppState()
  const [dialog, setDialog] = useState<DialogState>(NO_DIALOG)
  const openerRef = useRef<HTMLElement | null>(null)
  const focusAfterRef = useRef<FocusAfter>('opener')
  const headingRef = useRef<HTMLHeadingElement>(null)

  // A tap on a Scene_Ghost only lights up its card: UI state, no State_Context
  // action, no save, no scroll and no focus change (8.7, 8.8, D12).
  const [highlight, setHighlight] = useState<Highlight | null>(null)
  const tokenRef = useRef(0)
  const onGhostTap = useCallback((taskId: TaskId): void => {
    tokenRef.current += 1
    setHighlight({ taskId, token: tokenRef.current })
  }, [])
  useEffect(() => {
    if (highlight === null) {
      return undefined
    }
    const id = setTimeout(() => {
      setHighlight((current) => (current === highlight ? null : current))
    }, HIGHLIGHT_MS)
    return () => clearTimeout(id)
  }, [highlight])

  // The task of an edit or delete dialog, re-read from the state on each render.
  const dialogTask =
    dialog.kind === 'edit' || dialog.kind === 'delete'
      ? state.tasks.find((task) => task.id === dialog.taskId)
      : undefined
  const taskVanished = (dialog.kind === 'edit' || dialog.kind === 'delete') && dialogTask === undefined

  function openDialog(next: DialogState, opener: HTMLElement): void {
    openerRef.current = opener
    focusAfterRef.current = 'opener'
    setDialog(next)
  }

  /** Called by the dialog's `close` event (Save, Cancel, Delete or Escape). */
  const onDialogClosed = useCallback((): void => {
    setDialog(NO_DIALOG)
    const opener = openerRef.current
    openerRef.current = null
    if (focusAfterRef.current === 'heading' || opener === null || !opener.isConnected) {
      headingRef.current?.focus()
    } else {
      opener.focus()
    }
  }, [])

  // A task that vanished while its dialog was open (for example after
  // backToRealTime): drop the dialog during render, as React advises for state
  // derived from other state, and ask the effect below to focus the heading.
  const [headingFocusRequests, setHeadingFocusRequests] = useState(0)
  if (taskVanished) {
    setDialog(NO_DIALOG)
    setHeadingFocusRequests((count) => count + 1)
  }
  useEffect(() => {
    if (headingFocusRequests > 0) headingRef.current?.focus()
  }, [headingFocusRequests])

  function onAdd(event: MouseEvent<HTMLButtonElement>): void {
    openDialog({ kind: 'add' }, event.currentTarget)
  }

  function onEdit(taskId: TaskId, opener: HTMLElement): void {
    openDialog({ kind: 'edit', taskId }, opener)
  }

  function onDelete(taskId: TaskId, opener: HTMLElement): void {
    openDialog({ kind: 'delete', taskId }, opener)
  }

  function onComplete(taskId: TaskId): void {
    // The card leaves the open list, so focus moves to the heading (8.4, 8.5, D11).
    if (completeTask(taskId)) headingRef.current?.focus()
  }

  return (
    <div className="min-h-dvh bg-[#171230] font-sans text-[#EDE7FF]">
      <main className="mx-auto w-full max-w-xl px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))]">
        {/* The pill is a flex item beside the heading, so it covers nothing (GT-09 D9). */}
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h1 className="text-3xl font-bold">Ghost Tasks</h1>
          {/* DEMO-ONLY (GT-06 D1): badge while demo time is on. */}
          <DemoPill />
        </header>
        <StorageNotice />
        <OverdueAnnouncer />
        <GraveyardScene
          ghosts={ghosts}
          tasks={state.tasks}
          now={now}
          onGhostTap={onGhostTap}
          soulEnergy={state.soulEnergy}
          history={state.history}
          fogHintSeen={fogHintSeen}
          onFogHintSeen={markFogHintSeen}
        />
        <StatusRow />
        <TaskList
          tasks={state.tasks}
          now={now}
          headingRef={headingRef}
          onEdit={onEdit}
          onDelete={onDelete}
          onComplete={onComplete}
          highlightedId={highlight?.taskId ?? null}
        />
      </main>

      <button type="button" aria-label="Add task" className={ADD_BUTTON} onClick={onAdd}>
        +
      </button>

      {dialog.kind === 'add' && <TaskForm mode={{ kind: 'add' }} onClose={onDialogClosed} />}
      {dialog.kind === 'edit' && dialogTask !== undefined && (
        <TaskForm
          key={dialogTask.id}
          mode={{ kind: 'edit', task: dialogTask }}
          onClose={onDialogClosed}
        />
      )}
      {dialog.kind === 'delete' && dialogTask !== undefined && (
        <DeleteDialog
          key={dialogTask.id}
          task={dialogTask}
          onDeleted={() => {
            focusAfterRef.current = 'heading'
          }}
          onClose={onDialogClosed}
        />
      )}
    </div>
  )
}

export default App
