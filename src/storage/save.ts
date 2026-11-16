// Writing the AppState and classifying write failures.

import type { AppState } from '../domain/index.ts'
import { resolveStorage } from './browser-storage.ts'
import { parseJson } from './json.ts'
import { STORAGE_KEY } from './keys.ts'
import type { SaveResult, StorageLike } from './types.ts'
import { validateStoredState } from './validate.ts'

/**
 * Validates and writes the AppState under STORAGE_KEY (Requirement 7).
 * Never throws.
 *
 * Order: first Validator check (no Storage call, the storage argument is not
 * resolved yet), then the storage argument is resolved in the body (D24),
 * then the output check of checkedText (D14, D22), then one setItem. Only
 * errors thrown by setItem are classified as quota or write failures.
 */
export function save(state: AppState, storage?: StorageLike | null): SaveResult {
  if (!validateStoredState(state).ok) {
    return { ok: false, reason: 'invalid-state' }
  }
  const target = resolveStorage(storage)
  if (target === null) {
    return { ok: false, reason: 'unavailable' }
  }
  const text = checkedText(state)
  if (text === null) {
    return { ok: false, reason: 'invalid-state' }
  }
  try {
    // The exact text that checkedText parsed and validated (Requirement 8.2).
    target.setItem(STORAGE_KEY, text)
    return { ok: true }
  } catch (error) {
    return { ok: false, reason: isQuotaError(error) ? 'quota-exceeded' : 'write-failed' }
  }
}

/**
 * D14 output check (D22): JSON.stringify(state), then parseJson of that text,
 * then validateStoredState of the parsed value. Returns the text when every
 * step succeeds and the Validator accepts, else null. Every step runs inside
 * one try, and a thrown value always gives null. Never throws, calls no
 * Storage method. The parsed value is only checked, never returned.
 */
export function checkedText(state: unknown): string | null {
  try {
    // JSON.stringify can return undefined at runtime (for example when a root
    // toJSON returns undefined or a function), so the result is read as
    // unknown and checked.
    const text: unknown = JSON.stringify(state)
    if (typeof text !== 'string') {
      return null
    }
    const parsed = parseJson(text)
    if (!parsed.ok) {
      return null
    }
    if (!validateStoredState(parsed.value).ok) {
      return null
    }
    return text
  } catch {
    return null
  }
}

/**
 * Narrows an object value to a Record view so that its properties can be
 * read without a cast. A function is not an object here (D23).
 */
function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Quota_Error by duck typing on name and code (D5, D23). Returns false unless
 * the thrown value is a non-null object. Reads name and then code, both
 * before comparing, inside one try, so a throwing getter for either gives
 * false. Never throws.
 */
export function isQuotaError(error: unknown): boolean {
  if (!isObjectRecord(error)) {
    return false
  }
  try {
    const name = error.name
    const code = error.code
    return (
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      code === 22 ||
      code === 1014
    )
  } catch {
    return false
  }
}
