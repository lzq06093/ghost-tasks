// Validator of the storage layer: checks an unknown stored value against the
// AppState rules.

import type { AppState } from '../domain/index.ts'
import {
  SCHEMA_VERSION,
  TITLE_MAX_LENGTH,
  SUBJECT_MAX_LENGTH,
  HISTORY_LIMIT,
  MIN_SOUL_ENERGY,
  MAX_SOUL_ENERGY,
  isValidInstant,
  isValidLocalDate,
  codePointLength,
} from '../domain/index.ts'
import type { StoredStateCheck } from './types.ts'

// ---------------------------------------------------------------------------
// Expected key lists
// ---------------------------------------------------------------------------

const APP_STATE_KEYS = ['schemaVersion', 'tasks', 'history', 'soulEnergy', 'energyUpdatedAt'] as const
const TASK_KEYS = ['id', 'title', 'subject', 'dueAt', 'createdAt', 'completedAt'] as const
const DAY_RECORD_KEYS = ['date', 'onTime', 'late', 'newGhosts'] as const
const DAY_COUNT_KEYS = ['onTime', 'late', 'newGhosts'] as const

type Problems = string[]

// ---------------------------------------------------------------------------
// Plain_Object check
// ---------------------------------------------------------------------------

/**
 * Plain_Object (D11): typeof 'object', not null, not an array, prototype
 * exactly Object.prototype. May throw for exotic values (for example a revoked
 * Proxy); callers run it inside a try.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  )
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Exact_Keys check (D11, D19). Adds one message per missing expected key and
 * one message with the count of unknown keys; unknown key names come from
 * stored data and are never printed. An own "__proto__" key counts as
 * unknown. Returns the expected keys that are present. May throw for exotic
 * values; callers run it inside a try.
 */
function checkExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  path: string,
  problems: Problems,
): ReadonlySet<string> {
  const ownKeys = new Set(Object.keys(value))
  const present = new Set<string>()
  for (const key of expected) {
    if (ownKeys.has(key)) {
      present.add(key)
    } else {
      problems.push(`${path} is missing key "${key}"`)
    }
  }
  const unknownCount = ownKeys.size - present.size
  if (unknownCount > 0) {
    problems.push(`${path} has ${unknownCount} unknown keys`)
  }
  return present
}

/** A string equal to its own trim() with a code point length from min to max. */
function checkTrimmedText(
  value: unknown,
  min: number,
  max: number,
  path: string,
  problems: Problems,
): void {
  if (typeof value !== 'string') {
    problems.push(`${path} is not a string`)
    return
  }
  if (value !== value.trim()) {
    problems.push(`${path} is not trimmed`)
  }
  const length = codePointLength(value)
  if (length < min || length > max) {
    problems.push(`${path} is not ${min} to ${max} code points long`)
  }
}

/** Checks one task element. Each fixed path is read at most once (D19). */
function checkTask(
  value: unknown,
  path: string,
  problems: Problems,
  seenIds: Map<string, number>,
  index: number,
): void {
  try {
    if (!isPlainObject(value)) {
      problems.push(`${path} is not a plain object`)
      return
    }
    const present = checkExactKeys(value, TASK_KEYS, path, problems)

    if (present.has('id')) {
      const id = value.id
      if (typeof id !== 'string' || id.length === 0) {
        problems.push(`${path}.id is not a non-empty string`)
      }
      if (typeof id === 'string') {
        const earlier = seenIds.get(id)
        if (earlier !== undefined) {
          // D21: name both indexes, never the id text.
          problems.push(`${path}.id repeats tasks[${earlier}].id`)
        } else {
          seenIds.set(id, index)
        }
      }
    }
    if (present.has('title')) {
      checkTrimmedText(value.title, 1, TITLE_MAX_LENGTH, `${path}.title`, problems)
    }
    if (present.has('subject')) {
      checkTrimmedText(value.subject, 0, SUBJECT_MAX_LENGTH, `${path}.subject`, problems)
    }
    if (present.has('dueAt') && !isValidInstant(value.dueAt)) {
      problems.push(`${path}.dueAt is not a valid instant`)
    }
    if (present.has('createdAt') && !isValidInstant(value.createdAt)) {
      problems.push(`${path}.createdAt is not a valid instant`)
    }
    if (present.has('completedAt')) {
      const completedAt = value.completedAt
      if (completedAt !== null && !isValidInstant(completedAt)) {
        problems.push(`${path}.completedAt is neither null nor a valid instant`)
      }
    }
  } catch {
    problems.push(`${path} could not be read`)
  }
}

/**
 * Checks one history record. Returns its date when it is a Valid_Date, else
 * null. Each fixed path is read at most once (D19).
 */
function checkDayRecord(value: unknown, path: string, problems: Problems): string | null {
  try {
    if (!isPlainObject(value)) {
      problems.push(`${path} is not a plain object`)
      return null
    }
    const present = checkExactKeys(value, DAY_RECORD_KEYS, path, problems)

    let date: string | null = null
    if (present.has('date')) {
      const candidate = value.date
      if (isValidLocalDate(candidate)) {
        date = candidate
      } else {
        problems.push(`${path}.date is not a valid YYYY-MM-DD date`)
      }
    }
    for (const field of DAY_COUNT_KEYS) {
      if (!present.has(field)) continue
      const count = value[field]
      // D9: counts must be safe integers, stricter than the domain reference check.
      if (!(typeof count === 'number' && Number.isSafeInteger(count) && count >= 0)) {
        problems.push(`${path}.${field} is not a non-negative safe integer`)
      }
    }
    return date
  } catch {
    problems.push(`${path} could not be read`)
    return null
  }
}

/** Reads one array element inside a try, so a throwing read names its path. */
function readElement(
  list: readonly unknown[],
  index: number,
  path: string,
  problems: Problems,
): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: list[index] }
  } catch {
    problems.push(`${path} could not be read`)
    return { ok: false }
  }
}

// ---------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------

/**
 * Total, pure check of a stored value against the AppState rules
 * (Requirement 4, D6, D7). Reads only the fixed paths of the AppState shape,
 * each at most once, never recurses below them and never writes to the input.
 */
export function validateStoredState(value: unknown): StoredStateCheck {
  const problems: Problems = []

  try {
    if (!isPlainObject(value)) {
      problems.push('state is not a plain object')
    } else {
      const present = checkExactKeys(value, APP_STATE_KEYS, 'state', problems)

      if (present.has('schemaVersion') && value.schemaVersion !== SCHEMA_VERSION) {
        problems.push(`schemaVersion is not ${SCHEMA_VERSION}`)
      }

      if (present.has('tasks')) {
        const tasks = value.tasks
        if (!Array.isArray(tasks)) {
          problems.push('tasks is not an array')
        } else {
          const list: readonly unknown[] = tasks
          const length = list.length
          const seenIds = new Map<string, number>()
          for (let i = 0; i < length; i += 1) {
            const path = `tasks[${i}]`
            const element = readElement(list, i, path, problems)
            if (element.ok) checkTask(element.value, path, problems, seenIds, i)
          }
        }
      }

      if (present.has('history')) {
        const history = value.history
        if (!Array.isArray(history)) {
          problems.push('history is not an array')
        } else {
          const list: readonly unknown[] = history
          const length = list.length
          if (length > HISTORY_LIMIT) {
            problems.push(`history has ${length} records, more than ${HISTORY_LIMIT}`)
          }
          let previousDate: string | null = null
          for (let j = 0; j < length; j += 1) {
            const path = `history[${j}]`
            const element = readElement(list, j, path, problems)
            const date = element.ok ? checkDayRecord(element.value, path, problems) : null
            // D20: compare only when both dates are Valid_Dates.
            if (date !== null && previousDate !== null && !(previousDate < date)) {
              problems.push(`${path}.date is not after history[${j - 1}].date`)
            }
            previousDate = date
          }
        }
      }

      if (present.has('soulEnergy')) {
        const soulEnergy = value.soulEnergy
        // D27: Number.isInteger accepts -0, which JSON writes as 0.
        if (
          !(
            typeof soulEnergy === 'number' &&
            Number.isInteger(soulEnergy) &&
            soulEnergy >= MIN_SOUL_ENERGY &&
            soulEnergy <= MAX_SOUL_ENERGY
          )
        ) {
          problems.push(
            `soulEnergy is not an integer from ${MIN_SOUL_ENERGY} to ${MAX_SOUL_ENERGY}`,
          )
        }
      }

      if (present.has('energyUpdatedAt') && !isValidInstant(value.energyUpdatedAt)) {
        problems.push('energyUpdatedAt is not a valid instant')
      }
    }
  } catch {
    problems.push('state could not be read')
  }

  if (problems.length > 0) return { ok: false, problems }
  // The walk above checked every rule of the AppState type and Requirement 4,
  // so the input is an AppState; this is the only cast in the storage layer.
  return { ok: true, state: value as AppState }
}
