// The Task_List (Requirements 2 and 4): a focusable heading (D11), the empty
// texts, the sorted Open_Tasks and a closed Done_Group for Completed_Tasks (D5).

import type { JSX, RefObject } from 'react'
import type { Task, TaskId } from '../domain/index.ts'
import { FOCUS_RING } from './classes.ts'
import { groupTasks } from './order.ts'
import { TaskCard } from './TaskCard.tsx'

export interface TaskListProps {
  readonly tasks: readonly Task[]
  /** App_Now as a Local_Instant. */
  readonly now: string
  /** Receives focus after a delete or complete removes the focused card (8.5). */
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly onEdit: (id: TaskId, opener: HTMLElement) => void
  readonly onDelete: (id: TaskId, opener: HTMLElement) => void
  readonly onComplete: (id: TaskId) => void
  /** Task whose card glows because its Scene_Ghost was just tapped (GT-07 8.7). */
  readonly highlightedId?: TaskId | null
}

const CARD_LIST = 'mt-4 flex flex-col gap-3'
const EMPTY_TEXT = 'mt-4 text-[#A99FCB]'

export function TaskList({
  tasks,
  now,
  headingRef,
  onEdit,
  onDelete,
  onComplete,
  highlightedId = null,
}: TaskListProps): JSX.Element {
  const { open, completed } = groupTasks(tasks, now)
  const cardProps = { now, onEdit, onDelete, onComplete }

  return (
    <section aria-labelledby="task-list-heading" className="mt-6">
      <h2
        id="task-list-heading"
        ref={headingRef}
        tabIndex={-1}
        className={`text-xl font-semibold ${FOCUS_RING}`}
      >
        Tasks
      </h2>

      {tasks.length === 0 && (
        <div className={EMPTY_TEXT}>
          <p>No tasks yet. The graveyard is quiet tonight.</p>
          <p>Press + to add your first study task.</p>
        </div>
      )}
      {tasks.length > 0 && open.length === 0 && (
        <p className={EMPTY_TEXT}>All clear! No open tasks.</p>
      )}

      {open.length > 0 && (
        <ul className={CARD_LIST}>
          {open.map((task) => (
            <TaskCard key={task.id} task={task} highlighted={task.id === highlightedId} {...cardProps} />
          ))}
        </ul>
      )}

      {completed.length > 0 && (
        <details className="mt-6 border-t border-[#43377F] pt-4">
          <summary className={`min-h-11 cursor-pointer font-semibold ${FOCUS_RING}`}>
            Done ({completed.length})
          </summary>
          <ul className={CARD_LIST}>
            {completed.map((task) => (
              <TaskCard key={task.id} task={task} highlighted={task.id === highlightedId} {...cardProps} />
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
