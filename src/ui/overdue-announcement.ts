// Overdue_Announcer text (GT-09, Requirement 2, D5, D8, D17): a pure
// comparison of the previous and the current Overdue_Set. Imports only the
// domain barrel; no browser globals and no clock.
import type { TaskId } from '../domain/index.ts'

/**
 * `previous`: the Overdue_Set of the previous render.
 * `current`: the current Overdue_Set, each id mapped to its task title (D17).
 * '' when no id of `current` is missing from `previous` (2.3);
 * `${title} is now overdue` for one new id; `${n} tasks are now overdue` for n >= 2 (2.1).
 */
export function overdueAnnouncementText(
  previous: ReadonlySet<TaskId>,
  current: ReadonlyMap<TaskId, string>,
): string {
  const newTitles: string[] = []
  for (const [id, title] of current) {
    if (!previous.has(id)) newTitles.push(title)
  }
  if (newTitles.length === 0) return ''
  if (newTitles.length === 1) return `${newTitles[0]} is now overdue`
  return `${String(newTitles.length)} tasks are now overdue`
}
