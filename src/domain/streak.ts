// Streak of consecutive Good_Days (Requirement 10, D8). Pure function.

import type { DayRecord } from './types.ts'
import { parseLocalDate, previousLocalDate } from './calendar.ts'
import { isGoodDay } from './history.ts'

/**
 * Number of consecutive Good_Days ending at the starting day.
 * 0 when today is not a valid YYYY-MM-DD date (Requirement 10.5).
 *
 * Starting day (D8): today when today's record is a Good_Day; none (result 0)
 * when today's record has new ghosts; otherwise yesterday. Each counted day is
 * a distinct date with its own record, so the result never exceeds
 * history.length (Requirement 10.6).
 */
export function computeStreak(history: readonly DayRecord[], today: string): number {
  if (parseLocalDate(today) === null) {
    return 0
  }

  const byDate = new Map<string, DayRecord>()
  for (const record of history) {
    byDate.set(record.date, record)
  }

  const todayRecord = byDate.get(today)
  let start: string | null
  if (todayRecord !== undefined && todayRecord.newGhosts > 0) {
    return 0
  } else if (todayRecord !== undefined && isGoodDay(todayRecord)) {
    start = today
  } else {
    start = previousLocalDate(today)
  }

  let count = 0
  let date = start
  while (date !== null) {
    const record = byDate.get(date)
    if (record === undefined || !isGoodDay(record)) {
      break
    }
    count += 1
    date = previousLocalDate(date)
  }
  return count
}
