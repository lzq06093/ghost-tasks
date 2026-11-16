// Shared types of the storage layer.

import type { AppState } from '../domain/index.ts'

/** The three Web Storage methods the storage layer uses. */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Result of load. safeToSave false means saving could overwrite the only copy of the data. */
export type LoadResult =
  | { kind: 'loaded'; state: AppState; safeToSave: true }
  | { kind: 'empty'; state: AppState; safeToSave: true }
  | {
      kind: 'recovered'
      reason: 'corrupt' | 'unsupported-version'
      backupKey: string | null
      state: AppState
      safeToSave: boolean
    }
  | { kind: 'unavailable'; state: AppState; safeToSave: false }

/** Result of save. */
export type SaveResult =
  | { ok: true }
  | { ok: false; reason: 'unavailable' | 'quota-exceeded' | 'invalid-state' | 'write-failed' }

/** Result of validateStoredState. Problems name a path and a rule only. */
export type StoredStateCheck =
  | { ok: true; state: AppState }
  | { ok: false; problems: string[] }
