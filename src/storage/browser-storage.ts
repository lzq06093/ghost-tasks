// Browser access of the storage layer. This is the only storage file that
// touches window or localStorage (D13).

import type { StorageLike } from './types.ts'

/**
 * D4 checks on a host object (normally window): returns host.localStorage
 * when it can be read and is neither null nor undefined, else null. Never
 * throws, never calls a Storage method, keeps no state (D16).
 *
 * The host type declares localStorage as StorageLike | null | undefined
 * rather than unknown. The DOM Storage type is assignable to StorageLike, so
 * window fits this shape and the value is returned without a cast.
 */
export function storageFromHost(
  host: { readonly localStorage?: StorageLike | null | undefined } | undefined,
): StorageLike | null {
  if (host === undefined) {
    return null
  }
  let value: StorageLike | null | undefined
  try {
    // Reading localStorage can throw, for example a SecurityError when
    // site data is blocked.
    value = host.localStorage
  } catch {
    return null
  }
  if (value === null || value === undefined) {
    return null
  }
  return value
}

/** window.localStorage, or null (Requirement 3, D4, D16). Reads it again on every call. */
export function browserStorage(): StorageLike | null {
  // typeof does not throw when window is not declared.
  return storageFromHost(typeof window === 'undefined' ? undefined : window)
}

/** D24: undefined becomes browserStorage(); null and StorageLike values are returned as given. */
export function resolveStorage(storage: StorageLike | null | undefined): StorageLike | null {
  if (storage === undefined) {
    return browserStorage()
  }
  return storage
}
