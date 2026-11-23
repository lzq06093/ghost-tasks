import { describe, expect, it } from 'vitest'
import { createFakeStorage } from './fake-storage.ts'
import { clearFogHintSeen, readFogHintSeen, writeFogHintSeen } from './fog-hint.ts'
import { FOG_HINT_SEEN_KEY, STORAGE_KEY } from './keys.ts'
import type { StorageLike } from './types.ts'

const throwing: StorageLike = {
  getItem() {
    throw new Error('blocked')
  },
  setItem() {
    throw new Error('blocked')
  },
  removeItem() {
    throw new Error('blocked')
  },
}

describe('Fog_Hint seen flag', () => {
  it('reads false when empty, true after write, false after clear', () => {
    const storage = createFakeStorage()
    expect(readFogHintSeen(storage)).toBe(false)
    expect(writeFogHintSeen(storage)).toBe(true)
    expect(storage.peek(FOG_HINT_SEEN_KEY)).toBe('1')
    expect(readFogHintSeen(storage)).toBe(true)
    expect(clearFogHintSeen(storage)).toBe(true)
    expect(storage.peek(FOG_HINT_SEEN_KEY)).toBeNull()
    expect(readFogHintSeen(storage)).toBe(false)
  })
  it('reads true only for the exact value 1', () => {
    for (const value of ['true', '0', '', '1 ']) {
      expect(readFogHintSeen(createFakeStorage([[FOG_HINT_SEEN_KEY, value]]))).toBe(false)
    }
  })
  it('returns false without throwing when storage is unavailable', () => {
    expect([readFogHintSeen(null), writeFogHintSeen(null), clearFogHintSeen(null)]).toStrictEqual([
      false,
      false,
      false,
    ])
  })
  it('returns false without throwing when storage methods throw', () => {
    expect([readFogHintSeen(throwing), writeFogHintSeen(throwing), clearFogHintSeen(throwing)]).toStrictEqual([
      false,
      false,
      false,
    ])
  })
  it('never touches the AppState key', () => {
    const storage = createFakeStorage()
    readFogHintSeen(storage)
    writeFogHintSeen(storage)
    clearFogHintSeen(storage)
    expect(storage.calls.every((call) => call.key !== STORAGE_KEY)).toBe(true)
  })
})

