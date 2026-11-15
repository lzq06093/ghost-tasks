// Day history helpers. Pure functions over sorted DayRecord arrays.
// Dates are YYYY-MM-DD with a four-digit year, so plain string comparison
// orders them chronologically.

import type { DayCountField, DayRecord } from './types.ts'
import { HISTORY_LIMIT } from './constants.ts'

/** A record for `date` with all counts at 0. */
export function emptyDayRecord(date: string): DayRecord {
  return { date, onTime: 0, late: 0, newGhosts: 0 }
}

/** The record for `date`, or undefined when the history has none. */
export function findDayRecord(
  history: readonly DayRecord[],
  date: string,
): DayRecord | undefined {
  return history.find((record) => record.date === date)
}

/** A Good_Day has at least one on-time completion and no new ghosts. */
export function isGoodDay(record: DayRecord): boolean {
  return record.onTime >= 1 && record.newGhosts === 0
}

/**
 * Returns a new history, sorted by date ascending with one record per date,
 * where `field` of the record for `date` is increased by `amount` (a positive
 * integer). Creates the record with emptyDayRecord(date) when it is missing.
 * Assumes `history` is sorted with unique dates. Does not apply the
 * History_Limit.
 */
export function addToDayRecord(
  history: readonly DayRecord[],
  date: string,
  field: DayCountField,
  amount: number,
): DayRecord[] {
  const result = history.slice()
  const index = result.findIndex((record) => record.date >= date)

  if (index !== -1 && result[index].date === date) {
    const existing = result[index]
    result[index] = { ...existing, [field]: existing[field] + amount }
    return result
  }

  const created: DayRecord = { ...emptyDayRecord(date), [field]: amount }
  if (index === -1) {
    result.push(created)
  } else {
    result.splice(index, 0, created)
  }
  return result
}

/**
 * Keeps the HISTORY_LIMIT records with the most recent dates (D11).
 * Assumes sorted input. Always returns a copy.
 */
export function applyHistoryLimit(history: readonly DayRecord[]): DayRecord[] {
  return history.slice(-HISTORY_LIMIT)
}
