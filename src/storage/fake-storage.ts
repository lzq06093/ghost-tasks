// In-memory storage for tests (D17). Test support only: never imported by the
// barrel or by any production module.

import type { StorageLike } from './types.ts'

/** The three storage methods a fault plan can target. */
export type StorageMethod = 'getItem' | 'setItem' | 'removeItem'

/** One logged call. */
export interface StorageCall {
  /** 0-based position in the call log. */
  readonly index: number
  readonly method: StorageMethod
  readonly key: string
  /** setItem only. */
  readonly value?: string
}

/** `return` is honoured for getItem only; for other methods it is treated as no fault. */
export type Fault =
  | { readonly kind: 'throw'; readonly error: unknown }
  | { readonly kind: 'return'; readonly value: unknown }

/** Chooses a fault for a call, or null for normal behavior. */
export type FaultPlan = (call: StorageCall) => Fault | null

/** A plan that never faults. */
export const NO_FAULTS: FaultPlan = () => null

export interface FakeStorage extends StorageLike {
  /** Every call in order, including faulted ones. */
  readonly calls: readonly StorageCall[]
  /** Reads an entry without logging a call. */
  peek(key: string): string | null
  /** A copy of all entries, without logging a call. */
  snapshot(): ReadonlyMap<string, string>
}

/**
 * Creates a Fake_Storage holding `entries`. A call that the plan does not
 * fault behaves like the Web Storage API. A faulted call is logged, changes
 * nothing, and then throws `fault.error` or, for getItem only, returns
 * `fault.value`.
 */
export function createFakeStorage(
  entries: Iterable<readonly [string, string]> = [],
  plan: FaultPlan = NO_FAULTS,
): FakeStorage {
  const store = new Map<string, string>(entries)
  const calls: StorageCall[] = []

  function record(method: StorageMethod, key: string, value?: string): StorageCall {
    const call: StorageCall =
      value === undefined
        ? { index: calls.length, method, key }
        : { index: calls.length, method, key, value }
    calls.push(call)
    return call
  }

  return {
    get calls(): readonly StorageCall[] {
      return calls
    },

    getItem(key: string): string | null {
      const name = String(key)
      const fault = plan(record('getItem', name))
      if (fault !== null) {
        if (fault.kind === 'throw') throw fault.error
        // A return fault hands back the planned value as it is, so tests can
        // simulate a broken storage that answers with a non-string (D12, D17).
        return fault.value as string | null
      }
      const stored = store.get(name)
      return stored === undefined ? null : stored
    },

    setItem(key: string, value: string): void {
      const name = String(key)
      const text = String(value)
      const fault = plan(record('setItem', name, text))
      if (fault !== null && fault.kind === 'throw') throw fault.error
      store.set(name, text)
    },

    removeItem(key: string): void {
      const name = String(key)
      const fault = plan(record('removeItem', name))
      if (fault !== null && fault.kind === 'throw') throw fault.error
      store.delete(name)
    },

    peek(key: string): string | null {
      const stored = store.get(key)
      return stored === undefined ? null : stored
    },

    snapshot(): ReadonlyMap<string, string> {
      return new Map(store)
    },
  }
}
