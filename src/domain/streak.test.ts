import { describe, expect, it } from 'vitest'
import { computeStreak } from './streak.ts'
import type { DayRecord } from './types.ts'

/** A Good_Day record: one on-time completion, no new ghosts. */
function good(date: string): DayRecord {
  return { date, onTime: 1, late: 0, newGhosts: 0 }
}

/** A record with explicit counts. */
function record(date: string, onTime: number, late: number, newGhosts: number): DayRecord {
  return { date, onTime, late, newGhosts }
}

describe('computeStreak starting day', () => {
  it('counts today when today is a Good_Day (10.2)', () => {
    const history = [good('2025-10-29'), good('2025-10-30'), good('2025-10-31')]
    expect(computeStreak(history, '2025-10-31')).toBe(3)
  })

  it('starts at yesterday when today has no record (10.4)', () => {
    const history = [good('2025-10-29'), good('2025-10-30')]
    expect(computeStreak(history, '2025-10-31')).toBe(2)
  })

  it('starts at yesterday when today has onTime = 0 and newGhosts = 0 (10.4)', () => {
    const history = [good('2025-10-29'), good('2025-10-30'), record('2025-10-31', 0, 2, 0)]
    expect(computeStreak(history, '2025-10-31')).toBe(2)
  })

  it('gives 0 when today has new ghosts, even with good earlier days (10.3)', () => {
    const history = [good('2025-10-29'), good('2025-10-30'), record('2025-10-31', 3, 0, 1)]
    expect(computeStreak(history, '2025-10-31')).toBe(0)
  })

  it('gives 0 for an empty history', () => {
    expect(computeStreak([], '2025-10-31')).toBe(0)
  })
})

describe('computeStreak walk (10.1)', () => {
  it('stops at a gap in dates', () => {
    // 2025-10-28 is missing, so 10-27 and 10-26 are not counted.
    const history = [
      good('2025-10-26'),
      good('2025-10-27'),
      good('2025-10-29'),
      good('2025-10-30'),
      good('2025-10-31'),
    ]
    expect(computeStreak(history, '2025-10-31')).toBe(3)
  })

  it('stops at a day that is not a Good_Day', () => {
    const history = [
      good('2025-10-27'),
      record('2025-10-28', 2, 0, 1),
      good('2025-10-29'),
      good('2025-10-30'),
      good('2025-10-31'),
    ]
    expect(computeStreak(history, '2025-10-31')).toBe(3)
  })

  it('stops at a day with only late completions', () => {
    const history = [good('2025-10-29'), record('2025-10-30', 0, 1, 0), good('2025-10-31')]
    expect(computeStreak(history, '2025-10-31')).toBe(1)
  })

  it('counts a run across a month end', () => {
    const history = [
      good('2025-09-29'),
      good('2025-09-30'),
      good('2025-10-01'),
      good('2025-10-02'),
    ]
    expect(computeStreak(history, '2025-10-02')).toBe(4)
  })

  it('counts a run across a year end', () => {
    const history = [
      good('2024-12-30'),
      good('2024-12-31'),
      good('2025-01-01'),
      good('2025-01-02'),
    ]
    expect(computeStreak(history, '2025-01-02')).toBe(4)
  })

  it('counts a run across 29 February in a leap year', () => {
    const history = [good('2024-02-28'), good('2024-02-29'), good('2024-03-01')]
    expect(computeStreak(history, '2024-03-01')).toBe(3)
  })
})

describe('computeStreak invalid today (10.5)', () => {
  const history = [good('2025-10-29'), good('2025-10-30'), good('2025-10-31')]

  it.each(['2025-02-30', '2025-13-01', '20251031', '', '2025-10-31T00:00Z'])(
    'gives 0 for %j',
    (today) => {
      expect(computeStreak(history, today)).toBe(0)
    },
  )
})
