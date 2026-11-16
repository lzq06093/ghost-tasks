// Unit tests for browser access of the storage layer (Requirement 3, D4, D16,
// D24). Vitest runs in jsdom, so window.localStorage exists.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addTask, createInitialState } from '../domain/index.ts'
import type { AppState } from '../domain/index.ts'
import { browserStorage, resolveStorage, storageFromHost } from './browser-storage.ts'
import { createFakeStorage } from './fake-storage.ts'
import { STORAGE_KEY, backupCandidateKey } from './keys.ts'
import { load } from './load.ts'
import { save } from './save.ts'
import type { StorageLike } from './types.ts'

describe('browserStorage', () => {
  it('returns window.localStorage (3.1)', () => {
    expect(browserStorage()).toBe(window.localStorage)
  })
})

describe('storageFromHost', () => {
  it('returns null for an undefined host without throwing (3.2)', () => {
    expect(() => storageFromHost(undefined)).not.toThrow()
    expect(storageFromHost(undefined)).toBeNull()
  })

  it('returns null when reading localStorage throws a SecurityError (3.2)', () => {
    let reads = 0
    const host = {
      get localStorage(): StorageLike {
        reads += 1
        throw new DOMException('Access to storage is denied.', 'SecurityError')
      },
    }
    expect(() => storageFromHost(host)).not.toThrow()
    expect(storageFromHost(host)).toBeNull()
    expect(reads).toBe(2)
  })

  it('returns null for { localStorage: null } (3.2)', () => {
    expect(() => storageFromHost({ localStorage: null })).not.toThrow()
    expect(storageFromHost({ localStorage: null })).toBeNull()
  })

  it('returns null for { localStorage: undefined } (3.2)', () => {
    expect(() => storageFromHost({ localStorage: undefined })).not.toThrow()
    expect(storageFromHost({ localStorage: undefined })).toBeNull()
  })

  it('returns null for a host without localStorage (3.2)', () => {
    expect(() => storageFromHost({})).not.toThrow()
    expect(storageFromHost({})).toBeNull()
  })

  it('returns the host storage without calling any of its methods (3.4)', () => {
    const fake = createFakeStorage([['some-key', 'some-value']])
    expect(storageFromHost({ localStorage: fake })).toBe(fake)
    expect(fake.calls).toHaveLength(0)
  })

  it('reads localStorage once per call and returns a changed value on the next call (3.3)', () => {
    const first = createFakeStorage()
    const second = createFakeStorage()
    let current: StorageLike | null = first
    let reads = 0
    const host = {
      get localStorage(): StorageLike | null {
        reads += 1
        return current
      },
    }

    expect(storageFromHost(host)).toBe(first)
    expect(reads).toBe(1)

    current = second
    expect(storageFromHost(host)).toBe(second)
    expect(reads).toBe(2)

    current = null
    expect(storageFromHost(host)).toBeNull()
    expect(reads).toBe(3)

    expect(first.calls).toHaveLength(0)
    expect(second.calls).toHaveLength(0)
  })
})

describe('resolveStorage', () => {
  it('gives the result of browserStorage() for undefined (D24)', () => {
    const resolved = resolveStorage(undefined)
    expect(resolved).toBe(browserStorage())
    expect(resolved).toBe(window.localStorage)
  })

  it('gives null for null (D24)', () => {
    expect(resolveStorage(null)).toBeNull()
  })

  it('returns a Fake_Storage as is without calling it (D24)', () => {
    const fake = createFakeStorage()
    expect(resolveStorage(fake)).toBe(fake)
    expect(fake.calls).toHaveLength(0)
  })
})

// ---------------------------------------------------------------------------
// The real jsdom localStorage path (Requirement 11.11, 2.4)
// ---------------------------------------------------------------------------

/** Fixed instant used only by this file, so its backup keys cannot clash. */
const TEST_NOW = '2026-10-31T21:15:00+09:00'

/** Removes every key the tests below may write. */
function clearTestKeys(): void {
  window.localStorage.removeItem(STORAGE_KEY)
  for (let n = 1; n <= 3; n++) {
    window.localStorage.removeItem(backupCandidateKey(TEST_NOW, n))
  }
}

/** A valid state with one task, so the round trip carries real data. */
function stateWithTask(): AppState {
  return addTask(
    createInitialState(TEST_NOW),
    { id: 'task-1', title: 'Read chapter 4', subject: 'Biology', dueAt: '2026-11-02T18:00:00+09:00' },
    TEST_NOW,
  )
}

describe('load and save with the jsdom localStorage (11.11)', () => {
  beforeEach(clearTestKeys)
  afterEach(clearTestKeys)

  it('save(state) then load(now) without a storage argument gives loaded and an equal state', () => {
    const state = stateWithTask()
    expect(state.tasks).toHaveLength(1)

    expect(save(state)).toEqual({ ok: true })
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(state))

    const result = load(TEST_NOW)
    expect(result.kind).toBe('loaded')
    expect(result.safeToSave).toBe(true)
    expect(result.state).toStrictEqual(state)
  })

  it('load(now, undefined) also reads the jsdom localStorage', () => {
    const state = stateWithTask()
    expect(save(state, undefined)).toEqual({ ok: true })

    const result = load(TEST_NOW, undefined)
    expect(result.kind).toBe('loaded')
    expect(result.safeToSave).toBe(true)
    expect(result.state).toStrictEqual(state)
  })

  it('backs up a corrupt text written with window.localStorage.setItem (2.4)', () => {
    const text = 'not json {'
    window.localStorage.setItem(STORAGE_KEY, text)

    const result = load(TEST_NOW)
    expect(result.kind).toBe('recovered')
    if (result.kind !== 'recovered') {
      return
    }
    expect(result.reason).toBe('corrupt')
    expect(result.safeToSave).toBe(true)
    expect(result.state).toStrictEqual(createInitialState(TEST_NOW))
    expect(result.backupKey).toBe(backupCandidateKey(TEST_NOW, 1))
    if (result.backupKey === null) {
      return
    }
    expect(window.localStorage.getItem(result.backupKey)).toBe(text)
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
  })
})
