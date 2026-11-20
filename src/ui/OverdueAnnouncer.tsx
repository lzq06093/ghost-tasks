// Overdue_Announcer (GT-09, Requirement 2, D5, D11, D15): a hidden polite
// live region that reports tasks newly in the Overdue_Set. Compares the ids
// of `ghosts` with those of the previous render; the first render and every
// new Load_Result (Back to real time) only set the baseline (2.2).

import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import type { TaskId } from '../domain/index.ts'
import { useAppState } from '../state/index.ts'
import { overdueAnnouncementText } from './overdue-announcement.ts'

/** The Overdue_Set of the previous render and the Load_Result it came with. */
interface PreviousRender {
  readonly ids: ReadonlySet<TaskId>
  readonly loadKey: unknown
}

/** The text on screen; `token` only grows, so a repeated text is a new node (D11). */
interface Said {
  readonly text: string
  readonly token: number
}

export function OverdueAnnouncer(): JSX.Element {
  const { ghosts, state, loadResult } = useAppState()
  const previousRef = useRef<PreviousRender | null>(null)
  const [said, setSaid] = useState<Said>({ text: '', token: 0 })

  useEffect(() => {
    const titleById = new Map(state.tasks.map((task) => [task.id, task.title]))
    const current = new Map<TaskId, string>()
    for (const ghost of ghosts) {
      // `ghosts` derives from the same tasks, so the lookup always hits;
      // the check only keeps undefined out of the map.
      const title = titleById.get(ghost.taskId)
      if (title !== undefined) current.set(ghost.taskId, title)
    }
    const previous = previousRef.current
    previousRef.current = { ids: new Set(current.keys()), loadKey: loadResult }
    // First render or a new Load_Result: take this set as the baseline (2.2).
    // Under StrictMode the second mount run sees the same ids and says nothing.
    if (previous === null || !Object.is(previous.loadKey, loadResult)) return
    const text = overdueAnnouncementText(previous.ids, current)
    if (text !== '') setSaid((old) => ({ text, token: old.token + 1 }))
  }, [ghosts, state.tasks, loadResult])

  // Present from the first render with empty text (2.5). The title is a text
  // child, so markup in a title stays literal text (2.4).
  return (
    <p role="status" className="sr-only" data-slot="overdue-announcer">
      <span key={said.token}>{said.text}</span>
    </p>
  )
}
