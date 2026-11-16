import { describe, expect, it } from 'vitest'
import { createInitialState } from '../domain/index.ts'
import type { AppState } from '../domain/index.ts'
import { createFakeStorage } from './fake-storage.ts'
import type { FakeStorage, FaultPlan } from './fake-storage.ts'
import {
  BACKUP_KEY_PREFIX,
  MAX_BACKUP_CANDIDATES,
  STORAGE_KEY,
  backupCandidateKey,
} from './keys.ts'
import { findBackupKey, isUnsupportedVersionValue, load } from './load.ts'
import * as storageApi from './index.ts'

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** A fixed instant written with the user's local UTC offset. */
const NOW = '2026-11-16T09:12:30.000+09:00'

/** The base Backup_Candidate for NOW. */
const BASE_KEY = BACKUP_KEY_PREFIX + NOW

/** Asserts that only getItem was called, so the search wrote nothing. */
function expectOnlyProbes(storage: FakeStorage): void {
  for (const call of storage.calls) {
    expect(call.method).toBe('getItem')
  }
}

/** A plan that answers getItem for `key` with `value` and leaves other calls alone. */
function returnFor(key: string, value: unknown): FaultPlan {
  return (call) =>
    call.method === 'getItem' && call.key === key ? { kind: 'return', value } : null
}

// ---------------------------------------------------------------------------
// backupCandidateKey (D8)
// ---------------------------------------------------------------------------

describe('backupCandidateKey', () => {
  it('builds the base key from now as written and adds #n from the second candidate', () => {
    expect(backupCandidateKey(NOW, 1)).toBe(BASE_KEY)
    expect(backupCandidateKey(NOW, 2)).toBe(BASE_KEY + '#2')
    expect(backupCandidateKey(NOW, 100)).toBe(BASE_KEY + '#100')
  })

  it('gives different keys for the same instant written with Z and with +00:00 (D8)', () => {
    const withZ = backupCandidateKey('2026-11-16T00:00:00.000Z', 1)
    const withOffset = backupCandidateKey('2026-11-16T00:00:00.000+00:00', 1)
    expect(withZ).toBe(BACKUP_KEY_PREFIX + '2026-11-16T00:00:00.000Z')
    expect(withOffset).toBe(BACKUP_KEY_PREFIX + '2026-11-16T00:00:00.000+00:00')
    expect(withZ).not.toBe(withOffset)
  })
})

// ---------------------------------------------------------------------------
// findBackupKey (D1)
// ---------------------------------------------------------------------------

describe('findBackupKey', () => {
  it('returns the base key after one probe when storage is empty', () => {
    const storage = createFakeStorage()
    expect(findBackupKey(storage, NOW)).toEqual({ kind: 'free', key: BASE_KEY })
    expect(storage.calls).toEqual([{ index: 0, method: 'getItem', key: BASE_KEY }])
  })

  it('returns #2 when the base key is taken', () => {
    const storage = createFakeStorage([[BASE_KEY, 'older backup']])
    expect(findBackupKey(storage, NOW)).toEqual({ kind: 'free', key: BASE_KEY + '#2' })
    expect(storage.calls.map((call) => call.key)).toEqual([BASE_KEY, BASE_KEY + '#2'])
    expectOnlyProbes(storage)
  })

  it.each([
    ['undefined', undefined],
    ['42', 42],
  ])('counts a base key whose getItem returns %s as taken', (_label, value) => {
    const storage = createFakeStorage([], returnFor(BASE_KEY, value))
    expect(findBackupKey(storage, NOW)).toEqual({ kind: 'free', key: BASE_KEY + '#2' })
    expect(storage.calls.map((call) => call.key)).toEqual([BASE_KEY, BASE_KEY + '#2'])
    expectOnlyProbes(storage)
  })

  it('returns probe-failed when a probe throws', () => {
    const storage = createFakeStorage([], (call) =>
      call.method === 'getItem' ? { kind: 'throw', error: new Error('denied') } : null,
    )
    expect(findBackupKey(storage, NOW)).toEqual({ kind: 'probe-failed' })
    expect(storage.calls).toEqual([{ index: 0, method: 'getItem', key: BASE_KEY }])
  })

  it('returns probe-failed when a later probe throws, without probing further', () => {
    const storage = createFakeStorage([[BASE_KEY, 'older backup']], (call) =>
      call.key === BASE_KEY + '#2' ? { kind: 'throw', error: 'boom' } : null,
    )
    expect(findBackupKey(storage, NOW)).toEqual({ kind: 'probe-failed' })
    expect(storage.calls.map((call) => call.key)).toEqual([BASE_KEY, BASE_KEY + '#2'])
    expectOnlyProbes(storage)
  })

  it('returns exhausted after exactly 100 probes when all candidates are taken', () => {
    const taken: [string, string][] = []
    for (let n = 1; n <= MAX_BACKUP_CANDIDATES; n++) {
      taken.push([backupCandidateKey(NOW, n), 'backup ' + n])
    }
    const storage = createFakeStorage(taken)
    expect(findBackupKey(storage, NOW)).toEqual({ kind: 'exhausted' })
    expect(storage.calls).toHaveLength(MAX_BACKUP_CANDIDATES)
    expect(storage.calls.map((call) => call.key)).toEqual(taken.map(([key]) => key))
    expectOnlyProbes(storage)
    // Nothing was written or removed.
    expect(storage.snapshot()).toEqual(new Map(taken))
  })
})

// ---------------------------------------------------------------------------
// isUnsupportedVersionValue (D3, D25)
// ---------------------------------------------------------------------------

describe('isUnsupportedVersionValue', () => {
  it.each([
    ['0', { schemaVersion: 0 }],
    ['2', { schemaVersion: 2 }],
    ['-1', { schemaVersion: -1 }],
    ['1.5', { schemaVersion: 1.5 }],
    ['1e400 from JSON (Infinity)', JSON.parse('{"schemaVersion":1e400}') as unknown],
  ])('is true for schemaVersion %s', (_label, value) => {
    expect(isUnsupportedVersionValue(value)).toBe(true)
  })

  it('is false for a revoked Proxy and does not throw', () => {
    const { proxy, revoke } = Proxy.revocable({ schemaVersion: 2 }, {})
    revoke()
    expect(() => isUnsupportedVersionValue(proxy)).not.toThrow()
    expect(isUnsupportedVersionValue(proxy)).toBe(false)
  })

  it.each([
    ['schemaVersion 1', { schemaVersion: 1 }],
    ['schemaVersion 1.0 from JSON', JSON.parse('{"schemaVersion":1.0}') as unknown],
    ['schemaVersion "2"', { schemaVersion: '2' }],
    ['a missing schemaVersion', { tasks: [] }],
    ['an array', [2]],
    ['null', null],
  ])('is false for %s', (_label, value) => {
    expect(isUnsupportedVersionValue(value)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// load (Requirements 5 and 6)
// ---------------------------------------------------------------------------

/** The initial state for NOW, which load returns for every kind but loaded. */
const INITIAL = createInitialState(NOW)

/** The JSON text of the initial state with schemaVersion written as `literal`. */
function textWithVersion(literal: string): string {
  const valid = JSON.stringify(INITIAL)
  const text = valid.replace('"schemaVersion":1', '"schemaVersion":' + literal)
  // Guard against a silent no-op replace, which would make the case vacuous.
  expect(text).not.toBe(valid)
  return text
}

/** A state text that is valid except for one task whose title is empty. */
const EMPTY_TITLE_TEXT = JSON.stringify({
  ...INITIAL,
  tasks: [
    {
      id: 't0',
      title: '',
      subject: '',
      dueAt: NOW,
      createdAt: NOW,
      completedAt: null,
    },
  ],
})

/** A corrupt Stored_Text used where the exact kind of corruption does not matter. */
const CORRUPT_TEXT = 'not json {'

/** A fake holding `text` under STORAGE_KEY, with an optional fault plan. */
function storageWith(text: string, plan?: FaultPlan): FakeStorage {
  return createFakeStorage([[STORAGE_KEY, text]], plan)
}

/** The calls of one method, in order. */
function callsOf(storage: FakeStorage, method: 'getItem' | 'setItem' | 'removeItem') {
  return storage.calls.filter((call) => call.method === method)
}

/**
 * Asserts the normal recovery: backup under the base key holds the text,
 * STORAGE_KEY was removed, and the result reports the key with safeToSave.
 */
function expectRecoveredToBase(
  storage: FakeStorage,
  text: string,
  reason: 'corrupt' | 'unsupported-version',
): void {
  const result = load(NOW, storage)
  expect(result).toEqual({
    kind: 'recovered',
    reason,
    backupKey: BASE_KEY,
    state: INITIAL,
    safeToSave: true,
  })
  expect(storage.peek(BASE_KEY)).toBe(text)
  expect(storage.peek(STORAGE_KEY)).toBeNull()
  expect(callsOf(storage, 'setItem')).toEqual([
    { index: 2, method: 'setItem', key: BASE_KEY, value: text },
  ])
  expect(callsOf(storage, 'removeItem')).toEqual([
    { index: 3, method: 'removeItem', key: STORAGE_KEY },
  ])
}

describe('load: no data (11.2)', () => {
  it('gives empty with the initial state and writes nothing', () => {
    const storage = createFakeStorage()
    expect(load(NOW, storage)).toEqual({ kind: 'empty', state: INITIAL, safeToSave: true })
    expect(storage.calls).toEqual([{ index: 0, method: 'getItem', key: STORAGE_KEY }])
    expect(storage.snapshot().size).toBe(0)
  })
})

describe('load: corrupt data (11.3)', () => {
  it.each([
    ['text that is not JSON', 'not json {'],
    ['JSON that is not a state', '{"hello":1}'],
    ['a state text with an empty title', EMPTY_TITLE_TEXT],
  ])('backs up %s under the base key and removes STORAGE_KEY', (_label, text) => {
    expectRecoveredToBase(storageWith(text), text, 'corrupt')
  })
})

describe('load: wrong schema version (11.4, D3)', () => {
  it.each([
    ['2', '2'],
    ['0', '0'],
    ['-1', '-1'],
    ['1.5', '1.5'],
    ['1e400 (Infinity after parsing)', '1e400'],
  ])('gives unsupported-version for schemaVersion %s', (_label, literal) => {
    const text = textWithVersion(literal)
    expectRecoveredToBase(storageWith(text), text, 'unsupported-version')
  })

  it('gives corrupt for schemaVersion "2" (a string)', () => {
    const text = textWithVersion('"2"')
    expectRecoveredToBase(storageWith(text), text, 'corrupt')
  })

  it('gives corrupt for a missing schemaVersion', () => {
    const { schemaVersion: _omitted, ...rest } = INITIAL
    const text = JSON.stringify(rest)
    expect(text).not.toContain('schemaVersion')
    expectRecoveredToBase(storageWith(text), text, 'corrupt')
  })
})

describe('load: unavailable storage (11.5, 11.6, D12)', () => {
  it('gives unavailable for null storage', () => {
    expect(load(NOW, null)).toEqual({ kind: 'unavailable', state: INITIAL, safeToSave: false })
  })

  it('gives unavailable when getItem throws, after one call, with the entry intact', () => {
    const text = EMPTY_TITLE_TEXT
    const storage = storageWith(text, (call) =>
      call.method === 'getItem' ? { kind: 'throw', error: new Error('denied') } : null,
    )
    expect(load(NOW, storage)).toEqual({ kind: 'unavailable', state: INITIAL, safeToSave: false })
    expect(storage.calls).toEqual([{ index: 0, method: 'getItem', key: STORAGE_KEY }])
    expect(storage.snapshot()).toEqual(new Map([[STORAGE_KEY, text]]))
  })

  it.each([
    ['42', 42],
    ['undefined', undefined],
    ['{}', {}],
  ])('gives unavailable when getItem returns %s, and writes nothing', (_label, value) => {
    const storage = storageWith(CORRUPT_TEXT, returnFor(STORAGE_KEY, value))
    expect(load(NOW, storage)).toEqual({ kind: 'unavailable', state: INITIAL, safeToSave: false })
    expect(storage.calls).toEqual([{ index: 0, method: 'getItem', key: STORAGE_KEY }])
    expect(storage.snapshot()).toEqual(new Map([[STORAGE_KEY, CORRUPT_TEXT]]))
  })
})

describe('load: backup write throws (11.8)', () => {
  it('reports no backup, is not safe to save, and leaves STORAGE_KEY alone', () => {
    const storage = storageWith(CORRUPT_TEXT, (call) =>
      call.method === 'setItem' ? { kind: 'throw', error: new Error('full') } : null,
    )
    expect(load(NOW, storage)).toEqual({
      kind: 'recovered',
      reason: 'corrupt',
      backupKey: null,
      state: INITIAL,
      safeToSave: false,
    })
    expect(storage.peek(STORAGE_KEY)).toBe(CORRUPT_TEXT)
    expect(callsOf(storage, 'setItem')).toHaveLength(1)
    expect(callsOf(storage, 'removeItem')).toEqual([])
    expect(storage.snapshot()).toEqual(new Map([[STORAGE_KEY, CORRUPT_TEXT]]))
  })
})

describe('load: backup key collision (11.9, D1)', () => {
  it('uses #2 when the base key is taken and keeps the older backup', () => {
    const storage = createFakeStorage([
      [STORAGE_KEY, CORRUPT_TEXT],
      [BASE_KEY, 'older backup'],
    ])
    expect(load(NOW, storage)).toEqual({
      kind: 'recovered',
      reason: 'corrupt',
      backupKey: BASE_KEY + '#2',
      state: INITIAL,
      safeToSave: true,
    })
    expect(storage.snapshot()).toEqual(
      new Map([
        [BASE_KEY, 'older backup'],
        [BASE_KEY + '#2', CORRUPT_TEXT],
      ]),
    )
  })

  it('reports no backup and writes nothing when a probe throws', () => {
    const storage = storageWith(CORRUPT_TEXT, (call) =>
      call.method === 'getItem' && call.key === BASE_KEY
        ? { kind: 'throw', error: new Error('denied') }
        : null,
    )
    expect(load(NOW, storage)).toEqual({
      kind: 'recovered',
      reason: 'corrupt',
      backupKey: null,
      state: INITIAL,
      safeToSave: false,
    })
    expect(callsOf(storage, 'setItem')).toEqual([])
    expect(callsOf(storage, 'removeItem')).toEqual([])
    expect(storage.snapshot()).toEqual(new Map([[STORAGE_KEY, CORRUPT_TEXT]]))
  })

  it('reports no backup after exactly 100 probes when every candidate is taken', () => {
    const entries: [string, string][] = [[STORAGE_KEY, CORRUPT_TEXT]]
    const candidates: string[] = []
    for (let n = 1; n <= MAX_BACKUP_CANDIDATES; n++) {
      const key = backupCandidateKey(NOW, n)
      candidates.push(key)
      entries.push([key, 'backup ' + n])
    }
    const storage = createFakeStorage(entries)
    expect(load(NOW, storage)).toEqual({
      kind: 'recovered',
      reason: 'corrupt',
      backupKey: null,
      state: INITIAL,
      safeToSave: false,
    })
    // One read of STORAGE_KEY, then exactly 100 probes in candidate order.
    expect(storage.calls.map((call) => call.key)).toEqual([STORAGE_KEY, ...candidates])
    expectOnlyProbes(storage)
    expect(storage.snapshot()).toEqual(new Map(entries))
  })
})

describe('load: removeItem throws (11.13, D2)', () => {
  it('still returns the backup key with safeToSave true, and the backup holds the text', () => {
    const storage = storageWith(CORRUPT_TEXT, (call) =>
      call.method === 'removeItem' ? { kind: 'throw', error: new Error('denied') } : null,
    )
    expect(load(NOW, storage)).toEqual({
      kind: 'recovered',
      reason: 'corrupt',
      backupKey: BASE_KEY,
      state: INITIAL,
      safeToSave: true,
    })
    expect(storage.peek(BASE_KEY)).toBe(CORRUPT_TEXT)
    expect(callsOf(storage, 'removeItem')).toEqual([
      { index: 3, method: 'removeItem', key: STORAGE_KEY },
    ])
  })
})

describe('load: now (5.1, D8)', () => {
  it.each([
    ['an impossible date', '2026-02-30T00:00Z'],
    ['an empty string', ''],
  ])('throws RangeError for %s before any Storage call', (_label, now) => {
    const storage = storageWith(CORRUPT_TEXT)
    expect(() => load(now, storage)).toThrow(RangeError)
    expect(storage.calls).toEqual([])
    expect(storage.snapshot()).toEqual(new Map([[STORAGE_KEY, CORRUPT_TEXT]]))
  })

  it('uses now as written, so Z and +00:00 give two different backup keys', () => {
    const withZ = '2026-11-16T00:00:00.000Z'
    const withOffset = '2026-11-16T00:00:00.000+00:00'
    const first = createFakeStorage([[STORAGE_KEY, CORRUPT_TEXT]])
    const second = createFakeStorage([[STORAGE_KEY, CORRUPT_TEXT]])
    const resultZ = load(withZ, first)
    const resultOffset = load(withOffset, second)
    expect(resultZ.kind === 'recovered' && resultZ.backupKey).toBe(BACKUP_KEY_PREFIX + withZ)
    expect(resultOffset.kind === 'recovered' && resultOffset.backupKey).toBe(
      BACKUP_KEY_PREFIX + withOffset,
    )
    expect(first.peek(BACKUP_KEY_PREFIX + withZ)).toBe(CORRUPT_TEXT)
    expect(second.peek(BACKUP_KEY_PREFIX + withOffset)).toBe(CORRUPT_TEXT)
  })
})

describe('load: deeply nested text (D7)', () => {
  it('gives corrupt for a 100 000-deep nested array without throwing', () => {
    const text = '['.repeat(100_000) + ']'.repeat(100_000)
    const storage = storageWith(text)
    expect(() => load(NOW, storage)).not.toThrow()
    // A second fake, so the assertion sees a fresh, unmodified storage.
    expectRecoveredToBase(storageWith(text), text, 'corrupt')
  })
})

// ---------------------------------------------------------------------------
// Public barrel (Requirements 2.1, 2.3)
// ---------------------------------------------------------------------------

describe('storage barrel API (2.1, 2.3)', () => {
  it('exports STORAGE_KEY and BACKUP_KEY_PREFIX with the required values', () => {
    expect(storageApi.STORAGE_KEY).toBe('ghost-tasks:v1')
    expect(storageApi.BACKUP_KEY_PREFIX).toBe('ghost-tasks:corrupt:')
  })

  it('exports load, save, browserStorage and validateStoredState as functions', () => {
    expect(typeof storageApi.load).toBe('function')
    expect(typeof storageApi.save).toBe('function')
    expect(typeof storageApi.browserStorage).toBe('function')
    expect(typeof storageApi.validateStoredState).toBe('function')
  })
})

// ---------------------------------------------------------------------------
// Round trip through the barrel (Requirements 5.5, 8.1, 11.1, D27)
// ---------------------------------------------------------------------------

/** A valid state with one open task, one completed task and one day record. */
function roundTripState(): AppState {
  return {
    schemaVersion: 1,
    tasks: [
      {
        id: 't0',
        title: 'Essay draft',
        subject: 'History',
        dueAt: '2026-11-16T18:00:00.000+09:00',
        createdAt: NOW,
        completedAt: null,
      },
      {
        id: 't1',
        title: 'Read chapter 4',
        subject: '',
        dueAt: '2026-11-15T20:00:00.000+09:00',
        createdAt: '2026-11-14T08:00:00.000+09:00',
        completedAt: '2026-11-15T19:30:00.000+09:00',
      },
    ],
    history: [{ date: '2026-11-15', onTime: 1, late: 0, newGhosts: 0 }],
    soulEnergy: 80,
    energyUpdatedAt: NOW,
  }
}

describe('load: normal data (11.1)', () => {
  it('gives loaded with a deep-equal state after save, and load logs only getItem(STORAGE_KEY)', () => {
    const storage = createFakeStorage()
    const state = roundTripState()
    expect(storageApi.save(state, storage)).toEqual({ ok: true })
    const callsBeforeLoad = storage.calls.length

    const result = storageApi.load(NOW, storage)
    expect(result.kind).toBe('loaded')
    expect(result.safeToSave).toBe(true)
    expect(result.state).toStrictEqual(state)

    const loadCalls = storage.calls.slice(callsBeforeLoad)
    expect(loadCalls).toHaveLength(1)
    expect(loadCalls[0]).toMatchObject({ method: 'getItem', key: STORAGE_KEY })
  })
})

describe('load: -0 soulEnergy (D27)', () => {
  it('saves a state with soulEnergy -0 and loads it back as 0', () => {
    const storage = createFakeStorage()
    const state: AppState = { ...roundTripState(), soulEnergy: -0 }
    expect(Object.is(state.soulEnergy, -0)).toBe(true)
    expect(storageApi.save(state, storage)).toEqual({ ok: true })

    const result = storageApi.load(NOW, storage)
    expect(result.kind).toBe('loaded')
    expect(Object.is(result.state.soulEnergy, 0)).toBe(true)
  })
})
