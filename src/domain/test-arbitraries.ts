// Shared fast-check arbitraries for the domain property tests.
//
// This module is test support only. It is never imported by production code
// or by the barrel, so it is never bundled. It is scanned by the
// Source_Scan_Test like a production module: printable ASCII only, and all
// randomness comes from fast-check.
//
// Sections:
//   1. Run counts
//   2. Instants (Property 14 and every property that needs a `now`)
//   3. Titles and subjects (Property 13)
//   4. Tasks (Properties 2 and 9)
//   5. Histories and today (Property 7)
//   6. Operation sequences and reachable states (Properties 1, 3, 4, 5, 6,
//      8, 9, 10, 11, 12 and 15)

import * as fc from 'fast-check'
import {
  DAY_MS,
  HISTORY_LIMIT,
  HOUR_MS,
  MAX_SOUL_ENERGY,
  MIN_SOUL_ENERGY,
  MINUTE_MS,
  SCHEMA_VERSION,
  SUBJECT_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  addTask,
  completeTask,
  createInitialState,
  deleteTask,
  formatInstant,
  isValidInstant,
  isValidLocalDate,
  settleEnergy,
  updateTask,
} from './index.ts'
import type {
  AppState,
  DayRecord,
  NewTaskInput,
  Task,
  TaskId,
  TaskPatch,
} from './index.ts'
// Not in the barrel by design: calendar helpers for generated dates.
import { formatLocalDate, parseLocalDate } from './calendar.ts'
// Code point counting for Property 8 checks. Also exported by the barrel since GT-04; imported directly like the other helpers above.
import { codePointLength } from './validation.ts'

// ---------------------------------------------------------------------------
// 1. Run counts
// ---------------------------------------------------------------------------

/** Runs per property; the minimum required by the design. */
export const NUM_RUNS = 100

/** Runs for operation-sequence properties (1, 6, 8, 15). */
export const SEQUENCE_NUM_RUNS = 200

// ---------------------------------------------------------------------------
// 2. Instants
// ---------------------------------------------------------------------------

/** 2020-01-01T00:00:00Z in epoch milliseconds (inclusive). */
export const RANGE_START_MS = 1_577_836_800_000

/** 2035-01-01T00:00:00Z in epoch milliseconds (exclusive). */
export const RANGE_END_MS = 2_051_222_400_000

/**
 * Integer epoch milliseconds in [RANGE_START_MS, RANGE_END_MS).
 * Whole seconds and whole minutes are drawn often, so that the shortened
 * spellings of arbSpellingOf (no `.sss`, no `:SS`) are exercised.
 */
export const arbEpochMs: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: RANGE_START_MS, max: RANGE_END_MS - 1 }),
  fc
    .integer({ min: RANGE_START_MS / 1000, max: RANGE_END_MS / 1000 - 1 })
    .map((seconds) => seconds * 1000),
  fc
    .integer({ min: RANGE_START_MS / 60_000, max: RANGE_END_MS / 60_000 - 1 })
    .map((minutes) => minutes * 60_000),
)

/** UTC offsets in minutes, including half-hour and 45-minute zones. */
export const arbOffsetMinutes: fc.Arbitrary<number> = fc.constantFrom(
  -720,
  -600,
  -300,
  -180,
  0,
  60,
  330,
  345,
  480,
  540,
  630,
  840,
)

const arbAsciiDigit: fc.Arbitrary<string> = fc.constantFrom(
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
)

// Character positions in `YYYY-MM-DDTHH:MM:SS.sss+HH:MM`, as written by
// formatInstant (29 characters).
const DATE_TIME_END = 19 // end of `YYYY-MM-DDTHH:MM:SS`
const MINUTE_END = 16 // end of `YYYY-MM-DDTHH:MM`
const FRACTION_START = 20
const ZONE_START = 23

/**
 * Valid respellings of one moment. Starts from formatInstant(epochMs, o) for
 * a drawn offset and then optionally:
 * - writes `Z` instead of `+00:00` (offset 0 only),
 * - appends extra fraction digits (they are truncated by parseInstant), or
 * - drops `.sss` when it is `.000`, and then also `:SS` when it is `:00`.
 * Every spelling parses to epochMs.
 */
export function arbSpellingOf(epochMs: number): fc.Arbitrary<string> {
  return fc
    .record({
      offsetMinutes: arbOffsetMinutes,
      useZ: fc.boolean(),
      fraction: fc.constantFrom('keep', 'extend', 'shorten'),
      extraDigits: fc.array(arbAsciiDigit, { minLength: 1, maxLength: 6 }),
      dropSeconds: fc.boolean(),
    })
    .map(({ offsetMinutes, useZ, fraction, extraDigits, dropSeconds }) => {
      const base = formatInstant(epochMs, offsetMinutes)
      const dateTime = base.slice(0, DATE_TIME_END)
      const millis = base.slice(FRACTION_START, ZONE_START)
      const zone = offsetMinutes === 0 && useZ ? 'Z' : base.slice(ZONE_START)

      if (fraction === 'extend') {
        return `${dateTime}.${millis}${extraDigits.join('')}${zone}`
      }
      if (fraction === 'shorten' && millis === '000') {
        const seconds = dateTime.slice(MINUTE_END + 1)
        if (dropSeconds && seconds === '00') {
          return `${dateTime.slice(0, MINUTE_END)}${zone}`
        }
        return `${dateTime}${zone}`
      }
      return `${dateTime}.${millis}${zone}`
    })
}

/** A Valid_Instant inside the generated range, in any supported spelling. */
export const arbInstant: fc.Arbitrary<string> = arbEpochMs.chain(arbSpellingOf)

/** Replaces `length` characters of `value` at `start` with `replacement`. */
function replaceAt(value: string, start: number, length: number, replacement: string): string {
  return value.slice(0, start) + replacement + value.slice(start + length)
}

type Mutation = (base: string) => string

// Each mutation turns a full formatInstant string into an invalid instant.
const fixedMutations: readonly Mutation[] = [
  (s) => replaceAt(s, 5, 2, '00'), // month 00
  (s) => replaceAt(s, 5, 2, '13'), // month 13
  (s) => replaceAt(s, 8, 2, '00'), // day 00
  (s) => replaceAt(s, 8, 2, '32'), // day 32
  (s) => replaceAt(s, 5, 5, '02-30'), // 30 February
  (s) => replaceAt(s, 11, 2, '24'), // hour 24
  (s) => replaceAt(s, 14, 2, '60'), // minute 60
  (s) => replaceAt(s, 17, 2, '60'), // second 60 (no leap second)
  (s) => s.slice(0, ZONE_START) + '+24:00', // offset hour 24
  (s) => s.slice(0, ZONE_START) + '+05:60', // offset minute 60
  (s) => s.slice(0, ZONE_START), // missing offset
  (s) => s.slice(0, ZONE_START) + 'z', // lower-case z
  (s) => replaceAt(s, 10, 1, 't'), // lower-case t
  (s) => replaceAt(s, 10, 1, ' '), // space instead of T
  (s) => replaceAt(s, ZONE_START + 3, 1, ''), // offset without colon, e.g. +0800
  (s) => s.slice(0, DATE_TIME_END) + '.' + s.slice(ZONE_START), // empty fraction
]

// 29 February in years that are not leap years.
const arbNonLeapFeb29: fc.Arbitrary<Mutation> = fc
  .constantFrom('1900', '2021', '2022', '2023', '2025', '2026', '2027', '2100')
  .map((year): Mutation => (s) => replaceAt(s, 0, 10, `${year}-02-29`))

// Indexes of the digit characters in `YYYY-MM-DDTHH:MM:SS.sss+HH:MM`.
const DIGIT_POSITIONS: readonly number[] = [
  0, 1, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15, 17, 18, 20, 21, 22, 24, 25, 27, 28,
]

// Arabic-Indic one, Devanagari one, fullwidth one, Thai one.
const arbNonAsciiDigit: fc.Arbitrary<string> = fc.constantFrom(
  '\u0661',
  '\u0967',
  '\uFF11',
  '\u0E51',
)

const arbNonAsciiDigitMutation: fc.Arbitrary<Mutation> = fc
  .tuple(fc.constantFrom(...DIGIT_POSITIONS), arbNonAsciiDigit)
  .map(([position, digit]): Mutation => (s) => replaceAt(s, position, 1, digit))

const arbMutation: fc.Arbitrary<Mutation> = fc.oneof(
  fc.constantFrom(...fixedMutations),
  arbNonLeapFeb29,
  arbNonAsciiDigitMutation,
)

const arbMutatedInstant: fc.Arbitrary<string> = fc
  .tuple(arbEpochMs, arbOffsetMinutes, arbMutation)
  .map(([epochMs, offsetMinutes, mutate]) => mutate(formatInstant(epochMs, offsetMinutes)))

/**
 * Strings that are not Valid_Instants: targeted mutations of valid strings,
 * plus arbitrary strings filtered by !isValidInstant as a fallback.
 */
export const arbInvalidInstant: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: arbMutatedInstant, weight: 4 },
  { arbitrary: fc.string().filter((s) => !isValidInstant(s)), weight: 1 },
)

// ---------------------------------------------------------------------------
// 3. Titles and subjects
// ---------------------------------------------------------------------------

/**
 * Whitespace characters removed by String.prototype.trim: space, tab,
 * line feed, no-break space and ideographic space.
 */
const arbWhitespaceChar: fc.Arbitrary<string> = fc.constantFrom(
  ' ',
  '\t',
  '\n',
  '\u00A0',
  '\u3000',
)

/** Strings made only of whitespace, including the empty string. */
const arbWhitespace: fc.Arbitrary<string> = fc
  .array(arbWhitespaceChar, { maxLength: 6 })
  .map((chars) => chars.join(''))

/**
 * Mostly astral characters (two UTF-16 units each), plus one BMP character,
 * so UTF-16 length and code point length differ by a varying amount.
 */
const arbAstralChar: fc.Arbitrary<string> = fc.constantFrom(
  '\u{1F47B}', // ghost
  '\u{1F383}', // jack-o-lantern
  '\u{1F319}', // crescent moon
  '\u{2728}', // sparkles (BMP)
  '\u{1F4DA}', // books
  '\u{20BB7}', // CJK extension B ideograph
)

/** Code point lengths just around SUBJECT_MAX_LENGTH and TITLE_MAX_LENGTH. */
const BOUNDARY_LENGTHS: readonly number[] = [
  SUBJECT_MAX_LENGTH - 1,
  SUBJECT_MAX_LENGTH,
  SUBJECT_MAX_LENGTH + 1,
  TITLE_MAX_LENGTH - 1,
  TITLE_MAX_LENGTH,
  TITLE_MAX_LENGTH + 1,
]

/** Strings of exactly 39, 40, 41, 79, 80 or 81 code points, mostly astral. */
const arbBoundaryLengthText: fc.Arbitrary<string> = fc
  .constantFrom(...BOUNDARY_LENGTHS)
  .chain((length) =>
    fc.array(arbAstralChar, { minLength: length, maxLength: length }).map((chars) => chars.join('')),
  )

/**
 * A string with 1..maxLength code points and no leading or trailing
 * whitespace, padded on both sides with whitespace. Trimming it gives a value
 * that passes the length rule for maxLength.
 */
function arbPaddedValid(maxLength: number): fc.Arbitrary<string> {
  const arbCore = fc
    .string({ unit: 'binary', minLength: 1, maxLength })
    .filter((s) => s.length > 0 && s.trim() === s)
  return fc
    .tuple(arbWhitespace, arbCore, arbWhitespace)
    .map(([before, core, after]) => before + core + after)
}

/** Raw text input for one field whose trimmed length limit is maxLength. */
function arbFieldText(maxLength: number): fc.Arbitrary<string> {
  return fc.oneof(
    fc.string({ unit: 'binary', maxLength: 90 }),
    arbWhitespace,
    arbPaddedValid(maxLength),
    arbBoundaryLengthText,
  )
}

/**
 * Title input for validateTaskInput: any code points, whitespace-only,
 * padded valid titles, and astral strings around 40 and 80 code points.
 */
export const arbTitle: fc.Arbitrary<string> = arbFieldText(TITLE_MAX_LENGTH)

/** Subject input: like arbTitle with the subject limit, or undefined. */
export const arbSubject: fc.Arbitrary<string | undefined> = fc.oneof(
  { arbitrary: arbFieldText(SUBJECT_MAX_LENGTH), weight: 5 },
  { arbitrary: fc.constant(undefined), weight: 1 },
)

// ---------------------------------------------------------------------------
// 4. Tasks
// ---------------------------------------------------------------------------

/**
 * Task ids `task-0` .. `task-999`. Ids are not unique across an array:
 * callers that need unique ids use fc.uniqueArray with `(task) => task.id`
 * as the selector, or rename the ids themselves.
 */
const arbTaskId: fc.Arbitrary<string> = fc.nat({ max: 999 }).map((n) => `task-${n}`)

/**
 * Already trimmed text with minLength..maxLength code points: any code
 * points without leading or trailing whitespace, or mostly astral strings
 * at or just below maxLength.
 */
function arbTrimmedText(minLength: number, maxLength: number): fc.Arbitrary<string> {
  return fc.oneof(
    { arbitrary: fc.string({ unit: 'binary', minLength, maxLength }).filter((s) => s.trim() === s), weight: 4 },
    {
      arbitrary: fc
        .array(arbAstralChar, { minLength: Math.max(minLength, maxLength - 1), maxLength })
        .map((chars) => chars.join('')),
      weight: 1,
    },
  )
}

/** Time from createdAt to dueAt: 0 to 14 days. */
const arbLeadTimeMs: fc.Arbitrary<number> = fc.oneof(
  fc.constant(0),
  fc.integer({ min: 1, max: 14 * DAY_MS }),
)

/**
 * Time from dueAt to completedAt, negative for early completion. Exact
 * 24-Hour_Marks and values 1 ms either side of dueAt and of a mark are
 * drawn often, so the at-the-boundary cases of status and settlement occur.
 */
const arbCompletionDeltaMs: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, -1, 1, DAY_MS - 1, DAY_MS, DAY_MS + 1, 2 * DAY_MS, 3 * DAY_MS),
  fc.integer({ min: -3 * DAY_MS, max: 10 * DAY_MS }),
)

/**
 * A valid Task, not necessarily reachable: trimmed title (1..80 code points)
 * and subject (0..40 code points), dueAt and createdAt as Valid_Instants in
 * any supported spelling (createdAt at or before dueAt), and completedAt
 * either null (about half of the time) or a Valid_Instant before, at or
 * after dueAt.
 */
export const arbTask: fc.Arbitrary<Task> = fc
  .record({
    id: arbTaskId,
    title: arbTrimmedText(1, TITLE_MAX_LENGTH),
    subject: arbTrimmedText(0, SUBJECT_MAX_LENGTH),
    dueMs: arbEpochMs,
    leadTimeMs: arbLeadTimeMs,
    completionDeltaMs: fc.option(arbCompletionDeltaMs, { nil: null, freq: 2 }),
  })
  .chain(({ id, title, subject, dueMs, leadTimeMs, completionDeltaMs }) =>
    fc
      .record({
        dueAt: arbSpellingOf(dueMs),
        createdAt: arbSpellingOf(dueMs - leadTimeMs),
        completedAt:
          completionDeltaMs === null
            ? fc.constant<string | null>(null)
            : arbSpellingOf(dueMs + completionDeltaMs).map((s): string | null => s),
      })
      .map(({ dueAt, createdAt, completedAt }): Task => ({
        id,
        title,
        subject,
        dueAt,
        createdAt,
        completedAt,
      })),
  )

// ---------------------------------------------------------------------------
// 5. Histories and today
// ---------------------------------------------------------------------------

/** Day number of RANGE_START_MS (2020-01-01). RANGE_START_MS is a whole day. */
const RANGE_START_DAY = RANGE_START_MS / DAY_MS

/** Day number of RANGE_END_MS (2035-01-01, exclusive). */
const RANGE_END_DAY = RANGE_END_MS / DAY_MS

/** Most segments in one history; 36 segments of at most 10 days is 360. */
const MAX_HISTORY_SEGMENTS = 36

/** Most dates in one segment. */
const MAX_SEGMENT_LENGTH = 10

/** Largest gap between the last date of a segment and the first of the next. */
const MAX_GAP_DAYS = 3

/** Largest number of days one history can span after its start day. */
const MAX_HISTORY_SPAN_DAYS = MAX_HISTORY_SEGMENTS * (MAX_GAP_DAYS - 1 + MAX_SEGMENT_LENGTH)

/** The counts of one DayRecord, without its date. */
type DayCounts = Omit<DayRecord, 'date'>

/**
 * Counts for one date: onTime 0..2, late 0..2, and newGhosts 0 with
 * probability 0.7, else 1..2, so long runs of Good_Days are common.
 */
const arbDayCounts: fc.Arbitrary<DayCounts> = fc.record({
  onTime: fc.integer({ min: 0, max: 2 }),
  late: fc.integer({ min: 0, max: 2 }),
  newGhosts: fc.oneof(
    { arbitrary: fc.constant(0), weight: 7 },
    { arbitrary: fc.integer({ min: 1, max: 2 }), weight: 3 },
  ),
})

/**
 * One run of consecutive dates. gapDays is the distance from the last date
 * of the previous segment (or from the day before the start day) to the
 * first date of this one: 1 continues the run, 2 or 3 leaves a hole.
 */
const arbHistorySegment = fc.record({
  gapDays: fc.integer({ min: 1, max: MAX_GAP_DAYS }),
  days: fc.array(arbDayCounts, { maxLength: MAX_SEGMENT_LENGTH }),
})

/**
 * A valid history (Requirement 9): dates strictly ascending, so sorted and
 * unique, at most 360 records, and non-negative integer counts. Built from a
 * start day number and segments of 0..10 consecutive dates separated by gaps
 * of 1..3 days. All dates lie in 2020..2035 and are written with
 * formatLocalDate.
 */
export const arbHistory: fc.Arbitrary<DayRecord[]> = fc
  .tuple(
    fc.integer({ min: RANGE_START_DAY, max: RANGE_END_DAY - 1 - MAX_HISTORY_SPAN_DAYS }),
    fc.array(arbHistorySegment, { maxLength: MAX_HISTORY_SEGMENTS }),
  )
  .map(([startDay, segments]) => {
    const history: DayRecord[] = []
    // `day` is the day number of the last date placed so far.
    let day = startDay - 1
    for (const segment of segments) {
      day += segment.gapDays - 1
      for (const counts of segment.days) {
        day += 1
        history.push({ date: formatLocalDate(day), ...counts })
      }
    }
    return history
  })

/** Strings that are not valid `YYYY-MM-DD` dates (Requirement 10.5). */
const INVALID_TODAY_VALUES: readonly string[] = ['2025-02-30', '2025-13-01', '20251031', '']

/** A valid `YYYY-MM-DD` date in 2020..2034. */
const arbLocalDate: fc.Arbitrary<string> = fc
  .integer({ min: RANGE_START_DAY, max: RANGE_END_DAY - 1 })
  .map(formatLocalDate)

/**
 * A `today` for computeStreak: a date in the history, the day after its last
 * date, a random valid date, or an invalid string. The first two choices are
 * left out when the history is empty.
 */
export function arbTodayFor(history: readonly DayRecord[]): fc.Arbitrary<string> {
  const choices: fc.Arbitrary<string>[] = [
    arbLocalDate,
    fc.constantFrom(...INVALID_TODAY_VALUES),
  ]
  if (history.length > 0) {
    choices.push(fc.constantFrom(...history.map((record) => record.date)))
    const lastDay = parseLocalDate(history[history.length - 1].date)
    if (lastDay !== null) {
      choices.push(fc.constant(formatLocalDate(lastDay + 1)))
    }
  }
  return fc.oneof(...choices)
}

// ---------------------------------------------------------------------------
// 6. Operation sequences and reachable states
// ---------------------------------------------------------------------------

/** Most operations in one scenario. */
const MAX_SCENARIO_OPS = 40

/** Number of task id slots `t0` .. `t7`; slot 8 stands for the empty id. */
const ID_SLOT_COUNT = 8

/** An id that no generated task ever has. */
const UNKNOWN_TASK_ID = 'no-such-task'

/** A dueAt relative to the clock, or an invalid string. */
export type DueChoice =
  | { readonly kind: 'offset'; readonly deltaMs: number }
  | { readonly kind: 'invalid'; readonly value: string }

/**
 * Which task an operation targets:
 * - `index`: tasks[index % tasks.length],
 * - `last`: the last task in the list (usually the one added most recently),
 * - `unknown`: an id that no task has.
 * With no tasks at all, every choice resolves to the unknown id.
 */
export type TargetChoice =
  | { readonly kind: 'index'; readonly index: number }
  | { readonly kind: 'last' }
  | { readonly kind: 'unknown' }

/**
 * The patch of an `update` operation. A key that is present here is present
 * in the patch, also when its value is undefined. `due` of kind `undefined`
 * writes the key `dueAt` with the value undefined. `extraKeys` adds `id`,
 * `createdAt` and `completedAt`, which updateTask must ignore.
 */
export interface PatchChoice {
  readonly title?: string
  readonly subject?: string | undefined
  readonly due?: DueChoice | { readonly kind: 'undefined' }
  readonly extraKeys: boolean
}

/** The operation that an `invalidNow` step calls with an invalid `now`. */
export type InvalidNowTarget = 'add' | 'update' | 'delete' | 'complete' | 'settle'

/**
 * One step of a scenario. `advance` moves the clock and calls nothing; every
 * other kind calls one domain function with the current clock as `now`
 * (or, for `invalidNow`, with `value` as `now`).
 */
export type Operation =
  | { readonly kind: 'advance'; readonly deltaMs: number }
  | {
      readonly kind: 'add'
      readonly idSlot: number
      readonly title: string
      readonly subject: string | undefined
      readonly due: DueChoice
    }
  | { readonly kind: 'update'; readonly target: TargetChoice; readonly patch: PatchChoice }
  | { readonly kind: 'delete'; readonly target: TargetChoice }
  | { readonly kind: 'complete'; readonly target: TargetChoice }
  | { readonly kind: 'settle' }
  | { readonly kind: 'invalidNow'; readonly op: InvalidNowTarget; readonly value: string }

/** A start moment, one UTC offset for every instant, and the operations. */
export interface Scenario {
  readonly startMs: number
  readonly offsetMinutes: number
  readonly ops: readonly Operation[]
}

/** The exact domain call made by one step, so a test can repeat it. */
export type DomainCall =
  | {
      readonly fn: 'addTask'
      readonly state: AppState
      readonly input: NewTaskInput
      readonly now: string
    }
  | {
      readonly fn: 'updateTask'
      readonly state: AppState
      readonly id: TaskId
      readonly patch: TaskPatch
      readonly now: string
    }
  | { readonly fn: 'deleteTask'; readonly state: AppState; readonly id: TaskId; readonly now: string }
  | { readonly fn: 'completeTask'; readonly state: AppState; readonly id: TaskId; readonly now: string }
  | { readonly fn: 'settleEnergy'; readonly state: AppState; readonly now: string }

/**
 * One executed step. `now` is the `now` passed to the call (for `advance`,
 * the clock after the move). `call` is null for `advance`, and then `after`
 * is `before` itself.
 */
export interface ScenarioStep {
  readonly op: Operation
  readonly before: AppState
  readonly after: AppState
  readonly now: string
  readonly call: DomainCall | null
}

/** The final state of a scenario, its clock and its offset. */
export interface Reachable {
  readonly state: AppState
  readonly nowMs: number
  /** formatInstant(nowMs, offsetMinutes). */
  readonly now: string
  readonly offsetMinutes: number
}

/** Calls the domain function that `call` names with its arguments. */
export function performCall(call: DomainCall): AppState {
  switch (call.fn) {
    case 'addTask':
      return addTask(call.state, call.input, call.now)
    case 'updateTask':
      return updateTask(call.state, call.id, call.patch, call.now)
    case 'deleteTask':
      return deleteTask(call.state, call.id, call.now)
    case 'completeTask':
      return completeTask(call.state, call.id, call.now)
    case 'settleEnergy':
      return settleEnergy(call.state, call.now)
  }
}

// --- Generators -------------------------------------------------------------

/**
 * Clock moves: 0, 1 ms to 2 h, exact multiples of 24 h, multiples of 24 h
 * plus or minus 1 ms, anything up to 10 days, and rarely -1 h to -1 ms
 * (a clock that moved backwards).
 */
const arbAdvanceDeltaMs: fc.Arbitrary<number> = fc.oneof(
  { arbitrary: fc.constant(0), weight: 1 },
  { arbitrary: fc.integer({ min: 1, max: 2 * HOUR_MS }), weight: 3 },
  { arbitrary: fc.integer({ min: 1, max: 10 }).map((k) => k * DAY_MS), weight: 3 },
  {
    arbitrary: fc
      .tuple(fc.integer({ min: 1, max: 10 }), fc.constantFrom(-1, 1))
      .map(([k, sign]) => k * DAY_MS + sign),
    weight: 2,
  },
  { arbitrary: fc.integer({ min: 1, max: 10 * DAY_MS }), weight: 2 },
  { arbitrary: fc.integer({ min: -HOUR_MS, max: -1 }), weight: 1 },
)

/** dueAt offsets from the clock in [-2 days, +6 days], weighted on 0 and +-1 ms. */
const arbDueDeltaMs: fc.Arbitrary<number> = fc.oneof(
  { arbitrary: fc.constantFrom(0, -1, 1), weight: 2 },
  { arbitrary: fc.integer({ min: -2 * DAY_MS, max: 6 * DAY_MS }), weight: 5 },
)

const arbDueChoice: fc.Arbitrary<DueChoice> = fc.oneof(
  { arbitrary: arbDueDeltaMs.map((deltaMs): DueChoice => ({ kind: 'offset', deltaMs })), weight: 6 },
  { arbitrary: arbInvalidInstant.map((value): DueChoice => ({ kind: 'invalid', value })), weight: 1 },
)

const arbTargetChoice: fc.Arbitrary<TargetChoice> = fc.oneof(
  {
    arbitrary: fc.nat({ max: 15 }).map((index): TargetChoice => ({ kind: 'index', index })),
    weight: 5,
  },
  { arbitrary: fc.constant<TargetChoice>({ kind: 'last' }), weight: 2 },
  { arbitrary: fc.constant<TargetChoice>({ kind: 'unknown' }), weight: 1 },
)

/** Titles that pass validation (some padded with whitespace). */
const arbPlainTitle: fc.Arbitrary<string> = fc.constantFrom(
  'Read chapter 4',
  'Essay draft',
  'Lab report',
  '  Revise flashcards ',
  'Problem set 7',
)

/** Subjects that pass validation, including none and padded. */
const arbPlainSubject: fc.Arbitrary<string | undefined> = fc.constantFrom(
  undefined,
  '',
  'Biology',
  'History',
  '  Maths  ',
)

/** Mostly valid titles, sometimes anything from arbTitle (often invalid). */
const arbScenarioTitle: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: arbPlainTitle, weight: 3 },
  { arbitrary: arbTitle, weight: 1 },
)

const arbScenarioSubject: fc.Arbitrary<string | undefined> = fc.oneof(
  { arbitrary: arbPlainSubject, weight: 3 },
  { arbitrary: arbSubject, weight: 1 },
)

/** Slots 0..7 are the ids t0..t7 (duplicates are likely); slot 8 is ''. */
const arbIdSlot: fc.Arbitrary<number> = fc.oneof(
  { arbitrary: fc.integer({ min: 0, max: ID_SLOT_COUNT - 1 }), weight: 9 },
  { arbitrary: fc.constant(ID_SLOT_COUNT), weight: 1 },
)

const arbPatchChoice: fc.Arbitrary<PatchChoice> = fc.record(
  {
    title: arbScenarioTitle,
    subject: arbScenarioSubject,
    due: fc.oneof(
      { arbitrary: arbDueChoice, weight: 4 },
      { arbitrary: fc.constant<{ readonly kind: 'undefined' }>({ kind: 'undefined' }), weight: 1 },
    ),
    extraKeys: fc.boolean(),
  },
  { requiredKeys: ['extraKeys'] },
)

const arbAdvanceOp: fc.Arbitrary<Operation> = arbAdvanceDeltaMs.map(
  (deltaMs): Operation => ({ kind: 'advance', deltaMs }),
)

const arbAddOp: fc.Arbitrary<Operation> = fc
  .record({ idSlot: arbIdSlot, title: arbScenarioTitle, subject: arbScenarioSubject, due: arbDueChoice })
  .map(({ idSlot, title, subject, due }): Operation => ({ kind: 'add', idSlot, title, subject, due }))

const arbUpdateOp: fc.Arbitrary<Operation> = fc
  .record({ target: arbTargetChoice, patch: arbPatchChoice })
  .map(({ target, patch }): Operation => ({ kind: 'update', target, patch }))

const arbDeleteOp: fc.Arbitrary<Operation> = arbTargetChoice.map(
  (target): Operation => ({ kind: 'delete', target }),
)

const arbCompleteOp: fc.Arbitrary<Operation> = arbTargetChoice.map(
  (target): Operation => ({ kind: 'complete', target }),
)

const arbInvalidNowOp: fc.Arbitrary<Operation> = fc
  .record({
    op: fc.constantFrom<InvalidNowTarget>('add', 'update', 'delete', 'complete', 'settle'),
    value: arbInvalidInstant,
  })
  .map(({ op, value }): Operation => ({ kind: 'invalidNow', op, value }))

/** Any single operation, valid and invalid arguments mixed. */
const arbSingleOp: fc.Arbitrary<Operation> = fc.oneof(
  { arbitrary: arbAdvanceOp, weight: 4 },
  { arbitrary: arbAddOp, weight: 4 },
  { arbitrary: arbUpdateOp, weight: 2 },
  { arbitrary: arbDeleteOp, weight: 1 },
  { arbitrary: arbCompleteOp, weight: 3 },
  { arbitrary: fc.constant<Operation>({ kind: 'settle' }), weight: 1 },
  { arbitrary: arbInvalidNowOp, weight: 1 },
)

/**
 * One good day: add a task due within 12 h (possibly exactly now), complete
 * it at once (on time), optionally delete it to free its id slot, then move
 * the clock by about 24 h to the next local date.
 */
const arbGoodDayChunk: fc.Arbitrary<Operation[]> = fc
  .record({
    idSlot: fc.integer({ min: 0, max: ID_SLOT_COUNT - 1 }),
    title: arbPlainTitle,
    subject: arbPlainSubject,
    dueDeltaMs: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 12 * HOUR_MS })),
    cleanUp: fc.boolean(),
    nextDayMs: fc.constantFrom(DAY_MS - 1, DAY_MS, DAY_MS, DAY_MS + 1),
  })
  .map(({ idSlot, title, subject, dueDeltaMs, cleanUp, nextDayMs }): Operation[] => [
    { kind: 'add', idSlot, title, subject, due: { kind: 'offset', deltaMs: dueDeltaMs } },
    { kind: 'complete', target: { kind: 'last' } },
    ...(cleanUp ? [{ kind: 'delete', target: { kind: 'last' } } satisfies Operation] : []),
    { kind: 'advance', deltaMs: nextDayMs },
  ])

/** Three to six good days in a row, so the every-third-day bonus is reached. */
const arbGoodDayRun: fc.Arbitrary<Operation[]> = fc
  .array(arbGoodDayChunk, { minLength: 3, maxLength: 6 })
  .map((chunks) => chunks.flat())

/**
 * A late completion: add a task due within 12 h, let it haunt for 1 ms to
 * 4 days (exact 24-Hour_Marks and 1 ms after them are common), then complete
 * it.
 */
const arbLateChunk: fc.Arbitrary<Operation[]> = fc
  .record({
    idSlot: fc.integer({ min: 0, max: ID_SLOT_COUNT - 1 }),
    title: arbPlainTitle,
    dueDeltaMs: fc.integer({ min: MINUTE_MS, max: 12 * HOUR_MS }),
    latenessMs: fc.oneof(
      fc.constantFrom(1, DAY_MS, DAY_MS + 1, 3 * DAY_MS, 3 * DAY_MS + 1),
      fc.integer({ min: 1, max: 4 * DAY_MS }),
    ),
    observe: fc.boolean(),
  })
  .map(({ idSlot, title, dueDeltaMs, latenessMs, observe }): Operation[] => [
    { kind: 'add', idSlot, title, subject: undefined, due: { kind: 'offset', deltaMs: dueDeltaMs } },
    { kind: 'advance', deltaMs: dueDeltaMs + latenessMs },
    // An optional settle while the ghost still haunts, so its tier is seen.
    ...(observe ? [{ kind: 'settle' } satisfies Operation] : []),
    { kind: 'complete', target: { kind: 'last' } },
  ])

/** Patches that updateTask accepts on an active task (when a key is present). */
const arbValidPatchChoice: fc.Arbitrary<PatchChoice> = fc.record(
  {
    title: arbPlainTitle,
    subject: arbPlainSubject,
    due: fc
      .integer({ min: 0, max: 3 * DAY_MS })
      .map((deltaMs): DueChoice => ({ kind: 'offset', deltaMs })),
    extraKeys: fc.boolean(),
  },
  { requiredKeys: ['extraKeys'] },
)

/**
 * An edit: add a task due 1 h to 3 days ahead, optionally let 0 to 2 h
 * pass, then patch it with valid values (possibly with extra keys).
 */
const arbEditChunk: fc.Arbitrary<Operation[]> = fc
  .record({
    idSlot: fc.integer({ min: 0, max: ID_SLOT_COUNT - 1 }),
    title: arbPlainTitle,
    dueDeltaMs: fc.integer({ min: HOUR_MS, max: 3 * DAY_MS }),
    waitMs: fc.integer({ min: 0, max: 2 * HOUR_MS }),
    patch: arbValidPatchChoice,
  })
  .map(({ idSlot, title, dueDeltaMs, waitMs, patch }): Operation[] => [
    { kind: 'add', idSlot, title, subject: undefined, due: { kind: 'offset', deltaMs: dueDeltaMs } },
    { kind: 'advance', deltaMs: waitMs },
    { kind: 'update', target: { kind: 'last' }, patch },
  ])

/**
 * Neglect: add one to three tasks due within 2 h, then stay away for 3 to
 * 10 days, so ghosts pass many 24-Hour_Marks and energy can reach 0.
 */
const arbNeglectChunk: fc.Arbitrary<Operation[]> = fc
  .record({
    idSlots: fc.array(fc.integer({ min: 0, max: ID_SLOT_COUNT - 1 }), { minLength: 1, maxLength: 3 }),
    dueDeltaMs: fc.integer({ min: 0, max: 2 * HOUR_MS }),
    awayMs: fc.integer({ min: 3 * DAY_MS, max: 10 * DAY_MS }),
  })
  .map(({ idSlots, dueDeltaMs, awayMs }): Operation[] => [
    ...idSlots.map(
      (idSlot): Operation => ({
        kind: 'add',
        idSlot,
        title: 'Neglected task',
        subject: undefined,
        due: { kind: 'offset', deltaMs: dueDeltaMs },
      }),
    ),
    { kind: 'advance', deltaMs: awayMs },
  ])

const arbChunk: fc.Arbitrary<Operation[]> = fc.oneof(
  { arbitrary: arbSingleOp.map((op) => [op]), weight: 8 },
  { arbitrary: arbGoodDayChunk, weight: 2 },
  { arbitrary: arbGoodDayRun, weight: 1 },
  { arbitrary: arbLateChunk, weight: 2 },
  { arbitrary: arbEditChunk, weight: 1 },
  { arbitrary: arbNeglectChunk, weight: 1 },
)

/**
 * A scenario of 0 to 40 operations: single operations of every kind mixed
 * with short patterns (good days, good-day runs, late completions, edits,
 * neglect)
 * that reach haunted tasks, all three ghost tiers, on-time and late
 * completions, the streak bonus, and energy at 0 and at 100.
 */
export const arbScenario: fc.Arbitrary<Scenario> = fc.record({
  startMs: arbEpochMs,
  offsetMinutes: arbOffsetMinutes,
  ops: fc
    .array(arbChunk, { maxLength: 24, size: 'max' })
    .map((chunks) => chunks.flat().slice(0, MAX_SCENARIO_OPS)),
})

// --- Runner -----------------------------------------------------------------

interface Simulation {
  readonly steps: ScenarioStep[]
  readonly state: AppState
  readonly nowMs: number
}

function resolveTarget(tasks: readonly Task[], target: TargetChoice): TaskId {
  if (tasks.length === 0 || target.kind === 'unknown') {
    return UNKNOWN_TASK_ID
  }
  if (target.kind === 'last') {
    return tasks[tasks.length - 1].id
  }
  return tasks[target.index % tasks.length].id
}

function resolveDue(due: DueChoice, nowMs: number, offsetMinutes: number): string {
  return due.kind === 'invalid' ? due.value : formatInstant(nowMs + due.deltaMs, offsetMinutes)
}

function idForSlot(idSlot: number): TaskId {
  return idSlot >= 0 && idSlot < ID_SLOT_COUNT ? `t${idSlot}` : ''
}

/** A patch that also carries keys updateTask must ignore. */
interface ScenarioPatch extends TaskPatch {
  readonly id?: string
  readonly createdAt?: string
  readonly completedAt?: string | null
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] }

function buildPatch(choice: PatchChoice, nowMs: number, offsetMinutes: number): TaskPatch {
  const patch: Mutable<ScenarioPatch> = {}
  if (Object.hasOwn(choice, 'title')) {
    patch.title = choice.title
  }
  if (Object.hasOwn(choice, 'subject')) {
    patch.subject = choice.subject
  }
  if (choice.due !== undefined) {
    patch.dueAt =
      choice.due.kind === 'undefined' ? undefined : resolveDue(choice.due, nowMs, offsetMinutes)
  }
  if (choice.extraKeys) {
    const now = formatInstant(nowMs, offsetMinutes)
    patch.id = 'replaced-id'
    patch.createdAt = now
    patch.completedAt = now
  }
  return patch
}

function buildCall(
  state: AppState,
  op: Exclude<Operation, { readonly kind: 'advance' }>,
  nowMs: number,
  offsetMinutes: number,
): DomainCall {
  const now = formatInstant(nowMs, offsetMinutes)
  switch (op.kind) {
    case 'add': {
      const input: NewTaskInput = {
        id: idForSlot(op.idSlot),
        title: op.title,
        ...(op.subject === undefined ? {} : { subject: op.subject }),
        dueAt: resolveDue(op.due, nowMs, offsetMinutes),
      }
      return { fn: 'addTask', state, input, now }
    }
    case 'update':
      return {
        fn: 'updateTask',
        state,
        id: resolveTarget(state.tasks, op.target),
        patch: buildPatch(op.patch, nowMs, offsetMinutes),
        now,
      }
    case 'delete':
      return { fn: 'deleteTask', state, id: resolveTarget(state.tasks, op.target), now }
    case 'complete':
      return { fn: 'completeTask', state, id: resolveTarget(state.tasks, op.target), now }
    case 'settle':
      return { fn: 'settleEnergy', state, now }
    case 'invalidNow': {
      // Otherwise acceptable arguments, so only the invalid `now` is wrong.
      const id = resolveTarget(state.tasks, { kind: 'index', index: 0 })
      const bad = op.value
      switch (op.op) {
        case 'add':
          return {
            fn: 'addTask',
            state,
            input: { id: 'fresh-task', title: 'Fresh task', dueAt: formatInstant(nowMs + HOUR_MS, offsetMinutes) },
            now: bad,
          }
        case 'update':
          return { fn: 'updateTask', state, id, patch: { title: 'Edited title' }, now: bad }
        case 'delete':
          return { fn: 'deleteTask', state, id, now: bad }
        case 'complete':
          return { fn: 'completeTask', state, id, now: bad }
        case 'settle':
          return { fn: 'settleEnergy', state, now: bad }
      }
    }
  }
}

function simulate(scenario: Scenario): Simulation {
  const { offsetMinutes } = scenario
  let nowMs = scenario.startMs
  let state = createInitialState(formatInstant(nowMs, offsetMinutes))
  const steps: ScenarioStep[] = []
  for (const op of scenario.ops) {
    if (op.kind === 'advance') {
      nowMs += op.deltaMs
      steps.push({ op, before: state, after: state, now: formatInstant(nowMs, offsetMinutes), call: null })
      continue
    }
    const call = buildCall(state, op, nowMs, offsetMinutes)
    const after = performCall(call)
    steps.push({ op, before: state, after, now: call.now, call })
    state = after
  }
  return { steps, state, nowMs }
}

/**
 * Runs a scenario from createInitialState(formatInstant(startMs, offset))
 * with a clock that starts at startMs. Every instant is written with
 * formatInstant and the scenario offset. Returns every step in order.
 */
export function runScenario(scenario: Scenario): ScenarioStep[] {
  return simulate(scenario).steps
}

/** The final state, clock and offset of a generated scenario. */
export const arbReachable: fc.Arbitrary<Reachable> = arbScenario.map((scenario): Reachable => {
  const { state, nowMs } = simulate(scenario)
  return {
    state,
    nowMs,
    now: formatInstant(nowMs, scenario.offsetMinutes),
    offsetMinutes: scenario.offsetMinutes,
  }
})

// --- Valid_AppState check (Property 8) --------------------------------------

const APP_STATE_KEYS: readonly string[] = [
  'energyUpdatedAt',
  'history',
  'schemaVersion',
  'soulEnergy',
  'tasks',
]
const TASK_KEYS: readonly string[] = ['completedAt', 'createdAt', 'dueAt', 'id', 'subject', 'title']
const DAY_RECORD_KEYS: readonly string[] = ['date', 'late', 'newGhosts', 'onTime']

function isPlainObject(value: unknown): value is object {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  )
}

/** Pushes a message when `value` is not a plain object with exactly `expected` keys. */
function checkKeys(value: unknown, expected: readonly string[], label: string, out: string[]): boolean {
  if (!isPlainObject(value)) {
    out.push(`${label} is not a plain object`)
    return false
  }
  const keys = Object.keys(value).sort()
  if (keys.join(',') !== expected.join(',')) {
    out.push(`${label} has keys [${keys.join(', ')}], expected [${expected.join(', ')}]`)
  }
  return true
}

function isNonNegativeInteger(value: unknown): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function checkText(
  value: unknown,
  minLength: number,
  maxLength: number,
  label: string,
  out: string[],
): void {
  if (typeof value !== 'string') {
    out.push(`${label} is not a string`)
    return
  }
  if (value.trim() !== value) {
    out.push(`${label} is not trimmed`)
  }
  const length = codePointLength(value)
  if (length < minLength || length > maxLength) {
    out.push(`${label} has ${length} code points, expected ${minLength}..${maxLength}`)
  }
}

function checkTask(task: Task, label: string, out: string[]): void {
  if (!checkKeys(task, TASK_KEYS, label, out)) {
    return
  }
  if (typeof task.id !== 'string' || task.id === '') {
    out.push(`${label}.id is not a non-empty string`)
  }
  checkText(task.title, 1, TITLE_MAX_LENGTH, `${label}.title`, out)
  checkText(task.subject, 0, SUBJECT_MAX_LENGTH, `${label}.subject`, out)
  if (!isValidInstant(task.dueAt)) {
    out.push(`${label}.dueAt is not a Valid_Instant`)
  }
  if (!isValidInstant(task.createdAt)) {
    out.push(`${label}.createdAt is not a Valid_Instant`)
  }
  if (task.completedAt !== null && !isValidInstant(task.completedAt)) {
    out.push(`${label}.completedAt is neither null nor a Valid_Instant`)
  }
}

function checkDayRecord(record: DayRecord, label: string, out: string[]): void {
  if (!checkKeys(record, DAY_RECORD_KEYS, label, out)) {
    return
  }
  if (!isValidLocalDate(record.date)) {
    out.push(`${label}.date is not a valid YYYY-MM-DD date`)
  }
  for (const field of ['onTime', 'late', 'newGhosts'] as const) {
    if (!isNonNegativeInteger(record[field])) {
      out.push(`${label}.${field} is not a non-negative integer`)
    }
  }
}

/**
 * Every broken Valid_AppState rule of `state`, one message each; [] when the
 * state is valid. Checks exact keys, schemaVersion, task fields (trimmed
 * lengths, unique non-empty ids, valid instants), a history sorted by date
 * with unique dates, at most HISTORY_LIMIT records and non-negative integer
 * counts, an integer soulEnergy in MIN_SOUL_ENERGY..MAX_SOUL_ENERGY and a
 * valid energyUpdatedAt.
 */
export function appStateViolations(state: AppState): string[] {
  const out: string[] = []
  if (!checkKeys(state, APP_STATE_KEYS, 'state', out)) {
    return out
  }
  if (state.schemaVersion !== SCHEMA_VERSION) {
    out.push(`state.schemaVersion is ${String(state.schemaVersion)}, expected ${SCHEMA_VERSION}`)
  }

  if (!Array.isArray(state.tasks)) {
    out.push('state.tasks is not an array')
  } else {
    const seen = new Set<string>()
    state.tasks.forEach((task, i) => {
      checkTask(task, `state.tasks[${i}]`, out)
      if (typeof task === 'object' && task !== null && typeof task.id === 'string') {
        if (seen.has(task.id)) {
          out.push(`state.tasks[${i}].id repeats an earlier id`)
        }
        seen.add(task.id)
      }
    })
  }

  if (!Array.isArray(state.history)) {
    out.push('state.history is not an array')
  } else {
    if (state.history.length > HISTORY_LIMIT) {
      out.push(`state.history has ${state.history.length} records, more than ${HISTORY_LIMIT}`)
    }
    state.history.forEach((record, i) => {
      checkDayRecord(record, `state.history[${i}]`, out)
      if (i > 0) {
        const previous = state.history[i - 1]
        if (!(previous.date < record.date)) {
          out.push(`state.history[${i}] is not strictly after the record before it`)
        }
      }
    })
  }

  const energy = state.soulEnergy
  if (
    typeof energy !== 'number' ||
    !Number.isInteger(energy) ||
    energy < MIN_SOUL_ENERGY ||
    energy > MAX_SOUL_ENERGY
  ) {
    out.push(`state.soulEnergy is ${String(energy)}, expected an integer ${MIN_SOUL_ENERGY}..${MAX_SOUL_ENERGY}`)
  }
  if (!isValidInstant(state.energyUpdatedAt)) {
    out.push('state.energyUpdatedAt is not a Valid_Instant')
  }
  return out
}

// --- Purity helper (Property 15) --------------------------------------------

/**
 * Freezes `value` and every object and array reachable from it, then
 * returns `value`. Domain data contains no cycles.
 */
export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value) as unknown[]) {
      deepFreeze(child)
    }
    Object.freeze(value)
  }
  return value
}
