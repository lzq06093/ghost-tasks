// Storage keys of Ghost Tasks.

/** Key of the saved AppState. */
export const STORAGE_KEY = 'ghost-tasks:v1'

/** Prefix of every backup key for stored text that could not be used. */
export const BACKUP_KEY_PREFIX = 'ghost-tasks:corrupt:'

/** Number of Backup_Candidates tried (D1). */
export const MAX_BACKUP_CANDIDATES = 100

/**
 * The n-th Backup_Candidate for `now` (1-based): n = 1 gives
 * BACKUP_KEY_PREFIX + now, n >= 2 gives BACKUP_KEY_PREFIX + now + '#' + n.
 * `now` is used exactly as written (D8).
 */
export function backupCandidateKey(now: string, n: number): string {
  return n === 1 ? BACKUP_KEY_PREFIX + now : BACKUP_KEY_PREFIX + now + '#' + n
}

/** Key of the one-time Fog_Hint flag; the value '1' means the hint was seen (GT-10b). Separate from the AppState key. */
export const FOG_HINT_SEEN_KEY = 'ghost-tasks:fog-hint-seen'
