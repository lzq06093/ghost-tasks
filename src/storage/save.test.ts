import { describe, expect, it } from 'vitest'
import type { AppState, DayRecord, Task } from '../domain/index.ts'
import { createFakeStorage, type FakeStorage, type FaultPlan } from './fake-storage.ts'
import { STORAGE_KEY } from './keys.ts'
import { load } from './load.ts'
import { checkedText, isQuotaError, save } from './save.ts'
import { validateStoredState } from './validate.ts'

// ---------------------------------------------------------------------------
// isQuotaError (Requirements 7.4, 7.5, 7.8; D5, D23)
// ---------------------------------------------------------------------------

/**
 * Wraps a target in a Proxy whose get trap records every property key that
 * is read, in order.
 */
function recordingProxy(target: object): {
  proxy: object
  reads: Array<string | symbol>
} {
  const reads: Array<string | symbol> = []
  const proxy = new Proxy(target, {
    get(innerTarget, property, receiver) {
      reads.push(property)
      return Reflect.get(innerTarget, property, receiver)
    },
  })
  return { proxy, reads }
}

describe('isQuotaError', () => {
  describe('returns true for quota errors', () => {
    it('a DOMException named QuotaExceededError', () => {
      expect(isQuotaError(new DOMException('full', 'QuotaExceededError'))).toBe(true)
    })

    it('an object named NS_ERROR_DOM_QUOTA_REACHED', () => {
      expect(isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toBe(true)
    })

    it('an object with code 22', () => {
      expect(isQuotaError({ code: 22 })).toBe(true)
    })

    it('an object with code 1014', () => {
      expect(isQuotaError({ code: 1014 })).toBe(true)
    })
  })

  describe('returns false for other values', () => {
    it('a plain Error', () => {
      expect(isQuotaError(new Error('disk'))).toBe(false)
    })

    it('a string', () => {
      expect(isQuotaError('boom')).toBe(false)
    })

    it('null', () => {
      expect(isQuotaError(null)).toBe(false)
    })

    it('undefined', () => {
      expect(isQuotaError(undefined)).toBe(false)
    })

    it('an object whose name getter throws, without throwing itself', () => {
      const error = {
        get name(): string {
          throw new Error('name getter')
        },
        code: 22,
      }
      expect(() => isQuotaError(error)).not.toThrow()
      expect(isQuotaError(error)).toBe(false)
    })

    it('a QuotaExceededError name with a throwing code getter (D23)', () => {
      const error = {
        name: 'QuotaExceededError',
        get code(): number {
          throw new Error('code getter')
        },
      }
      expect(() => isQuotaError(error)).not.toThrow()
      expect(isQuotaError(error)).toBe(false)
    })

    it('a function named QuotaExceededError (a function is not an object here)', () => {
      const error = function QuotaExceededError(): void {
        // Intentionally empty: only the function's name matters.
      }
      expect(error.name).toBe('QuotaExceededError')
      expect(isQuotaError(error)).toBe(false)
    })
  })

  describe('property reads (7.8)', () => {
    it('reads exactly name and then code from a non-matching object', () => {
      const { proxy, reads } = recordingProxy({})
      expect(isQuotaError(proxy)).toBe(false)
      expect(reads).toEqual(['name', 'code'])
    })

    it('reads code even when name already matches (both read before comparing)', () => {
      const { proxy, reads } = recordingProxy({ name: 'QuotaExceededError' })
      expect(isQuotaError(proxy)).toBe(true)
      expect(reads).toEqual(['name', 'code'])
    })
  })
})

// ---------------------------------------------------------------------------
// Fixtures for save and checkedText
// ---------------------------------------------------------------------------

const NOW = '2026-11-16T09:12:30.000+09:00'

/** Text already stored under STORAGE_KEY before a failing save. */
const PRIOR_TEXT = 'prior text'

function validTask(): Task {
  return {
    id: 't0',
    title: 'Essay draft',
    subject: 'History',
    dueAt: '2026-11-16T18:00:00.000+09:00',
    createdAt: '2026-11-16T09:12:30.000+09:00',
    completedAt: null,
  }
}

function validRecord(): DayRecord {
  return { date: '2026-11-15', onTime: 1, late: 0, newGhosts: 0 }
}

/** A fresh copy of the Data Models example state (one task, one record). */
function validState(): AppState {
  return {
    schemaVersion: 1,
    tasks: [validTask()],
    history: [validRecord()],
    soulEnergy: 80,
    energyUpdatedAt: NOW,
  }
}

/** Defines a non-enumerable own toJSON on an array. */
function withToJson<T extends readonly unknown[]>(array: T, toJSON: () => unknown): T {
  Object.defineProperty(array, 'toJSON', { value: toJSON, enumerable: false })
  return array
}

/** A Fake_Storage whose setItem always throws `error`. */
function storageThrowingOnSet(error: unknown): FakeStorage {
  const plan: FaultPlan = (call) =>
    call.method === 'setItem' ? { kind: 'throw', error } : null
  return createFakeStorage([[STORAGE_KEY, PRIOR_TEXT]], plan)
}

/**
 * In-memory-only states for the D14 output check (D22, Requirement 7.9).
 * Each one is accepted by the first Validator check of save, because the
 * Validator never reads an array's toJSON, never reads a root toJSON, and
 * reads each task title once (D19). Each builder returns a fresh value, so
 * getters and Proxies start from their first read.
 */
const OUTPUT_CHECK_CASES: ReadonlyArray<readonly [string, () => AppState]> = [
  [
    '(a) tasks array with an own toJSON returning invalid data',
    () => ({ ...validState(), tasks: withToJson([validTask()], () => [{ id: '' }]) }),
  ],
  [
    '(b) history array with an own toJSON that throws',
    () => ({
      ...validState(),
      history: withToJson([validRecord()], () => {
        throw new Error('history toJSON')
      }),
    }),
  ],
  [
    '(c) task title getter that throws on its second read',
    () => {
      let reads = 0
      const task: Task = {
        ...validTask(),
        get title(): string {
          reads += 1
          if (reads > 1) throw new Error('title getter')
          return 'Essay draft'
        },
      }
      return { ...validState(), tasks: [task] }
    },
  ],
  [
    '(d) root Proxy whose get trap throws for toJSON',
    () =>
      new Proxy(validState(), {
        get(target, property, receiver) {
          if (property === 'toJSON') throw new Error('toJSON trap')
          return Reflect.get(target, property, receiver)
        },
      }),
  ],
  [
    '(e) root Proxy whose toJSON returns undefined',
    () =>
      new Proxy(validState(), {
        get(target, property, receiver) {
          if (property === 'toJSON') return () => undefined
          return Reflect.get(target, property, receiver)
        },
      }),
  ],
]

// ---------------------------------------------------------------------------
// save (Requirements 7.1 to 7.5, 7.9, 8.2, 11.5, 11.7, 11.10)
// ---------------------------------------------------------------------------

describe('save', () => {
  it('writes a valid state with exactly one setItem(STORAGE_KEY, JSON.stringify(state)) (7.3)', () => {
    const state = validState()
    const fake = createFakeStorage()
    expect(save(state, fake)).toEqual({ ok: true })
    expect(fake.calls).toEqual([
      { index: 0, method: 'setItem', key: STORAGE_KEY, value: JSON.stringify(state) },
    ])
    expect(fake.peek(STORAGE_KEY)).toBe(JSON.stringify(state))
  })

  describe('null storage (11.5)', () => {
    it('gives unavailable for a valid state', () => {
      expect(save(validState(), null)).toEqual({ ok: false, reason: 'unavailable' })
    })

    it('gives invalid-state for an invalid state (validation runs first)', () => {
      const state: AppState = { ...validState(), soulEnergy: 101 }
      expect(save(state, null)).toEqual({ ok: false, reason: 'invalid-state' })
    })
  })

  describe('setItem errors (11.7)', () => {
    const quotaErrors: ReadonlyArray<readonly [string, () => unknown]> = [
      ["DOMException('full', 'QuotaExceededError')", () => new DOMException('full', 'QuotaExceededError')],
      ["{ name: 'NS_ERROR_DOM_QUOTA_REACHED' }", () => ({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })],
      ['{ code: 22 }', () => ({ code: 22 })],
      ['{ code: 1014 }', () => ({ code: 1014 })],
    ]

    const otherErrors: ReadonlyArray<readonly [string, () => unknown]> = [
      ["new Error('disk')", () => new Error('disk')],
      ["'boom'", () => 'boom'],
      ['null', () => null],
      ['undefined', () => undefined],
      [
        'an object with a throwing name getter',
        () => ({
          get name(): string {
            throw new Error('name getter')
          },
          code: 22,
        }),
      ],
      [
        'a QuotaExceededError name with a throwing code getter (D23)',
        () => ({
          name: 'QuotaExceededError',
          get code(): number {
            throw new Error('code getter')
          },
        }),
      ],
      [
        'a function named QuotaExceededError',
        () =>
          function QuotaExceededError(): void {
            // Intentionally empty: only the function's name matters.
          },
      ],
    ]

    it.each(quotaErrors)('gives quota-exceeded when setItem throws %s', (_label, makeError) => {
      const fake = storageThrowingOnSet(makeError())
      expect(save(validState(), fake)).toEqual({ ok: false, reason: 'quota-exceeded' })
      expect(fake.calls).toHaveLength(1)
      expect(fake.peek(STORAGE_KEY)).toBe(PRIOR_TEXT)
    })

    it.each(otherErrors)('gives write-failed when setItem throws %s', (_label, makeError) => {
      const fake = storageThrowingOnSet(makeError())
      expect(save(validState(), fake)).toEqual({ ok: false, reason: 'write-failed' })
      expect(fake.calls).toHaveLength(1)
      expect(fake.peek(STORAGE_KEY)).toBe(PRIOR_TEXT)
    })
  })

  it('gives invalid-state for soulEnergy 101, logs no call and keeps the stored text (11.10)', () => {
    const fake = createFakeStorage([[STORAGE_KEY, PRIOR_TEXT]])
    const state: AppState = { ...validState(), soulEnergy: 101 }
    expect(save(state, fake)).toEqual({ ok: false, reason: 'invalid-state' })
    expect(fake.calls).toEqual([])
    expect(fake.peek(STORAGE_KEY)).toBe(PRIOR_TEXT)
  })

  describe('output check (D14, 7.9)', () => {
    it.each(OUTPUT_CHECK_CASES)(
      '%s passes the first check, gives invalid-state, logs no call and keeps the stored text',
      (_label, makeState) => {
        // A separate value for the Validator check, so the value given to
        // save still starts from its first read.
        expect(validateStoredState(makeState()).ok).toBe(true)
        const fake = createFakeStorage([[STORAGE_KEY, PRIOR_TEXT]])
        expect(save(makeState(), fake)).toEqual({ ok: false, reason: 'invalid-state' })
        expect(fake.calls).toEqual([])
        expect(fake.peek(STORAGE_KEY)).toBe(PRIOR_TEXT)
      },
    )

    it('accepts a tasks array whose own toJSON returns its own elements, and the text loads back', () => {
      const tasks = [validTask()]
      withToJson(tasks, () => Array.from(tasks))
      const state: AppState = { ...validState(), tasks }
      const fake = createFakeStorage()
      expect(save(state, fake)).toEqual({ ok: true })
      expect(fake.calls).toHaveLength(1)
      const written = fake.peek(STORAGE_KEY)
      expect(written).not.toBeNull()
      const result = load(NOW, fake)
      expect(result.kind).toBe('loaded')
      expect(result.state).toStrictEqual(JSON.parse(written ?? ''))
    })
  })
})

// ---------------------------------------------------------------------------
// checkedText (D14, D22)
// ---------------------------------------------------------------------------

describe('checkedText', () => {
  it('returns JSON.stringify(state) for a valid state', () => {
    const state = validState()
    expect(checkedText(state)).toBe(JSON.stringify(state))
  })

  it.each(OUTPUT_CHECK_CASES)('returns null for %s', (_label, makeState) => {
    const state = makeState()
    // Same order as save: the first Validator check reads the value once
    // (this is the first read of the title getter in case (c)), then
    // checkedText runs.
    expect(validateStoredState(state).ok).toBe(true)
    expect(checkedText(state)).toBeNull()
  })
})
