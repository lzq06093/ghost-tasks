// Storage_Notice text (GT-09, Requirement 1, D1, D2, D8): a pure mapping from
// plain values (the load kind, the backup key and whether the latest save
// failed) to the one notice line. No imports, no browser globals and no clock.

/** The four Load_Result kinds, as a local union (D1). */
export type NoticeLoadKind = 'loaded' | 'empty' | 'recovered' | 'unavailable'

/** Load_Result 'unavailable' (1.3). */
export const UNAVAILABLE_TEXT =
  "This browser isn't letting us save, so your changes will be lost when you close the page."

/** Load_Result 'recovered' with a null backup key (1.2). */
export const RECOVERED_NO_BACKUP_TEXT =
  "We couldn't read your saved tasks, so nothing will be saved in this session to keep them safe."

/** Save_Result with `ok` false (1.4). */
export const SAVE_FAILED_TEXT =
  "We couldn't save your latest change. We'll try again with your next one."

/** Load_Result 'recovered' with a string backup key, shown in full (1.1). */
export function recoveredText(backupKey: string): string {
  return `We couldn't read your saved tasks, so we kept a copy under "${backupKey}" and started a fresh list.`
}

/** Saving paused in demo time (1.9), the lowest-priority case. */
export const DEMO_NOT_SAVED_TEXT =
  "Demo time: changes aren't saved. Back to real time or a reload returns to your saved tasks."
/**
 * The one notice to show, or '' when no case holds (1.1 to 1.6, 1.8).
 * First match wins (D2): unavailable, recovered with a null key, save failed,
 * recovered with a string key, then saving paused in demo time. `backupKey` is ignored unless `loadKind` is
 * 'recovered'.
 */
export function storageNoticeText(
  loadKind: NoticeLoadKind,
  backupKey: string | null,
  saveFailed: boolean,
  savingPausedForDemo: boolean,
): string {
  if (loadKind === 'unavailable') return UNAVAILABLE_TEXT
  if (loadKind === 'recovered' && backupKey === null) return RECOVERED_NO_BACKUP_TEXT
  if (saveFailed) return SAVE_FAILED_TEXT
  if (loadKind === 'recovered' && backupKey !== null) return recoveredText(backupKey)
  if (savingPausedForDemo) return DEMO_NOT_SAVED_TEXT
  return ''
}
