import { describe, expect, it } from 'vitest'
import {
  RECOVERED_NO_BACKUP_TEXT,
  SAVE_FAILED_TEXT,
  UNAVAILABLE_TEXT,
  recoveredText,
  storageNoticeText,
} from './storage-notice.ts'

// The wording of Requirement 1, written out here so a change to the exported
// constants is caught instead of copied.
const UNAVAILABLE =
  "This browser isn't letting us save, so your changes will be lost when you close the page."
const RECOVERED_NO_BACKUP =
  "We couldn't read your saved tasks, so nothing will be saved in this session to keep them safe."
const SAVE_FAILED = "We couldn't save your latest change. We'll try again with your next one."

// A real-shaped backup key: prefix, local time and the user's UTC offset.
const BACKUP_KEY = 'ghost-tasks:corrupt:2026-10-31T12:00:00.000+09:00'
const RECOVERED_WITH_KEY =
  'We couldn\'t read your saved tasks, so we kept a copy under "ghost-tasks:corrupt:2026-10-31T12:00:00.000+09:00" and started a fresh list.'

describe('notice wording', () => {
  it('exports the exact sentences of Requirement 1', () => {
    expect(UNAVAILABLE_TEXT).toBe(UNAVAILABLE)
    expect(RECOVERED_NO_BACKUP_TEXT).toBe(RECOVERED_NO_BACKUP)
    expect(SAVE_FAILED_TEXT).toBe(SAVE_FAILED)
    expect(recoveredText(BACKUP_KEY)).toBe(RECOVERED_WITH_KEY)
  })
})

describe('storageNoticeText', () => {
  it('names the full backup key when recovered with a key (1.1)', () => {
    const text = storageNoticeText('recovered', BACKUP_KEY, false)
    expect(text).toBe(RECOVERED_WITH_KEY)
    expect(text).toContain('"ghost-tasks:corrupt:2026-10-31T12:00:00.000+09:00"')
  })

  it('says nothing will be saved when recovered without a key (1.2)', () => {
    expect(storageNoticeText('recovered', null, false)).toBe(RECOVERED_NO_BACKUP)
  })

  it('warns that changes will be lost when storage is unavailable (1.3)', () => {
    expect(storageNoticeText('unavailable', null, false)).toBe(UNAVAILABLE)
  })

  it('reports a failed save after a normal load (1.4)', () => {
    expect(storageNoticeText('loaded', null, true)).toBe(SAVE_FAILED)
    expect(storageNoticeText('empty', null, true)).toBe(SAVE_FAILED)
  })

  it('shows nothing when no case holds (1.8)', () => {
    expect(storageNoticeText('loaded', null, false)).toBe('')
    expect(storageNoticeText('empty', null, false)).toBe('')
  })

  it.each([
    ['unavailable over save failed', 'unavailable', null, UNAVAILABLE],
    ['unavailable over save failed, key ignored', 'unavailable', BACKUP_KEY, UNAVAILABLE],
    ['recovered without a key over save failed', 'recovered', null, RECOVERED_NO_BACKUP],
    ['save failed over recovered with a key', 'recovered', BACKUP_KEY, SAVE_FAILED],
  ] as const)('shows only the higher-priority notice: %s (1.6)', (_name, loadKind, backupKey, expected) => {
    expect(storageNoticeText(loadKind, backupKey, true)).toBe(expected)
  })
})
