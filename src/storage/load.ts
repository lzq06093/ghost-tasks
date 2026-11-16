// Load of the storage layer: reads the stored text, classifies it, and backs
// up text that cannot be used before falling back to the initial state.

import { SCHEMA_VERSION, createInitialState, isValidInstant } from '../domain/index.ts'
import type { AppState } from '../domain/index.ts'
import { resolveStorage } from './browser-storage.ts'
import { parseJson } from './json.ts'
import { MAX_BACKUP_CANDIDATES, STORAGE_KEY, backupCandidateKey } from './keys.ts'
import type { LoadResult, StorageLike } from './types.ts'
import { isPlainObject, validateStoredState } from './validate.ts'

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

/**
 * Requirements 5 and 6. Reads the text under STORAGE_KEY, classifies it and,
 * when it cannot be used, backs it up before falling back to the initial
 * state. Throws RangeError only when now is not a Valid_Instant, before any
 * Storage method is called (D24). A loaded state is returned unchanged and
 * not settled.
 */
export function load(now: string, storage?: StorageLike | null): LoadResult {
  if (!isValidInstant(now)) {
    throw new RangeError('load: now is not a valid instant')
  }
  const initial = createInitialState(now)
  // Resolved in the body, not as a default parameter, so the check above
  // runs first (D24).
  const target = resolveStorage(storage)
  if (target === null) {
    return { kind: 'unavailable', state: initial, safeToSave: false }
  }

  // unknown: a broken storage may return a value of any type (D12).
  let text: unknown
  try {
    text = target.getItem(STORAGE_KEY)
  } catch {
    return { kind: 'unavailable', state: initial, safeToSave: false }
  }
  if (text === null) {
    return { kind: 'empty', state: initial, safeToSave: true }
  }
  if (typeof text !== 'string') {
    return { kind: 'unavailable', state: initial, safeToSave: false }
  }

  const parsed = parseJson(text)
  // The version check runs before the Validator and reads only
  // schemaVersion (D3, D25).
  if (parsed.ok && isUnsupportedVersionValue(parsed.value)) {
    return recover(target, text, 'unsupported-version', now, initial)
  }
  if (parsed.ok) {
    const check = validateStoredState(parsed.value)
    if (check.ok) {
      return { kind: 'loaded', state: check.state, safeToSave: true }
    }
  }
  return recover(target, text, 'corrupt', now, initial)
}

/**
 * Requirement 6: backs up the Stored_Text under the first free
 * Backup_Candidate, then removes STORAGE_KEY. When no backup was written,
 * STORAGE_KEY is left untouched and safeToSave is false. setItem is called
 * only with the Backup_Key and removeItem only with STORAGE_KEY. Never throws.
 */
function recover(
  storage: StorageLike,
  storedText: string,
  reason: 'corrupt' | 'unsupported-version',
  now: string,
  initial: AppState,
): LoadResult {
  const search = findBackupKey(storage, now)
  if (search.kind !== 'free') {
    return { kind: 'recovered', reason, backupKey: null, state: initial, safeToSave: false }
  }
  try {
    storage.setItem(search.key, storedText)
  } catch {
    return { kind: 'recovered', reason, backupKey: null, state: initial, safeToSave: false }
  }
  try {
    storage.removeItem(STORAGE_KEY)
  } catch {
    // Ignored (D2): the backup holds the text, so a later save cannot lose it.
  }
  return { kind: 'recovered', reason, backupKey: search.key, state: initial, safeToSave: true }
}

// ---------------------------------------------------------------------------
// Version check
// ---------------------------------------------------------------------------

/**
 * Unsupported_Version_Value (D3, D25): a Plain_Object with an own number
 * `schemaVersion` other than SCHEMA_VERSION. Reads no other field. Never
 * throws: a throwing read (for example a revoked Proxy) gives false.
 */
export function isUnsupportedVersionValue(value: unknown): boolean {
  try {
    if (!isPlainObject(value) || !Object.hasOwn(value, 'schemaVersion')) {
      return false
    }
    // Read once, so a getter cannot answer differently for the two checks.
    const version = value.schemaVersion
    return typeof version === 'number' && version !== SCHEMA_VERSION
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Backup key search
// ---------------------------------------------------------------------------

/** Outcome of the Backup_Candidate search (D1). */
export type BackupKeySearch =
  | { kind: 'free'; key: string }
  | { kind: 'probe-failed' }
  | { kind: 'exhausted' }

/**
 * D1: probes Backup_Candidates 1..MAX_BACKUP_CANDIDATES for `now` in order
 * with getItem. The first candidate whose getItem returns null is free. Any
 * other returned value, including undefined or a non-string, means taken. A
 * throwing probe stops the search. Calls no other Storage method and never
 * throws.
 */
export function findBackupKey(storage: StorageLike, now: string): BackupKeySearch {
  for (let n = 1; n <= MAX_BACKUP_CANDIDATES; n++) {
    const key = backupCandidateKey(now, n)
    let existing: unknown
    try {
      existing = storage.getItem(key)
    } catch {
      return { kind: 'probe-failed' }
    }
    if (existing === null) {
      return { kind: 'free', key }
    }
  }
  return { kind: 'exhausted' }
}
