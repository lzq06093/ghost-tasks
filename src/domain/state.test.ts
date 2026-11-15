import { describe, expect, it } from 'vitest'
import { createInitialState } from './state.ts'

describe('createInitialState', () => {
  it('returns the exact initial state for a +08:00 instant (1.2)', () => {
    const now = '2025-10-31T18:00:00.000+08:00'
    expect(createInitialState(now)).toStrictEqual({
      schemaVersion: 1,
      tasks: [],
      history: [],
      soulEnergy: 70,
      energyUpdatedAt: now,
    })
  })

  it('returns the exact initial state for a Z instant (1.2)', () => {
    const now = '2025-10-31T10:00:00Z'
    expect(createInitialState(now)).toStrictEqual({
      schemaVersion: 1,
      tasks: [],
      history: [],
      soulEnergy: 70,
      energyUpdatedAt: now,
    })
  })

  it('keeps the now string exactly as written', () => {
    const now = '2025-10-31T18:00+08:00'
    expect(createInitialState(now).energyUpdatedAt).toBe(now)
  })

  it.each([
    '',
    'nonsense',
    '2025-10-31',
    '2025-10-31T18:00:00',
    '2025-02-30T10:00:00Z',
    '2025-10-31T24:00:00Z',
    '2025-10-31t10:00:00z',
    '2025-10-31 10:00:00Z',
    '2025-10-31T10:00:00+0800',
  ])('throws RangeError for invalid now %j (D12)', (now) => {
    expect(() => createInitialState(now)).toThrow(RangeError)
  })
})
