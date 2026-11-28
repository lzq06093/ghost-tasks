// One rounded Task_Card (Requirement 3). Every value is rendered as React
// text. The Status_Text states the status in words, so the blush colour of an
// overdue task and its Card_Ghost are never the only signal.
//
// Layout (GT-07 D22, D31): a header row with the round check circle on Open_Tasks,
// the text column, and the Card_Ghost at the right while the task is overdue;
// the Edit and Delete pills below. The check circle has the accessible name
// "Complete <title>" and calls the same onComplete as the GT-06 Complete pill
// it replaces. Done and exorcised cards keep only Delete (3.6).

import type { JSX } from 'react'
import { ghostKind, parseInstant } from '../domain/index.ts'
import type { Task, TaskId } from '../domain/index.ts'
import { CardGhost } from './CardGhost.tsx'
import { CARD, CARD_HIGHLIGHTED, CHECK_CIRCLE, CHECK_MARK, SECONDARY_PILL } from './classes.ts'
import { dueLabel, statusLine } from './format.ts'

export interface TaskCardProps {
  readonly task: Task
  /** App_Now as a Local_Instant. */
  readonly now: string
  /** The opener is the pressed button, so focus can return to it (10.3). */
  readonly onEdit: (id: TaskId, opener: HTMLElement) => void
  readonly onDelete: (id: TaskId, opener: HTMLElement) => void
  readonly onComplete: (id: TaskId) => void
  /** Lavender glow while the task's Scene_Ghost was just tapped (GT-07 8.7, D12). */
  readonly highlighted?: boolean
}

/** Mint, the Soul Energy colour: completing a task gives energy (GT-10d). About 10.8:1 on the card. */
const RING = '#9FF0D0'

/** 26 px ring with a 2 px mint stroke and a check mark that brightens on hover and focus. */
function CheckRing(): JSX.Element {
  return (
    <svg viewBox="0 0 26 26" width={26} height={26} aria-hidden="true" focusable="false" className="block">
      <circle cx={13} cy={13} r={12} fill="none" stroke={RING} strokeWidth={2} />
      <path
        d="M8 13.5 L11.5 17 L18 9.5"
        fill="none"
        stroke={RING}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={CHECK_MARK}
      />
    </svg>
  )
}

export function TaskCard({
  task,
  now,
  onEdit,
  onDelete,
  onComplete,
  highlighted = false,
}: TaskCardProps): JSX.Element {
  const status = statusLine(task, now)
  // Open_Tasks are active or haunted; done and exorcised keep only Delete (3.6).
  const isOpen = status.tone !== 'done'
  const overdue = status.tone === 'overdue'
  const statusClass = overdue ? 'text-sm font-semibold text-[#FF9EB5]' : 'text-sm font-semibold'
  // statusLine succeeded, so both instants parse; the Tier matches deriveGhosts at App_Now.
  const kind = overdue ? ghostKind((parseInstant(now) ?? 0) - (parseInstant(task.dueAt) ?? 0)) : null

  return (
    <li className={highlighted ? CARD_HIGHLIGHTED : CARD}>
      <div className="flex items-center gap-2">
        {isOpen && (
          <button
            type="button"
            className={CHECK_CIRCLE}
            aria-label={`Complete ${task.title}`}
            onClick={() => onComplete(task.id)}
          >
            <CheckRing />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold">{task.title}</p>
          {task.subject !== '' && <p className="text-sm text-[#A99FCB]">{task.subject}</p>}
          <p className="text-sm text-[#A99FCB]">
            <time dateTime={task.dueAt}>{dueLabel(task.dueAt, now)}</time>
          </p>
          <p className={statusClass}>{status.text}</p>
        </div>
        {kind !== null && <CardGhost kind={kind} />}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {isOpen && (
          <button
            type="button"
            className={SECONDARY_PILL}
            aria-label={`Edit ${task.title}`}
            onClick={(event) => onEdit(task.id, event.currentTarget)}
          >
            Edit
          </button>
        )}
        <button
          type="button"
          className={SECONDARY_PILL}
          aria-label={`Delete ${task.title}`}
          onClick={(event) => onDelete(task.id, event.currentTarget)}
        >
          Delete
        </button>
      </div>
    </li>
  )
}
