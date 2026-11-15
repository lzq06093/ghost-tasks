import { describe, expect, it } from 'vitest'
import { daysFromCivil, formatLocalDate } from './calendar.ts'
import { HISTORY_LIMIT } from './constants.ts'
import {
  addToDayRecord,
  applyHistoryLimit,
  emptyDayRecord,
  findDayRecord,
  isGoodDay,
} from './history.ts'
import type { DayRecord } from './types.ts'

/** `count` consecutive records starting at the given date, with onTime = 1. */
function consecutiveHistory(
  year: number,
  month: number,
  day: number,
  count: number,
): DayRecord[] {
  const start = daysFromCivil(year, month, day)
  const history: DayRecord[] = []
  for (let i = 0; i < count; i += 1) {
    history.push({ ...emptyDayRecord(formatLocalDate(start + i)), onTime: 1 })
  }
  return history
}

describe('emptyDayRecord and findDayRecord', () => {
  it('creates a record with all counts at 0', () => {
    expect(emptyDayRecord('2025-10-31')).toStrictEqual({
      date: '2025-10-31',
      onTime: 0,
      late: 0,
      newGhosts: 0,
    })
  })

  it('finds a record by date and returns undefined when missing', () => {
    const history = consecutiveHistory(2025, 10, 30, 2)
    expect(findDayRecord(history, '2025-10-31')).toBe(history[1])
    expect(findDayRecord(history, '2025-11-01')).toBeUndefined()
  })
})

describe('addToDayRecord', () => {
  it('creates a missing record with zero counts on an empty history', () => {
    expect(addToDayRecord([], '2025-10-31', 'late', 1)).toStrictEqual([
      { date: '2025-10-31', onTime: 0, late: 1, newGhosts: 0 },
    ])
  })

  it('inserts a new record in date order: before, between and after', () => {
    const history: DayRecord[] = [
      emptyDayRecord('2025-10-10'),
      emptyDayRecord('2025-10-20'),
    ]

    const before = addToDayRecord(history, '2025-10-01', 'onTime', 1)
    expect(before.map((r) => r.date)).toStrictEqual([
      '2025-10-01',
      '2025-10-10',
      '2025-10-20',
    ])
    expect(before[0]).toStrictEqual({
      date: '2025-10-01',
      onTime: 1,
      late: 0,
      newGhosts: 0,
    })

    const between = addToDayRecord(history, '2025-10-15', 'newGhosts', 2)
    expect(between.map((r) => r.date)).toStrictEqual([
      '2025-10-10',
      '2025-10-15',
      '2025-10-20',
    ])
    expect(between[1]).toStrictEqual({
      date: '2025-10-15',
      onTime: 0,
      late: 0,
      newGhosts: 2,
    })

    const after = addToDayRecord(history, '2025-10-31', 'late', 1)
    expect(after.map((r) => r.date)).toStrictEqual([
      '2025-10-10',
      '2025-10-20',
      '2025-10-31',
    ])
  })

  it('increments an existing record without adding a new one', () => {
    const history: DayRecord[] = [
      { date: '2025-10-30', onTime: 1, late: 0, newGhosts: 0 },
      { date: '2025-10-31', onTime: 2, late: 1, newGhosts: 3 },
    ]
    const result = addToDayRecord(history, '2025-10-31', 'newGhosts', 2)
    expect(result).toStrictEqual([
      { date: '2025-10-30', onTime: 1, late: 0, newGhosts: 0 },
      { date: '2025-10-31', onTime: 2, late: 1, newGhosts: 5 },
    ])
  })

  it('leaves the input array and its records unchanged', () => {
    const history: DayRecord[] = [
      { date: '2025-10-30', onTime: 1, late: 0, newGhosts: 0 },
      { date: '2025-10-31', onTime: 2, late: 1, newGhosts: 3 },
    ]
    const snapshot = structuredClone(history)
    const frozen = Object.freeze(history.map((r) => Object.freeze({ ...r })))

    const incremented = addToDayRecord(frozen, '2025-10-31', 'onTime', 1)
    const inserted = addToDayRecord(frozen, '2025-11-01', 'late', 1)

    expect(frozen).toStrictEqual(snapshot)
    expect(incremented).not.toBe(frozen)
    expect(inserted).not.toBe(frozen)
    expect(frozen).toHaveLength(2)
  })
})

describe('applyHistoryLimit', () => {
  it('drops the oldest record when a newer date makes 366 records', () => {
    const history = consecutiveHistory(2024, 1, 1, HISTORY_LIMIT)
    const newest = formatLocalDate(daysFromCivil(2024, 1, 1) + HISTORY_LIMIT)

    const result = applyHistoryLimit(addToDayRecord(history, newest, 'onTime', 1))

    expect(result).toHaveLength(HISTORY_LIMIT)
    expect(result[0]).toStrictEqual(history[1])
    expect(result[HISTORY_LIMIT - 1].date).toBe(newest)
    expect(findDayRecord(result, history[0].date)).toBeUndefined()
  })

  it('drops the new record when it is older than all 365 kept records', () => {
    const history = consecutiveHistory(2024, 1, 1, HISTORY_LIMIT)

    const result = applyHistoryLimit(
      addToDayRecord(history, '2023-12-31', 'onTime', 1),
    )

    expect(result).toStrictEqual(history)
    expect(findDayRecord(result, '2023-12-31')).toBeUndefined()
  })

  it('keeps exactly 365 records unchanged, as a copy', () => {
    const history = consecutiveHistory(2024, 1, 1, HISTORY_LIMIT)
    const result = applyHistoryLimit(history)
    expect(result).toStrictEqual(history)
    expect(result).not.toBe(history)
  })

  it('spans 29 February in the generated consecutive dates', () => {
    // Sanity check of the fixture: 2024 is a leap year, so 365 consecutive
    // days from 2024-01-01 end on 2024-12-30.
    const history = consecutiveHistory(2024, 1, 1, HISTORY_LIMIT)
    expect(findDayRecord(history, '2024-02-29')).toBeDefined()
    expect(history[HISTORY_LIMIT - 1].date).toBe('2024-12-30')
  })
})

describe('isGoodDay', () => {
  it.each([
    [{ onTime: 1, late: 0, newGhosts: 0 }, true],
    [{ onTime: 3, late: 2, newGhosts: 0 }, true],
    [{ onTime: 0, late: 0, newGhosts: 0 }, false],
    [{ onTime: 0, late: 2, newGhosts: 0 }, false],
    [{ onTime: 1, late: 0, newGhosts: 1 }, false],
    [{ onTime: 0, late: 0, newGhosts: 2 }, false],
  ])('%o -> %s', (counts, expected) => {
    expect(isGoodDay({ date: '2025-10-31', ...counts })).toBe(expected)
  })
})
