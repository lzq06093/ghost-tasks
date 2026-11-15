// Property tests for the task operations, run over generated operation
// sequences and reachable states.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  DAY_MS,
  HISTORY_LIMIT,
  HOUR_MS,
  LATE_REWARD,
  MAX_SOUL_ENERGY,
  MIN_SOUL_ENERGY,
  MINUTE_MS,
  ON_TIME_REWARD,
  STREAK_BONUS,
  STREAK_BONUS_INTERVAL,
  SUBJECT_MAX_LENGTH,
  TITLE_MAX_LENGTH,
} from './constants.ts'
import { floorDiv } from './calendar.ts'
import { formatInstant, localDate, parseInstant } from './instant.ts'
import { settleEnergy } from './settlement.ts'
import { deriveGhosts, taskStatus } from './status.ts'
import { computeStreak } from './streak.ts'
import { addTask, completeTask, deleteTask, updateTask } from './tasks.ts'
import type { AppState, DayRecord, NewTaskInput, Task, TaskId, TaskPatch } from './types.ts'
import { validateTaskInput } from './validation.ts'
import {
  NUM_RUNS,
  SEQUENCE_NUM_RUNS,
  appStateViolations,
  arbInvalidInstant,
  arbReachable,
  arbScenario,
  arbSubject,
  arbTitle,
  deepFreeze,
  performCall,
  runScenario,
} from './test-arbitraries.ts'
import type { DueChoice, InvalidNowTarget, Reachable } from './test-arbitraries.ts'

/** How the completion moment is placed relative to the clock (Property 10). */
type CompletionTiming =
  | { readonly kind: 'onTime'; readonly fraction: number }
  | { readonly kind: 'atDue' }
  | { readonly kind: 'late'; readonly deltaMs: number }
  | { readonly kind: 'acrossMidnight'; readonly extraDays: number; readonly deltaMs: number }

const arbCompletionTiming: fc.Arbitrary<CompletionTiming> = fc.oneof(
  fc.record({ kind: fc.constant('onTime' as const), fraction: fc.double({ min: 0, max: 1, noNaN: true }) }),
  fc.record({ kind: fc.constant('atDue' as const) }),
  fc.record({
    kind: fc.constant('late' as const),
    deltaMs: fc.oneof(
      fc.constant(0),
      fc.integer({ min: 0, max: 2 * HOUR_MS }),
      fc.integer({ min: 0, max: 4 * DAY_MS }),
    ),
  }),
  fc.record({
    kind: fc.constant('acrossMidnight' as const),
    extraDays: fc.integer({ min: 0, max: 2 }),
    deltaMs: fc.constantFrom(0, 1, MINUTE_MS, HOUR_MS),
  }),
)

/**
 * The completion moment in epoch ms, never earlier than the clock.
 * When the task is already overdue at the clock, the on-time choices fall
 * back to the clock itself (which is then a late completion).
 */
function completionMs(
  timing: CompletionTiming,
  clockMs: number,
  dueMs: number,
  offsetMinutes: number,
): number {
  switch (timing.kind) {
    case 'onTime':
      return dueMs >= clockMs ? clockMs + Math.floor(timing.fraction * (dueMs - clockMs)) : clockMs
    case 'atDue':
      return Math.max(clockMs, dueMs)
    case 'late':
      return Math.max(clockMs, dueMs + 1) + timing.deltaMs
    case 'acrossMidnight': {
      // The first local midnight after the clock, in the scenario offset.
      const offsetMs = offsetMinutes * MINUTE_MS
      const localDay = floorDiv(clockMs + offsetMs, DAY_MS)
      const midnightMs = (localDay + 1 + timing.extraDays) * DAY_MS - offsetMs
      return midnightMs + timing.deltaMs
    }
  }
}

/** Model of the history update: +1 in `field` for `date`, sorted, limited. */
function modelHistory(
  history: readonly DayRecord[],
  date: string,
  field: 'onTime' | 'late',
): DayRecord[] {
  const existing = history.find((record) => record.date === date)
  const records: DayRecord[] =
    existing === undefined
      ? [...history, { date, onTime: 0, late: 0, newGhosts: 0, [field]: 1 }]
      : history.map((record) =>
          record.date === date ? { ...record, [field]: record[field] + 1 } : record,
        )
  records.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return records.slice(-HISTORY_LIMIT)
}

function modelClamp(value: number): number {
  return Math.min(MAX_SOUL_ENERGY, Math.max(MIN_SOUL_ENERGY, value))
}

/** Property 10 model: settle first, then complete, reward, file and bonus. */
function modelComplete(state: AppState, task: Task, now: string): AppState {
  const settled = settleEnergy(state, now)
  const nowMs = parseInstant(now)
  const dueMs = parseInstant(task.dueAt)
  if (nowMs === null || dueMs === null) {
    throw new RangeError('model: invalid instant')
  }
  const onTime = nowMs <= dueMs
  const today = localDate(now)
  const before = settled.history.find((record) => record.date === today)
  const history = modelHistory(settled.history, today, onTime ? 'onTime' : 'late')
  let soulEnergy = modelClamp(settled.soulEnergy + (onTime ? ON_TIME_REWARD : LATE_REWARD))
  const becameGood =
    onTime && (before === undefined || (before.onTime === 0 && before.newGhosts === 0))
  if (becameGood) {
    const streak = computeStreak(history, today)
    if (streak > 0 && streak % STREAK_BONUS_INTERVAL === 0) {
      soulEnergy = modelClamp(soulEnergy + STREAK_BONUS)
    }
  }
  return {
    ...settled,
    tasks: settled.tasks.map((t) => (t.id === task.id ? { ...t, completedAt: now } : t)),
    history,
    soulEnergy,
  }
}

// --- Property 11 support ----------------------------------------------------

/** Id of the task a rejection case adds first. Scenario ids are t0..t7. */
const SETUP_TASK_ID = 'p11-setup'

/** A fresh id for addTask cases that must fail for another reason. */
const FRESH_TASK_ID = 'p11-fresh'

/** An id that no task in any generated state has. */
const ABSENT_TASK_ID = 'p11-absent'

/** A field rule that the generated input or patch breaks. */
type FieldFault = 'title-empty' | 'title-too-long' | 'subject-too-long' | 'due-invalid' | 'due-in-past'

const arbFieldFault: fc.Arbitrary<FieldFault> = fc.constantFrom<FieldFault>(
  'title-empty',
  'title-too-long',
  'subject-too-long',
  'due-invalid',
  'due-in-past',
)

/** dueAt choices for a haunted task: future, past, invalid, or the key with value undefined. */
type DueSpec = DueChoice | { readonly kind: 'undefined' }

/** A patch whose dueAt is still relative to the clock of the call. */
interface PatchSpec {
  readonly title?: string
  readonly subject?: string | undefined
  readonly due?: DueSpec
}

/** A patch that carries only keys updateTask must ignore. */
interface ForeignKeyPatch extends TaskPatch {
  readonly id?: string
  readonly createdAt?: string
  readonly completedAt?: string | null
}

type RejectionCase =
  | { readonly kind: 'invalidNow'; readonly op: InvalidNowTarget; readonly value: string }
  | {
      readonly kind: 'addFaultyInput'
      readonly fault: FieldFault
      readonly title: string
      readonly subject: string | undefined
      readonly due: DueChoice
    }
  | { readonly kind: 'addEmptyId'; readonly title: string; readonly dueDeltaMs: number }
  | { readonly kind: 'addDuplicateId'; readonly index: number; readonly title: string; readonly dueDeltaMs: number }
  | { readonly kind: 'updateUnknownId'; readonly patch: PatchSpec }
  | { readonly kind: 'updateCompleted'; readonly patch: PatchSpec; readonly delayMs: number }
  | {
      readonly kind: 'updateHaunted'
      readonly dueDeltaMs: number
      readonly latenessMs: number
      readonly settleFirst: boolean
      readonly patch: PatchSpec
    }
  | { readonly kind: 'updateFaultyField'; readonly fault: FieldFault; readonly leadMs: number; readonly patch: PatchSpec }
  | { readonly kind: 'updateNoKey'; readonly foreignKeys: boolean }
  | { readonly kind: 'deleteUnknownId' }
  | { readonly kind: 'completeUnknownId' }
  | { readonly kind: 'completeCompleted'; readonly delayMs: number }

/** Titles and subjects that pass validation (some padded with whitespace). */
const arbValidTitle: fc.Arbitrary<string> = fc.constantFrom('Read chapter 4', '  Essay draft ', 'Lab report')
const arbValidSubject: fc.Arbitrary<string | undefined> = fc.constantFrom(undefined, '', 'Biology', ' Maths ')

/** Titles that are empty after trimming. */
const arbEmptyTitle: fc.Arbitrary<string> = fc.constantFrom('', ' ', '   ', '\t\n', '\u00A0', '\u3000 ')

/** Text with more than `maxLength` code points after trimming. */
function arbTooLong(maxLength: number): fc.Arbitrary<string> {
  return fc
    .tuple(fc.integer({ min: maxLength + 1, max: maxLength + 10 }), fc.constantFrom('\u{1F47B}', 'a', '\u00E9'))
    .map(([length, char]) => ` ${char.repeat(length)} `)
}

/** Offsets at or after the clock (never in the past). */
const arbFutureDeltaMs: fc.Arbitrary<number> = fc.oneof(
  fc.constant(0),
  fc.integer({ min: 1, max: 6 * DAY_MS }),
)

/** Offsets strictly before the clock. */
const arbPastDeltaMs: fc.Arbitrary<number> = fc.oneof(
  fc.constant(-1),
  fc.integer({ min: -2 * DAY_MS, max: -1 }),
)

const arbFutureDue: fc.Arbitrary<DueChoice> = arbFutureDeltaMs.map((deltaMs): DueChoice => ({ kind: 'offset', deltaMs }))
const arbPastDue: fc.Arbitrary<DueChoice> = arbPastDeltaMs.map((deltaMs): DueChoice => ({ kind: 'offset', deltaMs }))
const arbInvalidDue: fc.Arbitrary<DueChoice> = arbInvalidInstant.map((value): DueChoice => ({ kind: 'invalid', value }))

/** Patches with at least one recognised key and values that would pass on an active task. */
const arbAcceptablePatch: fc.Arbitrary<PatchSpec> = fc
  .record({ title: arbValidTitle, subject: arbValidSubject, due: arbFutureDue }, { requiredKeys: [] })
  .filter((patch) => Object.keys(patch).length > 0)

/** Patches with at least one recognised key and any values. */
const arbAnyPatch: fc.Arbitrary<PatchSpec> = fc
  .record(
    {
      title: fc.oneof(arbValidTitle, arbTitle),
      subject: fc.oneof(arbValidSubject, arbSubject),
      due: fc.oneof(arbFutureDue, arbPastDue, arbInvalidDue, fc.constant<DueSpec>({ kind: 'undefined' })),
    },
    { requiredKeys: [] },
  )
  .filter((patch) => Object.keys(patch).length > 0)

/** Patches that always carry the key dueAt, with any value (D13). */
const arbHauntedPatch: fc.Arbitrary<PatchSpec> = fc
  .record(
    {
      title: arbValidTitle,
      subject: arbValidSubject,
      due: fc.oneof(arbFutureDue, arbPastDue, arbInvalidDue, fc.constant<DueSpec>({ kind: 'undefined' })),
    },
    { requiredKeys: ['due'] },
  )

/** New-task fields where the field named by `fault` is broken. */
function arbFaultyInput(fault: FieldFault): fc.Arbitrary<RejectionCase> {
  const title =
    fault === 'title-empty'
      ? arbEmptyTitle
      : fault === 'title-too-long'
        ? arbTooLong(TITLE_MAX_LENGTH)
        : fc.oneof(arbValidTitle, arbTitle)
  const subject = fault === 'subject-too-long' ? arbTooLong(SUBJECT_MAX_LENGTH) : fc.oneof(arbValidSubject, arbSubject)
  const due =
    fault === 'due-invalid'
      ? arbInvalidDue
      : fault === 'due-in-past'
        ? arbPastDue
        : fc.oneof(arbFutureDue, arbPastDue, arbInvalidDue)
  return fc
    .record({ title, subject, due })
    .map(({ title: t, subject: s, due: d }): RejectionCase => ({ kind: 'addFaultyInput', fault, title: t, subject: s, due: d }))
}

/** A patch where the field named by `fault` is broken; other keys are valid. */
function arbFaultyPatch(fault: FieldFault): fc.Arbitrary<PatchSpec> {
  const valid = fc.record({ title: arbValidTitle, subject: arbValidSubject }, { requiredKeys: [] })
  const broken: fc.Arbitrary<PatchSpec> =
    fault === 'title-empty'
      ? arbEmptyTitle.map((title) => ({ title }))
      : fault === 'title-too-long'
        ? arbTooLong(TITLE_MAX_LENGTH).map((title) => ({ title }))
        : fault === 'subject-too-long'
          ? arbTooLong(SUBJECT_MAX_LENGTH).map((subject) => ({ subject }))
          : fault === 'due-invalid'
            ? arbInvalidDue.map((due) => ({ due }))
            : arbPastDue.map((due) => ({ due }))
  return fc.tuple(valid, broken).map(([v, b]): PatchSpec => ({ ...v, ...b }))
}

/** Every rejection case listed in Property 11. */
const arbRejectionCase: fc.Arbitrary<RejectionCase> = fc.oneof(
  fc
    .record({
      op: fc.constantFrom<InvalidNowTarget>('add', 'update', 'delete', 'complete', 'settle'),
      value: arbInvalidInstant,
    })
    .map(({ op, value }): RejectionCase => ({ kind: 'invalidNow', op, value })),
  arbFieldFault.chain(arbFaultyInput),
  fc
    .record({ title: arbValidTitle, dueDeltaMs: arbFutureDeltaMs })
    .map(({ title, dueDeltaMs }): RejectionCase => ({ kind: 'addEmptyId', title, dueDeltaMs })),
  fc
    .record({ index: fc.nat({ max: 15 }), title: arbValidTitle, dueDeltaMs: arbFutureDeltaMs })
    .map(({ index, title, dueDeltaMs }): RejectionCase => ({ kind: 'addDuplicateId', index, title, dueDeltaMs })),
  arbAcceptablePatch.map((patch): RejectionCase => ({ kind: 'updateUnknownId', patch })),
  fc
    .record({ patch: arbAnyPatch, delayMs: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 3 * DAY_MS })) })
    .map(({ patch, delayMs }): RejectionCase => ({ kind: 'updateCompleted', patch, delayMs })),
  fc
    .record({
      dueDeltaMs: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 2 * HOUR_MS })),
      latenessMs: fc.oneof(
        fc.constantFrom(1, DAY_MS, DAY_MS + 1, 3 * DAY_MS),
        fc.integer({ min: 1, max: 5 * DAY_MS }),
      ),
      settleFirst: fc.boolean(),
      patch: arbHauntedPatch,
    })
    .map(({ dueDeltaMs, latenessMs, settleFirst, patch }): RejectionCase => ({
      kind: 'updateHaunted',
      dueDeltaMs,
      latenessMs,
      settleFirst,
      patch,
    })),
  arbFieldFault.chain((fault) =>
    fc
      .record({ leadMs: fc.integer({ min: HOUR_MS, max: 3 * DAY_MS }), patch: arbFaultyPatch(fault) })
      .map(({ leadMs, patch }): RejectionCase => ({ kind: 'updateFaultyField', fault, leadMs, patch })),
  ),
  fc.boolean().map((foreignKeys): RejectionCase => ({ kind: 'updateNoKey', foreignKeys })),
  fc.constant<RejectionCase>({ kind: 'deleteUnknownId' }),
  fc.constant<RejectionCase>({ kind: 'completeUnknownId' }),
  fc
    .oneof(fc.constant(0), fc.integer({ min: 1, max: 3 * DAY_MS }))
    .map((delayMs): RejectionCase => ({ kind: 'completeCompleted', delayMs })),
)

function instantAt(reachable: Reachable, deltaMs: number): string {
  return formatInstant(reachable.nowMs + deltaMs, reachable.offsetMinutes)
}

function resolveDueChoice(due: DueChoice, nowMs: number, offsetMinutes: number): string {
  return due.kind === 'invalid' ? due.value : formatInstant(nowMs + due.deltaMs, offsetMinutes)
}

/** Builds the patch; a present `due` always writes the key dueAt, also as undefined. */
function resolvePatch(spec: PatchSpec, nowMs: number, offsetMinutes: number): TaskPatch {
  const patch: { title?: string; subject?: string; dueAt?: string } = {}
  if (Object.hasOwn(spec, 'title')) {
    patch.title = spec.title
  }
  if (Object.hasOwn(spec, 'subject')) {
    patch.subject = spec.subject
  }
  if (spec.due !== undefined) {
    patch.dueAt = spec.due.kind === 'undefined' ? undefined : resolveDueChoice(spec.due, nowMs, offsetMinutes)
  }
  return patch
}

function findById(state: AppState, id: TaskId): Task | undefined {
  return state.tasks.find((task) => task.id === id)
}

/** Adds the setup task through addTask at the clock; fails the run if rejected. */
function withSetupTask(reachable: Reachable, dueDeltaMs: number): AppState {
  const input: NewTaskInput = { id: SETUP_TASK_ID, title: 'Setup task', dueAt: instantAt(reachable, dueDeltaMs) }
  const state = addTask(reachable.state, input, reachable.now)
  if (findById(state, SETUP_TASK_ID) === undefined) {
    throw new Error('P11 setup: addTask rejected the setup task')
  }
  return state
}

/** Adds the setup task and completes it at the clock, through real operations. */
function withCompletedSetupTask(reachable: Reachable): AppState {
  const state = completeTask(withSetupTask(reachable, HOUR_MS), SETUP_TASK_ID, reachable.now)
  if (findById(state, SETUP_TASK_ID)?.completedAt === null) {
    throw new Error('P11 setup: completeTask rejected the setup task')
  }
  return state
}

/** The state handed to the rejected call, and what the call returned. */
interface RejectionRun {
  readonly state: AppState
  readonly result: AppState
}

function runRejection(reachable: Reachable, rejection: RejectionCase): RejectionRun {
  const { nowMs, now, offsetMinutes } = reachable
  switch (rejection.kind) {
    case 'invalidNow': {
      // Otherwise acceptable arguments, so only the invalid `now` is wrong.
      const state = reachable.state.tasks.length > 0 ? reachable.state : withSetupTask(reachable, HOUR_MS)
      const id = state.tasks[0].id
      const bad = rejection.value
      switch (rejection.op) {
        case 'add':
          return {
            state,
            result: addTask(state, { id: FRESH_TASK_ID, title: 'Fresh task', dueAt: instantAt(reachable, HOUR_MS) }, bad),
          }
        case 'update':
          return { state, result: updateTask(state, id, { title: 'Edited title' }, bad) }
        case 'delete':
          return { state, result: deleteTask(state, id, bad) }
        case 'complete':
          return { state, result: completeTask(state, id, bad) }
        case 'settle':
          return { state, result: settleEnergy(state, bad) }
      }
    }
    case 'addFaultyInput': {
      const input: NewTaskInput = {
        id: FRESH_TASK_ID,
        title: rejection.title,
        subject: rejection.subject,
        dueAt: resolveDueChoice(rejection.due, nowMs, offsetMinutes),
      }
      // Guard: the generator really produced input that validation rejects.
      expect(validateTaskInput(input, now)).toContain(rejection.fault)
      return { state: reachable.state, result: addTask(reachable.state, input, now) }
    }
    case 'addEmptyId': {
      const input: NewTaskInput = { id: '', title: rejection.title, dueAt: instantAt(reachable, rejection.dueDeltaMs) }
      return { state: reachable.state, result: addTask(reachable.state, input, now) }
    }
    case 'addDuplicateId': {
      const state = reachable.state.tasks.length > 0 ? reachable.state : withSetupTask(reachable, HOUR_MS)
      const input: NewTaskInput = {
        id: state.tasks[rejection.index % state.tasks.length].id,
        title: rejection.title,
        dueAt: instantAt(reachable, rejection.dueDeltaMs),
      }
      return { state, result: addTask(state, input, now) }
    }
    case 'updateUnknownId': {
      const patch = resolvePatch(rejection.patch, nowMs, offsetMinutes)
      return { state: reachable.state, result: updateTask(reachable.state, ABSENT_TASK_ID, patch, now) }
    }
    case 'updateCompleted': {
      const state = withCompletedSetupTask(reachable)
      const callMs = nowMs + rejection.delayMs
      const patch = resolvePatch(rejection.patch, callMs, offsetMinutes)
      return { state, result: updateTask(state, SETUP_TASK_ID, patch, formatInstant(callMs, offsetMinutes)) }
    }
    case 'updateHaunted': {
      // Add a task, let the clock pass its dueAt, optionally settle, then
      // patch dueAt at the later clock (D13).
      const added = withSetupTask(reachable, rejection.dueDeltaMs)
      const laterMs = nowMs + rejection.dueDeltaMs + rejection.latenessMs
      const later = formatInstant(laterMs, offsetMinutes)
      const state = rejection.settleFirst ? settleEnergy(added, later) : added
      const task = findById(state, SETUP_TASK_ID)
      if (task === undefined) {
        throw new Error('P11 setup: the setup task is missing')
      }
      expect(taskStatus(task, later)).toBe('haunted')
      const patch = resolvePatch(rejection.patch, laterMs, offsetMinutes)
      expect(Object.hasOwn(patch, 'dueAt')).toBe(true)
      return { state, result: updateTask(state, SETUP_TASK_ID, patch, later) }
    }
    case 'updateFaultyField': {
      // The setup task is active (due at least 1 h ahead), so only the
      // broken field can cause the rejection.
      const state = withSetupTask(reachable, rejection.leadMs)
      const patch = resolvePatch(rejection.patch, nowMs, offsetMinutes)
      return { state, result: updateTask(state, SETUP_TASK_ID, patch, now) }
    }
    case 'updateNoKey': {
      const state = withSetupTask(reachable, HOUR_MS)
      const foreign: ForeignKeyPatch = { id: 'replaced-id', createdAt: now, completedAt: now }
      const patch: TaskPatch = rejection.foreignKeys ? foreign : {}
      return { state, result: updateTask(state, SETUP_TASK_ID, patch, now) }
    }
    case 'deleteUnknownId':
      return { state: reachable.state, result: deleteTask(reachable.state, ABSENT_TASK_ID, now) }
    case 'completeUnknownId':
      return { state: reachable.state, result: completeTask(reachable.state, ABSENT_TASK_ID, now) }
    case 'completeCompleted': {
      const state = withCompletedSetupTask(reachable)
      const callMs = nowMs + rejection.delayMs
      return { state, result: completeTask(state, SETUP_TASK_ID, formatInstant(callMs, offsetMinutes)) }
    }
  }
}

// --- Property 12 support ----------------------------------------------------

/** Text as passed to the operation, and the value it must be stored as. */
interface PaddedText {
  readonly raw: string
  readonly trimmed: string
}

/** A subject as passed (possibly the value undefined) and as stored. */
interface SubjectText {
  readonly raw: string | undefined
  readonly trimmed: string
}

/** Leading or trailing whitespace that String.prototype.trim removes. */
const arbPadding: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(' ', '\t', '\n', '\u00A0', '\u3000'), { maxLength: 3 })
  .map((chars) => chars.join(''))

/**
 * A core text that is already trimmed, with `minLength` to `maxLength` code
 * points, padded with whitespace on both sides. The core is the expected
 * stored value, so the oracle does not call trim itself.
 */
function arbPaddedText(minLength: number, maxLength: number): fc.Arbitrary<PaddedText> {
  const core = fc.string({ unit: 'binary', minLength, maxLength }).filter((s) => s.trim() === s)
  return fc
    .tuple(arbPadding, core, arbPadding)
    .map(([left, middle, right]): PaddedText => ({ raw: left + middle + right, trimmed: middle }))
}

/** A valid subject: padded text of 0 to 40 code points, or the value undefined. */
const arbAcceptedSubject: fc.Arbitrary<SubjectText> = fc.oneof(
  { arbitrary: arbPaddedText(0, SUBJECT_MAX_LENGTH), weight: 4 },
  { arbitrary: fc.constant<SubjectText>({ raw: undefined, trimmed: '' }), weight: 1 },
)

/** How far the clock moves before the accepted call, so settlement has work to do. */
const arbAdvanceMs: fc.Arbitrary<number> = fc.oneof(
  fc.constant(0),
  fc.integer({ min: 1, max: 2 * HOUR_MS }),
  fc.integer({ min: 1, max: 10 * DAY_MS }),
  fc
    .tuple(fc.integer({ min: 1, max: 5 }), fc.constantFrom(-1, 0, 1))
    .map(([days, nudge]) => days * DAY_MS + nudge),
)

/** An accepted patch: title, subject and/or a dueAt at or after the call. */
interface AcceptedPatchSpec {
  readonly title?: PaddedText
  readonly subject?: SubjectText
  readonly dueDeltaMs?: number
}

type AcceptedEdit =
  | {
      readonly kind: 'add'
      readonly id: string
      readonly title: PaddedText
      readonly subject?: SubjectText
      readonly dueDeltaMs: number
    }
  | { readonly kind: 'update'; readonly pick: number; readonly patch: AcceptedPatchSpec; readonly extraKeys: boolean }
  | { readonly kind: 'delete'; readonly pick: number }

const arbAcceptedEdit: fc.Arbitrary<AcceptedEdit> = fc.oneof(
  fc
    .record(
      {
        // The prefix keeps the id apart from scenario ids (t0..t7) and setup ids.
        id: fc.string({ minLength: 0, maxLength: 8 }).map((suffix) => `p12-${suffix}`),
        title: arbPaddedText(1, TITLE_MAX_LENGTH),
        subject: arbAcceptedSubject,
        dueDeltaMs: arbFutureDeltaMs,
      },
      { requiredKeys: ['id', 'title', 'dueDeltaMs'] },
    )
    .map((fields): AcceptedEdit => ({ kind: 'add', ...fields })),
  fc
    .record({
      pick: fc.nat(),
      patch: fc
        .record(
          { title: arbPaddedText(1, TITLE_MAX_LENGTH), subject: arbAcceptedSubject, dueDeltaMs: arbFutureDeltaMs },
          { requiredKeys: [] },
        )
        .filter((patch) => Object.keys(patch).length > 0),
      extraKeys: fc.boolean(),
    })
    .map((fields): AcceptedEdit => ({ kind: 'update', ...fields })),
  fc.nat().map((pick): AcceptedEdit => ({ kind: 'delete', pick })),
)

/** What the accepted call returned, and the settle-then-change model result. */
interface AcceptedRun {
  readonly result: AppState
  readonly expected: AppState
}

function runAcceptedEdit(reachable: Reachable, edit: AcceptedEdit, advanceMs: number): AcceptedRun {
  const { offsetMinutes } = reachable
  const callMs = reachable.nowMs + advanceMs
  const callNow = formatInstant(callMs, offsetMinutes)

  switch (edit.kind) {
    case 'add': {
      const dueAt = formatInstant(callMs + edit.dueDeltaMs, offsetMinutes)
      const input: NewTaskInput =
        edit.subject === undefined
          ? { id: edit.id, title: edit.title.raw, dueAt }
          : { id: edit.id, title: edit.title.raw, subject: edit.subject.raw, dueAt }
      // Guard: the generator really produced input that validation accepts.
      expect(validateTaskInput(input, callNow)).toStrictEqual([])
      const state = reachable.state
      const settled = settleEnergy(state, callNow)
      const task: Task = {
        id: edit.id,
        title: edit.title.trimmed,
        subject: edit.subject === undefined ? '' : edit.subject.trimmed,
        dueAt,
        createdAt: callNow,
        completedAt: null,
      }
      return {
        result: addTask(state, input, callNow),
        expected: { ...settled, tasks: [...settled.tasks, task] },
      }
    }
    case 'update': {
      const spec = edit.patch
      const hasDueAt = spec.dueDeltaMs !== undefined
      // D13: a patch with dueAt only goes to a task that is active at the call.
      const fits = (task: Task): boolean =>
        task.completedAt === null && (!hasDueAt || taskStatus(task, callNow) === 'active')
      let state = reachable.state
      let candidates = state.tasks.filter(fits)
      if (candidates.length === 0) {
        // Due one hour after the call, so the setup task is active then.
        state = withSetupTask(reachable, advanceMs + HOUR_MS)
        candidates = state.tasks.filter(fits)
      }
      const task = candidates[edit.pick % candidates.length]

      const patch: { -readonly [K in keyof ForeignKeyPatch]: ForeignKeyPatch[K] } = {}
      if (edit.extraKeys) {
        patch.id = 'replaced-id'
        patch.createdAt = callNow
        patch.completedAt = callNow
      }
      if (spec.title !== undefined) {
        patch.title = spec.title.raw
      }
      if (spec.subject !== undefined) {
        patch.subject = spec.subject.raw
      }
      const dueAt =
        spec.dueDeltaMs === undefined ? task.dueAt : formatInstant(callMs + spec.dueDeltaMs, offsetMinutes)
      if (hasDueAt) {
        patch.dueAt = dueAt
      }

      const settled = settleEnergy(state, callNow)
      const updated: Task = {
        ...task,
        title: spec.title === undefined ? task.title : spec.title.trimmed,
        subject: spec.subject === undefined ? task.subject : spec.subject.trimmed,
        dueAt,
      }
      return {
        result: updateTask(state, task.id, patch, callNow),
        expected: { ...settled, tasks: settled.tasks.map((t) => (t.id === task.id ? updated : t)) },
      }
    }
    case 'delete': {
      const state = reachable.state.tasks.length > 0 ? reachable.state : withSetupTask(reachable, advanceMs + HOUR_MS)
      const id = state.tasks[edit.pick % state.tasks.length].id
      const settled = settleEnergy(state, callNow)
      return {
        result: deleteTask(state, id, callNow),
        expected: { ...settled, tasks: settled.tasks.filter((t) => t.id !== id) },
      }
    }
  }
}

describe('task operation properties', () => {
  // Feature: domain-core, Property 1: Soul Energy stays an integer from 0 to 100
  // **Validates: Requirements 11.1, 11.2, 13.1**
  it('keeps soulEnergy an integer from 0 to 100 after every step', () => {
    fc.assert(
      fc.property(arbScenario, (scenario) => {
        for (const step of runScenario(scenario)) {
          // `before` of the first step is the initial state; every later
          // `before` is the previous step's `after`.
          for (const state of [step.before, step.after]) {
            expect(Number.isInteger(state.soulEnergy)).toBe(true)
            expect(state.soulEnergy).toBeGreaterThanOrEqual(MIN_SOUL_ENERGY)
            expect(state.soulEnergy).toBeLessThanOrEqual(MAX_SOUL_ENERGY)
          }
        }
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 6: Every returned state survives a JSON round trip
  // **Validates: Requirements 1.3, 13.1**
  it('returns states that survive a JSON round trip after every step', () => {
    fc.assert(
      fc.property(arbScenario, (scenario) => {
        for (const step of runScenario(scenario)) {
          // toStrictEqual also fails on undefined-valued keys, NaN,
          // Infinity and non-plain objects, which JSON cannot carry.
          expect(JSON.parse(JSON.stringify(step.after))).toStrictEqual(step.after)
        }
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 8: Every returned state is a Valid_AppState
  // **Validates: Requirements 1.4, 9.1, 9.2, 9.3**
  it('returns a Valid_AppState after every step', () => {
    fc.assert(
      fc.property(arbScenario, (scenario) => {
        for (const step of runScenario(scenario)) {
          // Comparing the list of violations (not a boolean) makes a failure
          // message name every broken rule.
          expect(appStateViolations(step.after)).toStrictEqual([])
        }
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 10: Completion applies the reward, the day record and the bonus
  // **Validates: Requirements 6.3, 6.4, 6.5, 6.6, 6.7, 11.2**
  it('completes a task as the settle-then-reward model says', () => {
    fc.assert(
      fc.property(
        arbReachable,
        fc.nat(),
        arbCompletionTiming,
        (reachable, taskIndex, timing) => {
          const open = reachable.state.tasks.filter((task) => task.completedAt === null)
          fc.pre(open.length > 0)
          const task = open[taskIndex % open.length]
          const dueMs = parseInstant(task.dueAt)
          if (dueMs === null) {
            throw new RangeError('reachable state holds an invalid dueAt')
          }
          const nowMs = completionMs(timing, reachable.nowMs, dueMs, reachable.offsetMinutes)
          const now = formatInstant(nowMs, reachable.offsetMinutes)
          expect(completeTask(reachable.state, task.id, now)).toStrictEqual(
            modelComplete(reachable.state, task, now),
          )
        },
      ),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 11: Rejected calls return the same reference
  // **Validates: Requirements 2.3, 2.4, 3.8, 3.9, 4.3, 4.4, 4.5, 4.6, 4.7, 5.2, 6.1, 6.2**
  it('returns the input state itself for every rejected call', () => {
    fc.assert(
      fc.property(arbReachable, arbRejectionCase, arbInvalidInstant, (reachable, rejection, invalidNow) => {
        const { state, result } = runRejection(reachable, rejection)
        expect(result).toBe(state)
        // Requirement 2.4: no ghosts for an invalid `now`.
        expect(deriveGhosts(state.tasks, invalidNow)).toStrictEqual([])
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 12: Accepted edits match settle-then-change
  // **Validates: Requirements 3.1, 4.1, 4.2, 5.1, 12.3**
  it('applies accepted add, update and delete calls to the settled state', () => {
    fc.assert(
      fc.property(arbReachable, arbAcceptedEdit, arbAdvanceMs, (reachable, edit, advanceMs) => {
        const { result, expected } = runAcceptedEdit(reachable, edit, advanceMs)
        expect(result).toStrictEqual(expected)
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: domain-core, Property 15: Domain functions never modify their arguments
  // **Validates: Requirements 12.1**
  it('never modifies deep-frozen arguments and behaves as on unfrozen ones', () => {
    fc.assert(
      fc.property(arbScenario, (scenario) => {
        for (const step of runScenario(scenario)) {
          if (step.call === null) {
            continue
          }
          // `expected` is the untouched reference copy; `frozen` is the copy
          // the call receives. ES modules run in strict mode, so any write to
          // a frozen object throws a TypeError.
          const expected = structuredClone(step.call)
          const frozen = deepFreeze(structuredClone(step.call))
          let result: AppState | undefined
          expect(() => {
            result = performCall(frozen)
          }).not.toThrow()
          expect(frozen).toStrictEqual(expected)
          // Freezing must not change the behaviour of the call.
          expect(result).toStrictEqual(step.after)
          // A rejected call (same reference in the unfrozen run) must also
          // return its frozen state argument itself.
          if (step.after === step.call.state) {
            expect(result).toBe(frozen.state)
          }
        }
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
  })
})
