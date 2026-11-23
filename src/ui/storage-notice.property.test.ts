import * as fc from 'fast-check'
import { describe, it, expect } from 'vitest'
import { NUM_RUNS } from '../domain/test-arbitraries.ts'
import { storageNoticeText, type NoticeLoadKind } from './storage-notice.ts'

/** Every Load_Result kind; each run checks all of them. */
const LOAD_KINDS: readonly NoticeLoadKind[] = ['loaded', 'empty', 'recovered', 'unavailable']

// The notice texts, copied from requirements.md (criteria 1.1 to 1.4), not
// imported from the helper, so a changed constant also fails this test.
const UNAVAILABLE =
  "This browser isn't letting us save, so your changes will be lost when you close the page."
const RECOVERED_NO_BACKUP =
  "We couldn't read your saved tasks, so nothing will be saved in this session to keep them safe."
const SAVE_FAILED = "We couldn't save your latest change. We'll try again with your next one."
const DEMO_NOT_SAVED =
  "Demo time: changes aren't saved. Back to real time or a reload returns to your saved tasks."
const RECOVERED_PREFIX = 'We couldn\'t read your saved tasks, so we kept a copy under "'
const RECOVERED_SUFFIX = '" and started a fresh list.'

/** The plain values the Storage_Notice is computed from (D1). */
interface NoticeInput {
  readonly loadKind: NoticeLoadKind
  readonly backupKey: string | null
  readonly saveFailed: boolean
  readonly savingPausedForDemo: boolean
}

type NoticeCase = 'unavailable' | 'recovered-null-key' | 'save-failed' | 'recovered-with-key' | 'demo-paused'

interface PriorityRow {
  readonly name: NoticeCase
  /** The acceptance criterion this row stands for. */
  readonly criterion: string
  /** The full condition of the criterion, checked on its own. */
  readonly holds: (input: NoticeInput) => boolean
  readonly text: (input: NoticeInput) => string
}

/**
 * Requirement 1.6, highest priority first: 1.3, 1.2, 1.4, 1.1, then 1.9. Each row states
 * its criterion's whole condition, so several rows can hold at once; the
 * expected notice is the first row that holds, and '' when none holds (1.8).
 */
const PRIORITY_TABLE: readonly PriorityRow[] = [
  {
    name: 'unavailable',
    criterion: '1.3',
    holds: ({ loadKind }) => loadKind === 'unavailable',
    text: () => UNAVAILABLE,
  },
  {
    name: 'recovered-null-key',
    criterion: '1.2',
    holds: ({ loadKind, backupKey }) => loadKind === 'recovered' && backupKey === null,
    text: () => RECOVERED_NO_BACKUP,
  },
  {
    name: 'save-failed',
    criterion: '1.4',
    holds: ({ saveFailed }) => saveFailed,
    text: () => SAVE_FAILED,
  },
  {
    name: 'recovered-with-key',
    criterion: '1.1',
    holds: ({ loadKind, backupKey }) => loadKind === 'recovered' && typeof backupKey === 'string',
    // holds() has ruled out null, so `?? ''` never applies.
    text: ({ backupKey }) => `${RECOVERED_PREFIX}${backupKey ?? ''}${RECOVERED_SUFFIX}`,
  },
  {
    name: 'demo-paused',
    criterion: '1.9',
    holds: ({ savingPausedForDemo }) => savingPausedForDemo,
    text: () => DEMO_NOT_SAVED,
  },
]

type ExpectedNotice = {
  readonly name: NoticeCase | 'none'
  readonly criterion: string
  readonly text: string
}

function expectedNotice(input: NoticeInput): ExpectedNotice {
  const row = PRIORITY_TABLE.find((candidate) => candidate.holds(input))
  return row === undefined
    ? { name: 'none', criterion: '1.8', text: '' }
    : { name: row.name, criterion: row.criterion, text: row.text(input) }
}

/** Quotes, markup, entities, replacement patterns and line breaks. */
const TRICKY_PARTS: readonly string[] = [
  '"',
  "'",
  '`',
  '<b>x</b>',
  '</p><p>',
  '<img src=x onerror="1">',
  '&quot;',
  '&lt;',
  '$&',
  '$1',
  '$$',
  '\\',
  '\n',
]

/** Keys built from tricky parts mixed with any short strings. */
const arbTrickyKey: fc.Arbitrary<string> = fc
  .array(fc.oneof(fc.constantFrom(...TRICKY_PARTS), fc.string({ maxLength: 8 })), {
    minLength: 1,
    maxLength: 10,
  })
  .map((parts) => parts.join(''))

/** A backup key: null, any string, a long string, tricky text, or a real-shaped key. */
const arbBackupKey: fc.Arbitrary<string | null> = fc.oneof(
  { arbitrary: fc.constant(null), weight: 2 },
  { arbitrary: fc.string(), weight: 2 },
  { arbitrary: fc.string({ unit: 'binary', minLength: 200, maxLength: 2000 }), weight: 1 },
  { arbitrary: arbTrickyKey, weight: 2 },
  {
    arbitrary: fc
      .constantFrom('2026-10-31T12:00:00.000+09:00', '1970-01-01T00:00:00.000-05:30')
      .map((stamp) => `ghost-tasks:corrupt:${stamp}`),
    weight: 1,
  },
)

describe('storage-notice properties', () => {
  // Feature: mobile-accessibility, Property 4: The highest-priority notice, with the full key
  it('shows the text of the highest-priority case that holds, with the full backup key', () => {
    /** **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.6, 1.8** */
    const seen = new Set<NoticeCase | 'none'>()
    fc.assert(
      fc.property(arbBackupKey, (backupKey) => {
        // The load kind and saveFailed have few values, so every run checks
        // every combination of them with the generated key.
        for (const loadKind of LOAD_KINDS) {
          for (const saveFailed of [false, true]) {
           for (const savingPausedForDemo of [false, true]) {
            const input: NoticeInput = { loadKind, backupKey, saveFailed, savingPausedForDemo }
            const expected = expectedNotice(input)
            const actual = storageNoticeText(loadKind, backupKey, saveFailed, savingPausedForDemo)
            seen.add(expected.name)

            expect(actual, `${loadKind}, saveFailed ${String(saveFailed)}, demo ${String(savingPausedForDemo)}: criterion ${expected.criterion}`).toBe(
              expected.text,
            )

            if (expected.name === 'recovered-with-key' && backupKey !== null) {
              // The key appears verbatim and in full between the quotes (1.1).
              expect(actual).toContain(backupKey)
              expect(actual.slice(RECOVERED_PREFIX.length, actual.length - RECOVERED_SUFFIX.length)).toBe(
                backupKey,
              )
            }
           }
          }
        }
      }),
      { numRuns: NUM_RUNS },
    )
    // Every row of the table and the empty case were exercised.
    expect([...seen].sort()).toStrictEqual(
      ['demo-paused', 'none', 'recovered-null-key', 'recovered-with-key', 'save-failed', 'unavailable'].sort(),
    )
  })
})
