// One rounded Task_Card (Requirement 3). Every value is rendered as React
// text. The Status_Text states the status in words, so the blush colour of an
// overdue task is never the only signal.

import type { JSX } from 'react'
import type { Task, TaskId } from '../domain/index.ts'
import { CARD, PILL } from './classes.ts'
import { dueLabel, statusLine } from './format.ts'

export interface TaskCardProps {
  readonly task: Task
  /** App_Now as a Local_Instant. */
  readonly now: string
  /** The opener is the pressed button, so focus can return to it (10.3). */
  readonly onEdit: (id: TaskId, opener: HTMLElement) => void
  readonly onDelete: (id: TaskId, opener: HTMLElement) => void
  readonly onComplete: (id: TaskId) => void
}

export function TaskCard({ task, now, onEdit, onDelete, onComplete }: TaskCardProps): JSX.Element {
  const status = statusLine(task, now)
  // Open_Tasks are active or haunted; done and exorcised keep only Delete (3.6).
  const isOpen = status.tone !== 'done'
  const statusClass =
    status.tone === 'overdue' ? 'text-sm font-semibold text-[#FF9EB5]' : 'text-sm font-semibold'

  return (
    <li className={CARD}>
      <p className="text-lg font-semibold">{task.title}</p>
      {task.subject !== '' && <p className="text-sm text-[#A99FCB]">{task.subject}</p>}
      <p className="text-sm text-[#A99FCB]">
        <time dateTime={task.dueAt}>{dueLabel(task.dueAt, now)}</time>
      </p>
      <p className={statusClass}>{status.text}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {isOpen && (
          <button
            type="button"
            className={PILL}
            aria-label={`Complete ${task.title}`}
            onClick={() => onComplete(task.id)}
          >
            Complete
          </button>
        )}
        {isOpen && (
          <button
            type="button"
            className={PILL}
            aria-label={`Edit ${task.title}`}
            onClick={(event) => onEdit(task.id, event.currentTarget)}
          >
            Edit
          </button>
        )}
        <button
          type="button"
          className={PILL}
          aria-label={`Delete ${task.title}`}
          onClick={(event) => onDelete(task.id, event.currentTarget)}
        >
          Delete
        </button>
      </div>
    </li>
  )
}
