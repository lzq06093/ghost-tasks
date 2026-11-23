// The one-time Fog_Hint flag (GT-10b). It lives under its own key, not in
// AppState, so the exact-keys check of the saved data stays untouched. No
// helper throws; a failed read or write only means the hint may show again.
import { resolveStorage } from './browser-storage.ts'
import { FOG_HINT_SEEN_KEY } from './keys.ts'
import type { StorageLike } from './types.ts'

/** True only when the stored value is exactly '1'; false when storage is missing or throws. */
export function readFogHintSeen(storage?: StorageLike | null): boolean {
  try {
    return resolveStorage(storage)?.getItem(FOG_HINT_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

/** Stores '1'. False instead of throwing, or when storage is missing. */
export function writeFogHintSeen(storage?: StorageLike | null): boolean {
  try {
    const target = resolveStorage(storage)
    if (target === null) return false
    target.setItem(FOG_HINT_SEEN_KEY, '1')
    return true
  } catch {
    return false
  }
}

/** Removes the key. False instead of throwing, or when storage is missing. */
export function clearFogHintSeen(storage?: StorageLike | null): boolean {
  try {
    const target = resolveStorage(storage)
    if (target === null) return false
    target.removeItem(FOG_HINT_SEEN_KEY)
    return true
  } catch {
    return false
  }
}
