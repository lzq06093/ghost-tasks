// Property tests for the storage layer (design.md, Correctness Properties).
//
// All storage property tests and their generators live in this file (D18):
// non-test files under src/storage/ may not import fast-check or
// test-arbitraries.ts, so shared generators cannot live in a support module.

import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  HISTORY_LIMIT,
  createInitialState,
  formatInstant,
  previousLocalDate,
} from '../domain/index.ts'
import type { AppState } from '../domain/index.ts'
import {
  NUM_RUNS,
  SEQUENCE_NUM_RUNS,
  appStateViolations,
  arbInstant,
  arbInvalidInstant,
  arbReachable,
  arbScenario,
  deepFreeze,
  runScenario,
} from '../domain/test-arbitraries.ts'
import { createFakeStorage } from './fake-storage.ts'
import type { FakeStorage, Fault, FaultPlan } from './fake-storage.ts'
import { BACKUP_KEY_PREFIX, STORAGE_KEY, load, save, validateStoredState } from './index.ts'
import { MAX_BACKUP_CANDIDATES, backupCandidateKey } from './keys.ts'
import { isPlainObject } from './validate.ts'

// ---------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------

/**
 * A state after one step of a generated scenario. The step index is drawn
 * and taken modulo the step count. A scenario with no steps gives its start
 * state, createInitialState at the scenario start in the scenario offset.
 */
const arbScenarioStep: fc.Arbitrary<AppState> = fc
  .tuple(arbScenario, fc.nat())
  .map(([scenario, pick]): AppState => {
    const steps = runScenario(scenario)
    const step = steps[pick % Math.max(steps.length, 1)]
    if (step === undefined) {
      return createInitialState(formatInstant(scenario.startMs, scenario.offsetMinutes))
    }
    return step.after
  })

/** Reachable states: final states of scenarios, or any step of one. */
const arbState: fc.Arbitrary<AppState> = fc.oneof(
  arbReachable.map((reachable) => reachable.state),
  arbScenarioStep,
)

// ---------------------------------------------------------------------------
// S2 generators (Property 2)
// ---------------------------------------------------------------------------

/** Runs for Property 2 (D28): the mutation space is large. */
const S2_NUM_RUNS = 300

const APP_STATE_KEYS = ['schemaVersion', 'tasks', 'history', 'soulEnergy', 'energyUpdatedAt'] as const
const TASK_KEYS = ['id', 'title', 'subject', 'dueAt', 'createdAt', 'completedAt'] as const
const DAY_RECORD_KEYS = ['date', 'onTime', 'late', 'newGhosts'] as const
const DAY_COUNT_KEYS = ['onTime', 'late', 'newGhosts'] as const

/** One S2 input, with a label that names how it was built (for counterexamples). */
interface S2Input {
  readonly label: string
  readonly value: unknown
}

/**
 * A fresh JSON copy of a reachable state, open for mutation. `taskList` and
 * `historyList` are the same arrays as `tasks` and `history`, typed so that an
 * element can be replaced by a value that is not a record.
 */
interface Draft {
  readonly root: Record<string, unknown>
  readonly tasks: Record<string, unknown>[]
  readonly taskList: unknown[]
  readonly history: Record<string, unknown>[]
  readonly historyList: unknown[]
}

/** One mutation: a label and a function that changes a fresh Draft and returns the input. */
interface Mutation {
  readonly label: string
  readonly apply: (draft: Draft) => unknown
}

function mutation(label: string, apply: (draft: Draft) => unknown): Mutation {
  return { label, apply }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function recordsOf(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error('JSON copy: expected an array')
  return value.map((element: unknown) => {
    if (!isRecord(element)) throw new Error('JSON copy: expected an object element')
    return element
  })
}

/** JSON copy of a reachable state (reachable states are JSON-safe, domain Property 6). */
function draftOf(state: AppState): Draft {
  const root: unknown = JSON.parse(JSON.stringify(state))
  if (!isRecord(root)) throw new Error('JSON copy: expected an object')
  const tasks = recordsOf(root.tasks)
  const history = recordsOf(root.history)
  root.tasks = tasks
  root.history = history
  return { root, tasks, taskList: tasks, history, historyList: history }
}

/** The element at `index`; the generators only pick existing indexes. */
function elementAt<T>(list: readonly T[], index: number): T {
  const element = list[index]
  if (element === undefined) throw new Error(`no element at index ${index}`)
  return element
}

/** A short text for a mutation label. */
function show(value: unknown): string {
  if (typeof value === 'string') {
    return JSON.stringify(value.length > 12 ? `${value.slice(0, 12)}...` : value)
  }
  if (typeof value === 'object' && value !== null) return Array.isArray(value) ? '[...]' : '{...}'
  return String(value)
}

function nullPrototypeCopy(record: Record<string, unknown>): unknown {
  return Object.assign(Object.create(null), record)
}

class Holder {}

function classInstanceCopy(record: Record<string, unknown>): unknown {
  return Object.assign(new Holder(), record)
}

/** HISTORY_LIMIT + 1 valid records with strictly ascending dates, ending 2030-12-31. */
function overlongHistory(): Record<string, unknown>[] {
  const dates: string[] = []
  let date: string | null = '2030-12-31'
  while (dates.length < HISTORY_LIMIT + 1) {
    if (date === null) throw new Error('previousLocalDate returned null')
    dates.push(date)
    date = previousLocalDate(date)
  }
  return dates.reverse().map((day) => ({ date: day, onTime: 0, late: 0, newGhosts: 0 }))
}

function setRootField(key: string, values: fc.Arbitrary<unknown>): fc.Arbitrary<Mutation> {
  return values.map((value) =>
    mutation(`state.${key} = ${show(value)}`, (draft) => {
      draft.root[key] = value
      return draft.root
    }),
  )
}

const arbRootMutation: fc.Arbitrary<Mutation> = fc.oneof(
  fc
    .constantFrom<unknown>(null, 0, 'x')
    .map((value) => mutation(`state = ${show(value)}`, () => value)),
  fc.constant(mutation('state = [state]', (draft) => [draft.root])),
  fc.constant(mutation('state has a null prototype', (draft) => nullPrototypeCopy(draft.root))),
  fc.constant(mutation('state is a class instance', (draft) => classInstanceCopy(draft.root))),
  fc.constantFrom(...APP_STATE_KEYS).map((key) =>
    mutation(`delete state.${key}`, (draft) => {
      delete draft.root[key]
      return draft.root
    }),
  ),
  fc.jsonValue().map((value) =>
    mutation('state.extra = json', (draft) => {
      draft.root.extra = value
      return draft.root
    }),
  ),
  fc.jsonValue().map((value) =>
    mutation('state has an own "__proto__" key', (draft) => {
      Object.defineProperty(draft.root, '__proto__', {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      })
      return draft.root
    }),
  ),
)

const arbRootFieldMutation: fc.Arbitrary<Mutation> = fc.oneof(
  setRootField('schemaVersion', fc.constantFrom<unknown>(0, 2, -1, 1.5, '1', null, true)),
  setRootField(
    'soulEnergy',
    fc.constantFrom<unknown>(-1, 101, 50.5, Number.NaN, Infinity, -Infinity, '70', null),
  ),
  setRootField('energyUpdatedAt', fc.oneof(arbInvalidInstant, fc.constantFrom<unknown>(0, null))),
  setRootField('tasks', fc.constantFrom<unknown>(null, {}, 'x', 0)),
  setRootField('history', fc.constantFrom<unknown>(null, {}, 'x')),
  fc.constant(
    mutation(`state.history has ${HISTORY_LIMIT + 1} valid records`, (draft) => {
      draft.root.history = overlongHistory()
      return draft.root
    }),
  ),
)

/** Title variants; some depend on the current title. */
const TITLE_VARIANTS: readonly (readonly [string, (title: unknown) => unknown])[] = [
  ['""', () => ''],
  ['" " + title', (title) => ` ${String(title)}`],
  ['title + " "', (title) => `${String(title)} `],
  ['81 ASCII letters', () => 'a'.repeat(81)],
  ['81 ghost emoji', () => '\u{1F47B}'.repeat(81)],
  ['5', () => 5],
  ['null', () => null],
]

/** Mutations of one task element or field; root mutations when there are no tasks. */
function arbTaskMutation(state: AppState): fc.Arbitrary<Mutation> {
  const count = state.tasks.length
  if (count === 0) return arbRootMutation
  const arbIndex = fc.nat({ max: count - 1 })

  const setField = (key: string, values: fc.Arbitrary<unknown>): fc.Arbitrary<Mutation> =>
    fc.tuple(arbIndex, values).map(([i, value]) =>
      mutation(`tasks[${i}].${key} = ${show(value)}`, (draft) => {
        elementAt(draft.tasks, i)[key] = value
        return draft.root
      }),
    )

  const arbElement: fc.Arbitrary<Mutation> = fc.oneof(
    fc.tuple(arbIndex, fc.constantFrom<unknown>(null, 'x', 1)).map(([i, value]) =>
      mutation(`tasks[${i}] = ${show(value)}`, (draft) => {
        draft.taskList[i] = value
        return draft.root
      }),
    ),
    arbIndex.map((i) =>
      mutation(`tasks[${i}] = []`, (draft) => {
        draft.taskList[i] = []
        return draft.root
      }),
    ),
    arbIndex.map((i) =>
      mutation(`tasks[${i}] has a null prototype`, (draft) => {
        draft.taskList[i] = nullPrototypeCopy(elementAt(draft.tasks, i))
        return draft.root
      }),
    ),
    fc.tuple(arbIndex, fc.constantFrom(...TASK_KEYS)).map(([i, key]) =>
      mutation(`delete tasks[${i}].${key}`, (draft) => {
        delete elementAt(draft.tasks, i)[key]
        return draft.root
      }),
    ),
    setField('extra', fc.jsonValue()),
  )

  const idMutations: fc.Arbitrary<Mutation>[] = [setField('id', fc.constantFrom<unknown>('', 0, null))]
  if (count >= 2) {
    idMutations.push(
      fc.tuple(arbIndex, fc.nat({ max: count - 2 })).map(([i, step]) => {
        const j = (i + 1 + step) % count
        return mutation(`tasks[${i}].id = tasks[${j}].id`, (draft) => {
          elementAt(draft.tasks, i).id = elementAt(draft.tasks, j).id
          return draft.root
        })
      }),
    )
  }

  const arbTitle: fc.Arbitrary<Mutation> = fc
    .tuple(arbIndex, fc.constantFrom(...TITLE_VARIANTS))
    .map(([i, [label, variant]]) =>
      mutation(`tasks[${i}].title = ${label}`, (draft) => {
        const task = elementAt(draft.tasks, i)
        task.title = variant(task.title)
        return draft.root
      }),
    )

  return fc.oneof(
    arbElement,
    fc.oneof(...idMutations),
    arbTitle,
    setField('subject', fc.constantFrom<unknown>(' x', 'x ', 'b'.repeat(41), null, undefined)),
    fc
      .constantFrom('dueAt', 'createdAt')
      .chain((key) => setField(key, fc.oneof(arbInvalidInstant, fc.constantFrom<unknown>(null, 0)))),
    setField('completedAt', fc.oneof(arbInvalidInstant, fc.constantFrom<unknown>(0, false))),
  )
}

/** Mutations of one history record or field; root mutations when there is no history. */
function arbHistoryMutation(state: AppState): fc.Arbitrary<Mutation> {
  const count = state.history.length
  if (count === 0) return arbRootMutation
  const arbIndex = fc.nat({ max: count - 1 })

  const setField = (key: string, values: fc.Arbitrary<unknown>): fc.Arbitrary<Mutation> =>
    fc.tuple(arbIndex, values).map(([j, value]) =>
      mutation(`history[${j}].${key} = ${show(value)}`, (draft) => {
        elementAt(draft.history, j)[key] = value
        return draft.root
      }),
    )

  const arbElement: fc.Arbitrary<Mutation> = fc.oneof(
    fc.tuple(arbIndex, fc.constantFrom<unknown>(null, 'x')).map(([j, value]) =>
      mutation(`history[${j}] = ${show(value)}`, (draft) => {
        draft.historyList[j] = value
        return draft.root
      }),
    ),
    arbIndex.map((j) =>
      mutation(`history[${j}] = []`, (draft) => {
        draft.historyList[j] = []
        return draft.root
      }),
    ),
    arbIndex.map((j) =>
      mutation(`history[${j}] has a null prototype`, (draft) => {
        draft.historyList[j] = nullPrototypeCopy(elementAt(draft.history, j))
        return draft.root
      }),
    ),
    fc.tuple(arbIndex, fc.constantFrom(...DAY_RECORD_KEYS)).map(([j, key]) =>
      mutation(`delete history[${j}].${key}`, (draft) => {
        delete elementAt(draft.history, j)[key]
        return draft.root
      }),
    ),
    setField('extra', fc.jsonValue()),
  )

  const dateMutations: fc.Arbitrary<Mutation>[] = [
    setField('date', fc.constantFrom<unknown>('2025-02-30', '20250101', '', 20250101)),
  ]
  if (count >= 2) {
    const arbLater = fc.integer({ min: 1, max: count - 1 })
    dateMutations.push(
      arbLater.map((j) =>
        mutation(`history[${j}].date = history[${j - 1}].date`, (draft) => {
          elementAt(draft.history, j).date = elementAt(draft.history, j - 1).date
          return draft.root
        }),
      ),
      arbLater.map((j) =>
        mutation(`swap history[${j}] and history[${j - 1}]`, (draft) => {
          const later = draft.historyList[j]
          draft.historyList[j] = draft.historyList[j - 1]
          draft.historyList[j - 1] = later
          return draft.root
        }),
      ),
    )
  }

  return fc.oneof(
    arbElement,
    fc.oneof(...dateMutations),
    fc
      .constantFrom(...DAY_COUNT_KEYS)
      .chain((key) =>
        setField(
          key,
          // 2 ** 53 and 1e300 are the D9 class.
          fc.constantFrom<unknown>(-1, 0.5, '1', null, Number.NaN, Infinity, 2 ** 53, 1e300),
        ),
      ),
  )
}

/** Any path of the catalogue replaced by an arbitrary JSON value. */
function arbJsonAtPath(state: AppState): fc.Arbitrary<Mutation> {
  const paths: fc.Arbitrary<Mutation>[] = [
    fc.constantFrom(...APP_STATE_KEYS).chain((key) => setRootField(key, fc.jsonValue())),
  ]
  const taskCount = state.tasks.length
  if (taskCount > 0) {
    const arbIndex = fc.nat({ max: taskCount - 1 })
    paths.push(
      fc.tuple(arbIndex, fc.jsonValue()).map(([i, value]) =>
        mutation(`tasks[${i}] = json`, (draft) => {
          draft.taskList[i] = value
          return draft.root
        }),
      ),
      fc.tuple(arbIndex, fc.constantFrom(...TASK_KEYS), fc.jsonValue()).map(([i, key, value]) =>
        mutation(`tasks[${i}].${key} = json`, (draft) => {
          elementAt(draft.tasks, i)[key] = value
          return draft.root
        }),
      ),
    )
  }
  const recordCount = state.history.length
  if (recordCount > 0) {
    const arbIndex = fc.nat({ max: recordCount - 1 })
    paths.push(
      fc.tuple(arbIndex, fc.jsonValue()).map(([j, value]) =>
        mutation(`history[${j}] = json`, (draft) => {
          draft.historyList[j] = value
          return draft.root
        }),
      ),
      fc
        .tuple(arbIndex, fc.constantFrom(...DAY_RECORD_KEYS), fc.jsonValue())
        .map(([j, key, value]) =>
          mutation(`history[${j}].${key} = json`, (draft) => {
            elementAt(draft.history, j)[key] = value
            return draft.root
          }),
        ),
    )
  }
  return fc.oneof(...paths)
}

/** The mutation catalogue of the design for one state; identity about 15% of the time. */
function arbMutationFor(state: AppState): fc.Arbitrary<S2Input> {
  const arbChange: fc.Arbitrary<Mutation> = fc.oneof(
    arbRootMutation,
    arbRootFieldMutation,
    arbTaskMutation(state),
    arbHistoryMutation(state),
    arbJsonAtPath(state),
  )
  return fc
    .oneof(
      { arbitrary: fc.constant(mutation('identity', (draft) => draft.root)), weight: 15 },
      { arbitrary: arbChange, weight: 85 },
    )
    .map((change): S2Input => ({ label: change.label, value: change.apply(draftOf(state)) }))
}

/** Mutated reachable states (JSON copies; no sparse arrays, Proxies or getters). */
const arbMutated: fc.Arbitrary<S2Input> = arbState.chain(arbMutationFor)

/** A valid-looking value most of the time, else an arbitrary JSON value. */
function mostly(valid: fc.Arbitrary<unknown>): fc.Arbitrary<unknown> {
  return fc.oneof({ arbitrary: valid, weight: 4 }, { arbitrary: fc.jsonValue(), weight: 1 })
}

const arbTaskShaped: fc.Arbitrary<unknown> = fc.record(
  {
    id: mostly(fc.string({ minLength: 1, maxLength: 4 })),
    title: mostly(fc.constantFrom('Essay draft', 'Read chapter 3')),
    subject: mostly(fc.constantFrom('', 'History')),
    dueAt: mostly(arbInstant),
    createdAt: mostly(arbInstant),
    completedAt: mostly(fc.oneof(fc.constant(null), arbInstant)),
  },
  { noNullPrototype: true },
)

const arbRecordShaped: fc.Arbitrary<unknown> = fc.record(
  {
    date: mostly(fc.constantFrom('2026-11-14', '2026-11-15', '2026-11-16')),
    onTime: mostly(fc.nat(5)),
    late: mostly(fc.nat(5)),
    newGhosts: mostly(fc.nat(5)),
  },
  { noNullPrototype: true },
)

/** fc.jsonValue(), or an AppState-shaped record of valid-looking or arbitrary JSON values. */
const arbJsonInput: fc.Arbitrary<unknown> = fc.oneof(
  fc.jsonValue(),
  fc.record(
    {
      schemaVersion: mostly(fc.constant(1)),
      tasks: mostly(fc.array(mostly(arbTaskShaped), { maxLength: 3 })),
      history: mostly(fc.array(mostly(arbRecordShaped), { maxLength: 3 })),
      soulEnergy: mostly(fc.integer({ min: 0, max: 100 })),
      energyUpdatedAt: mostly(arbInstant),
    },
    { noNullPrototype: true },
  ),
)

/** S2 inputs: mutated reachable states (weight 3) and JSON inputs (weight 1). */
const arbS2Input: fc.Arbitrary<S2Input> = fc.oneof(
  { arbitrary: arbMutated, weight: 3 },
  { arbitrary: arbJsonInput.map((value): S2Input => ({ label: 'json input', value })), weight: 1 },
)

/**
 * D9 class: a Plain_Object whose own `history` is an array with a Plain_Object
 * record whose onTime, late or newGhosts is a non-negative integer that is not
 * a safe integer. Returns false when a read throws.
 */
function isInD9Class(value: unknown): boolean {
  try {
    if (!isPlainObject(value) || !Object.hasOwn(value, 'history')) return false
    const history = value.history
    if (!Array.isArray(history)) return false
    return history.some((record: unknown) => {
      if (!isPlainObject(record)) return false
      return DAY_COUNT_KEYS.some((field) => {
        const count = record[field]
        return (
          typeof count === 'number' &&
          Number.isInteger(count) &&
          count >= 0 &&
          !Number.isSafeInteger(count)
        )
      })
    })
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Property 6 generators
// ---------------------------------------------------------------------------

/** A mutated input built from a state whose titles and subjects are markers. */
interface MarkedInput extends S2Input {
  /** Every marker placed in the state before the mutation. */
  readonly markers: readonly string[]
}

/**
 * The state with task i's title replaced by `qxTitle<i>zq` and its subject by
 * `qxSubj<i>zq`. Both markers are trimmed and within the length limits, so the
 * marked state is still accepted, and the mutation catalogue decides what
 * breaks (for example `" " + title` keeps the marker inside a broken title).
 */
function withMarkers(state: AppState): { state: AppState; markers: string[] } {
  const markers: string[] = []
  const tasks = state.tasks.map((task, i) => {
    const title = `qxTitle${i}zq`
    const subject = `qxSubj${i}zq`
    markers.push(title, subject)
    return { ...task, title, subject }
  })
  return { state: { ...state, tasks }, markers }
}

/**
 * arbMutated with markers placed first: the same states and the same mutation
 * catalogue (arbMutationFor), applied to the marked state.
 */
const arbMarkedMutated: fc.Arbitrary<MarkedInput> = arbState
  .map(withMarkers)
  .chain(({ state, markers }) =>
    arbMutationFor(state).map((input): MarkedInput => ({ ...input, markers })),
  )

/** True when the JSON text of `value` still holds one of `markers`. */
function holdsMarker(value: unknown, markers: readonly string[]): boolean {
  try {
    const text = JSON.stringify(value)
    return typeof text === 'string' && markers.some((marker) => text.includes(marker))
  } catch {
    return false
  }
}

/** Every Validator message starts with one of these path roots. */
const PROBLEM_PATH_ROOTS = ['state', 'schemaVersion', 'tasks', 'history', 'soulEnergy', 'energyUpdatedAt']

/** Non-empty printable ASCII, one line. */
const PRINTABLE_ASCII = /^[\x20-\x7E]+$/

// ---------------------------------------------------------------------------
// Property 5 generators
// ---------------------------------------------------------------------------

/**
 * One Property 5 input. `json` inputs can be cloned with structuredClone and
 * compared after the call; `anything` inputs (Maps, typed arrays, sparse
 * arrays, null prototypes, boxed values) are only checked for totality;
 * `frozen` inputs are deep-frozen reachable states that must be accepted.
 */
type TotalityInput =
  | { readonly kind: 'anything'; readonly value: unknown }
  | { readonly kind: 'json'; readonly value: unknown }
  | { readonly kind: 'frozen'; readonly value: AppState }

const arbTotalityInput: fc.Arbitrary<TotalityInput> = fc.oneof(
  fc
    .anything({
      withNullPrototype: true,
      withSparseArray: true,
      withBoxedValues: true,
      withMap: true,
      withSet: true,
      withTypedArray: true,
    })
    .map((value): TotalityInput => ({ kind: 'anything', value })),
  fc.jsonValue().map((value): TotalityInput => ({ kind: 'json', value })),
  // Freezes a copy, so the generated state itself stays unfrozen.
  arbState.map((state): TotalityInput => ({
    kind: 'frozen',
    value: deepFreeze(structuredClone(state)),
  })),
)

// ---------------------------------------------------------------------------
// Property 7 generators
// ---------------------------------------------------------------------------

/** One Stored_Text for Property 7, with a label that names how it was built. */
interface StoredTextInput {
  readonly label: string
  readonly text: string
}

/** True when JSON.parse accepts `text`. */
function isJsonText(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

/** JSON object text from entries of a key and the JSON text of its value. */
function objectText(entries: readonly (readonly [string, string])[]): string {
  return `{${entries.map(([key, value]) => `${JSON.stringify(key)}:${value}`).join(',')}}`
}

/** Up to 4 other keys with arbitrary JSON values; never "schemaVersion". */
const arbOtherEntries: fc.Arbitrary<(readonly [string, string])[]> = fc
  .uniqueArray(
    fc.tuple(
      fc.string().filter((key) => key !== 'schemaVersion'),
      fc.jsonValue(),
    ),
    { selector: ([key]) => key, maxLength: 4 },
  )
  .map((pairs) => pairs.map(([key, value]): readonly [string, string] => [key, JSON.stringify(value)]))

/** A Plain_Object text with `schemaVersion` written as `versionText` at a drawn position. */
function arbObjectTextWithVersion(versionText: fc.Arbitrary<string>): fc.Arbitrary<string> {
  return fc.tuple(versionText, arbOtherEntries, fc.nat()).map(([version, others, pick]) => {
    const entries = [...others]
    entries.splice(pick % (entries.length + 1), 0, ['schemaVersion', version])
    return objectText(entries)
  })
}

/**
 * JSON number texts whose value is not 1: finite doubles, integers, and fixed
 * spellings including 1e400 and -1e400 (which parse to Infinity and -Infinity).
 */
const arbVersionNumberText: fc.Arbitrary<string> = fc.oneof(
  fc
    .double({ noNaN: true, noDefaultInfinity: true })
    .filter((value) => value !== 1)
    .map((value) => JSON.stringify(value)),
  fc
    .integer()
    .filter((value) => value !== 1)
    .map(String),
  fc.constantFrom('0', '-0', '2', '-1', '1.5', '2.0', '1E1', '1e400', '-1e400'),
)

/**
 * The version text generator: a Plain_Object text with an own number
 * `schemaVersion` other than 1, and other keys of arbitrary JSON (D3).
 */
const arbVersionText: fc.Arbitrary<string> = arbObjectTextWithVersion(arbVersionNumberText)

/** Texts that are not JSON. */
const arbNotJsonText: fc.Arbitrary<string> = fc.oneof(
  fc.string().filter((text) => !isJsonText(text)),
  fc.constantFrom('', 'not json {', '{"schemaVersion":2', "{'schemaVersion':2}", '{"schemaVersion":1,}'),
)

/** JSON texts whose value is not a Plain_Object (arrays and primitives). */
const arbNonObjectJsonText: fc.Arbitrary<string> = fc
  .jsonValue()
  .filter((value) => !isRecord(value))
  .map((value) => JSON.stringify(value))

/** Plain_Object texts whose `schemaVersion` is missing or not a number. */
const arbNoNumberVersionText: fc.Arbitrary<string> = fc.oneof(
  arbOtherEntries.map(objectText),
  arbObjectTextWithVersion(
    fc.oneof(
      fc.constantFrom('"1"', '"2"', 'null', 'true', '[1]', '{"major":2}'),
      fc
        .jsonValue()
        .filter((value) => typeof value !== 'number')
        .map((value) => JSON.stringify(value)),
    ),
  ),
)

/** JSON text of a mutated reachable state; mutated values are JSON copies, so stringify succeeds. */
const arbMutatedText: fc.Arbitrary<StoredTextInput> = arbMutated.map(({ label, value }) => {
  const text = JSON.stringify(value)
  return { label: `mutated: ${label}`, text: typeof text === 'string' ? text : 'null' }
})

const arbP7Input: fc.Arbitrary<StoredTextInput> = fc.oneof(
  { arbitrary: arbVersionText.map((text) => ({ label: 'version text', text })), weight: 2 },
  { arbitrary: arbNotJsonText.map((text) => ({ label: 'not JSON', text })), weight: 1 },
  { arbitrary: arbNonObjectJsonText.map((text) => ({ label: 'not a plain object', text })), weight: 1 },
  {
    arbitrary: arbNoNumberVersionText.map((text) => ({ label: 'no number version', text })),
    weight: 1,
  },
  { arbitrary: arbMutatedText, weight: 2 },
)

/**
 * The Property 7 oracle, applied to JSON.parse(text), never to the in-memory
 * value the text was built from. Returns the expected reason, or null when
 * the text is outside the classes of Property 7 (a version 1 value that
 * appStateViolations accepts, or a value in the D9 class).
 */
function expectedReason(text: string): 'corrupt' | 'unsupported-version' | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return 'corrupt'
  }
  if (!isRecord(parsed) || Object.getPrototypeOf(parsed) !== Object.prototype) return 'corrupt'
  if (!Object.hasOwn(parsed, 'schemaVersion')) return 'corrupt'
  const version = parsed.schemaVersion
  if (typeof version !== 'number') return 'corrupt'
  if (version !== 1) return 'unsupported-version'
  if (isInD9Class(parsed)) return null
  // Widened again: the narrowed record type does not convert to AppState.
  const input: unknown = parsed
  try {
    // appStateViolations is typed AppState but checks unknown input.
    return appStateViolations(input as AppState).length > 0 ? 'corrupt' : null
  } catch {
    return 'corrupt' // a throw counts as a rejection, as in Property 2
  }
}

// ---------------------------------------------------------------------------
// Property 8 generators
// ---------------------------------------------------------------------------

/**
 * Corrupt Stored_Texts: texts that are not JSON, JSON values that are not a
 * Plain_Object, and JSON of mutated states that the Property 7 oracle
 * classifies as corrupt.
 */
const arbCorruptText: fc.Arbitrary<string> = fc.oneof(
  arbNotJsonText,
  arbNonObjectJsonText,
  arbMutatedText.map(({ text }) => text).filter((text) => expectedReason(text) === 'corrupt'),
)

/**
 * Taken Backup_Candidate numbers in 1..MAX_BACKUP_CANDIDATES: a taken prefix
 * 1..k of random length plus random extra numbers. About one run in five
 * takes all of them.
 */
const arbTakenNumbers: fc.Arbitrary<ReadonlySet<number>> = fc.oneof(
  {
    arbitrary: fc
      .tuple(
        fc.integer({ min: 0, max: MAX_BACKUP_CANDIDATES }),
        fc.array(fc.integer({ min: 1, max: MAX_BACKUP_CANDIDATES }), { maxLength: 20 }),
      )
      .map(([prefix, extras]): ReadonlySet<number> => {
        const taken = new Set<number>(extras)
        for (let n = 1; n <= prefix; n++) taken.add(n)
        return taken
      }),
    weight: 4,
  },
  {
    arbitrary: fc.constant<ReadonlySet<number>>(
      new Set(Array.from({ length: MAX_BACKUP_CANDIDATES }, (_, i) => i + 1)),
    ),
    weight: 1,
  },
)

/** The smallest candidate number not in `taken`, or null when all are taken. */
function firstFreeNumber(taken: ReadonlySet<number>): number | null {
  for (let n = 1; n <= MAX_BACKUP_CANDIDATES; n++) {
    if (!taken.has(n)) return n
  }
  return null
}

/** The value held by taken candidate `n`; never equal to `text`, distinct per `n`. */
function takenValue(text: string, n: number): string {
  return `${text}#taken${n}`
}

// ---------------------------------------------------------------------------
// Storage fault generators (Properties 3, 4 and 9)
// ---------------------------------------------------------------------------

/** Builds one thrown value; called inside `.map`, so every run gets a fresh instance. */
interface ThrownValueFactory {
  readonly label: string
  readonly make: () => unknown
}

/** A Proxy that throws on every operation. */
function revokedProxy(): unknown {
  const { proxy, revoke } = Proxy.revocable({}, {})
  revoke()
  return proxy
}

/** `base` with an own enumerable getter for `key` that throws. */
function withThrowingGetter(base: Record<string, unknown>, key: string): unknown {
  return Object.defineProperty(base, key, {
    enumerable: true,
    get(): unknown {
      throw new Error(`${key} getter`)
    },
  })
}

/** A function whose name is QuotaExceededError; a function is never a Quota_Error (D23). */
function quotaNamedFunction(): unknown {
  return function QuotaExceededError(): undefined {
    return undefined
  }
}

const THROWN_VALUE_FACTORIES: readonly ThrownValueFactory[] = [
  {
    label: 'DOMException QuotaExceededError',
    make: () => new DOMException('full', 'QuotaExceededError'),
  },
  { label: '{ name: NS_ERROR_DOM_QUOTA_REACHED }', make: () => ({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }) },
  { label: '{ code: 22 }', make: () => ({ code: 22 }) },
  { label: '{ code: 1014 }', make: () => ({ code: 1014 }) },
  { label: 'Error disk', make: () => new Error('disk') },
  { label: 'throwing name getter', make: () => withThrowingGetter({}, 'name') },
  {
    label: 'quota name with throwing code getter',
    make: () => withThrowingGetter({ name: 'QuotaExceededError' }, 'code'),
  },
  { label: 'revoked Proxy', make: revokedProxy },
  { label: 'function named QuotaExceededError', make: quotaNamedFunction },
]

/**
 * One thrown value in a box. fast-check checks every generated value for a
 * clone method with the `in` operator, which throws on a revoked Proxy, so
 * the generated value is always this plain box, never the thrown value.
 */
interface ThrownValue {
  readonly label: string
  readonly value: unknown
}

/** Values a faulty Storage method throws: anything, plus quota-shaped and exotic values. */
const arbThrownValue: fc.Arbitrary<ThrownValue> = fc.oneof(
  fc.anything().map((value): ThrownValue => ({ label: 'anything', value })),
  fc
    .constantFrom(...THROWN_VALUE_FACTORIES)
    .map((factory): ThrownValue => ({ label: factory.label, value: factory.make() })),
)

/** Builders of the fixed non-string, non-null getItem return values. */
const RETURNED_VALUE_FACTORIES: readonly (() => unknown)[] = [
  () => undefined,
  () => 42,
  () => ({}),
  () => true,
]

/**
 * Values a faulty getItem returns: never null and never a string, so a fault
 * can make a key look taken or unreadable but never free (Notes for review 10).
 */
const arbReturnedValue: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom(...RETURNED_VALUE_FACTORIES).map((make) => make()),
  fc.anything().filter((value) => value !== null && typeof value !== 'string'),
)

/** One planned fault: mostly throws, sometimes a getItem return. */
const arbFault: fc.Arbitrary<Fault> = fc.oneof(
  {
    arbitrary: arbThrownValue.map(({ value }): Fault => ({ kind: 'throw', error: value })),
    weight: 3,
  },
  { arbitrary: arbReturnedValue.map((value): Fault => ({ kind: 'return', value })), weight: 1 },
)

/** Faults by call index: entry i is the fault for call i, or null for none. */
type FaultList = readonly (Fault | null)[]

/** Planned call indexes: enough for one STORAGE_KEY read, 100 probes and the writes. */
const MAX_PLANNED_CALLS = 110

/**
 * Fault lists of up to MAX_PLANNED_CALLS entries. A quarter of the lists are
 * empty; the others draw a density first, so some runs fault on nearly every
 * call and others only now and then (which lets a recovery reach its writes).
 */
const arbFaultPlan: fc.Arbitrary<FaultList> = fc.oneof(
  { arbitrary: fc.constant<FaultList>([]), weight: 1 },
  {
    arbitrary: fc.integer({ min: 1, max: 40 }).chain(
      (density): fc.Arbitrary<FaultList> =>
        fc.array(
          fc.oneof(
            { arbitrary: fc.constant<Fault | null>(null), weight: density },
            { arbitrary: arbFault, weight: 1 },
          ),
          { maxLength: MAX_PLANNED_CALLS },
        ),
    ),
    weight: 3,
  },
)

/**
 * The FaultPlan for a fault list. Calls past the end of the list have no
 * fault, and a `return` fault applies to getItem only (for setItem and
 * removeItem it is no fault, as in createFakeStorage).
 */
function faultPlanOf(faults: FaultList): FaultPlan {
  return (call) => {
    const fault = faults[call.index] ?? null
    if (fault !== null && fault.kind === 'return' && call.method !== 'getItem') return null
    return fault
  }
}

/** Keys other than STORAGE_KEY: arbitrary strings and a few that look like ours. */
const arbOtherKey: fc.Arbitrary<string> = fc
  .oneof(
    fc.string(),
    fc.constantFrom(
      'ghost-tasks:v0',
      'ghost-tasks:v2',
      `${BACKUP_KEY_PREFIX}2020-01-01T00:00:00.000Z`,
      '__proto__',
    ),
  )
  .filter((key) => key !== STORAGE_KEY)

/**
 * Entries other than STORAGE_KEY for `now`: up to 5 other keys plus a taken
 * prefix of Backup_Candidates 1..k for `now`, with k from 0 to
 * MAX_BACKUP_CANDIDATES (0 and all 100 are drawn more often).
 */
function arbEntries(now: string): fc.Arbitrary<readonly (readonly [string, string])[]> {
  const arbOthers = fc.uniqueArray(fc.tuple(arbOtherKey, fc.string()), {
    selector: ([key]) => key,
    maxLength: 5,
  })
  const arbPrefix = fc.oneof(
    { arbitrary: fc.integer({ min: 0, max: MAX_BACKUP_CANDIDATES }), weight: 3 },
    { arbitrary: fc.constantFrom(0, MAX_BACKUP_CANDIDATES), weight: 1 },
  )
  return fc.tuple(arbOthers, arbPrefix).map(([others, prefix]) => {
    const entries = new Map<string, string>(others)
    for (let n = 1; n <= prefix; n++) {
      entries.set(backupCandidateKey(now, n), `taken backup ${n}`)
    }
    return [...entries]
  })
}

// ---------------------------------------------------------------------------
// Stored_Text generators (Properties 3 and 4)
// ---------------------------------------------------------------------------

/** A 100 000-deep nested JSON array text (D7); built once, shared by every run. */
const DEEP_NESTED_TEXT = '['.repeat(100_000) + ']'.repeat(100_000)

/**
 * Stored_Texts: arbitrary strings, arbitrary JSON texts, JSON of mutated and
 * of valid states, version texts and the deeply nested text.
 */
const arbStoredText: fc.Arbitrary<string> = fc.oneof(
  fc.string(),
  fc.json(),
  arbMutatedText.map(({ text }) => text),
  arbState.map((state) => JSON.stringify(state)),
  arbVersionText,
  fc.constant(DEEP_NESTED_TEXT),
)

// ---------------------------------------------------------------------------
// Property 3 generators
// ---------------------------------------------------------------------------

/** One Property 3 case: `now`, other entries, the Stored_Text and a fault list. */
interface P3Case {
  readonly now: string
  readonly entries: readonly (readonly [string, string])[]
  readonly text: string
  readonly faults: FaultList
}

const arbP3Case: fc.Arbitrary<P3Case> = arbInstant.chain((now) =>
  fc
    .record({ entries: arbEntries(now), text: arbStoredText, faults: arbFaultPlan })
    .map((parts): P3Case => ({ now, ...parts })),
)

// ---------------------------------------------------------------------------
// Property 9 generators
// ---------------------------------------------------------------------------

/** The Stored_Text under STORAGE_KEY for Property 9, or null for no entry. */
const arbP9Text: fc.Arbitrary<string | null> = fc.option(
  fc.oneof(
    arbState.map((state) => JSON.stringify(state)),
    arbP7Input.map(({ text }) => text),
    fc.string(),
  ),
  { nil: null },
)

/** A Fake_Storage setup: entries, the Stored_Text and a fault list. */
interface P9Setup {
  readonly entries: readonly (readonly [string, string])[]
  readonly text: string | null
  readonly faults: FaultList
}

/** One Property 9 case; `setup` null means the storage argument is null. */
interface P9Case {
  readonly now: string
  readonly validNow: boolean
  readonly setup: P9Setup | null
}

const arbP9Case: fc.Arbitrary<P9Case> = fc
  .oneof(
    { arbitrary: arbInvalidInstant.map((now) => ({ now, validNow: false })), weight: 1 },
    { arbitrary: arbInstant.map((now) => ({ now, validNow: true })), weight: 4 },
  )
  .chain(({ now, validNow }) =>
    fc
      .oneof(
        { arbitrary: fc.constant<P9Setup | null>(null), weight: 1 },
        {
          arbitrary: fc.record({ entries: arbEntries(now), text: arbP9Text, faults: arbFaultPlan }),
          weight: 5,
        },
      )
      .map((setup): P9Case => ({ now, validNow, setup })),
  )

// ---------------------------------------------------------------------------
// Property 10 generators
// ---------------------------------------------------------------------------

/**
 * One Property 10 input. `make` returns the value to save. For `exotic`
 * inputs every call builds a fresh value (new getters, new Proxies), so a
 * stateful getter always starts from its first read. fast-check only ever
 * sees this plain box: it probes generated values (for example with the `in`
 * operator for a clone method), which would run Proxy traps and getters
 * early, or throw.
 */
interface SaveInput {
  readonly label: string
  /** `plain`: reachable, mutated or JSON data; `anything`: fc.anything(). */
  readonly kind: 'plain' | 'anything' | 'exotic'
  readonly make: () => unknown
}

function plainInput(label: string, value: unknown): SaveInput {
  return { label, kind: 'plain', make: () => value }
}

/** Gives `list` an own, non-enumerable toJSON method. */
function withOwnToJson(list: unknown[], toJson: (this: unknown[]) => unknown): void {
  Object.defineProperty(list, 'toJSON', {
    value: toJson,
    enumerable: false,
    writable: true,
    configurable: true,
  })
}

/** The `key` field of a mutated root when it has one, else the whole mutated value. */
function partOf(value: unknown, key: 'tasks' | 'history'): unknown {
  return isRecord(value) && Object.hasOwn(value, key) ? value[key] : value
}

/** What an array toJSON returns: the array itself, a mutated part, or arbitrary JSON. */
type ToJsonResult =
  | { readonly kind: 'self' }
  | { readonly kind: 'mutated'; readonly input: S2Input }
  | { readonly kind: 'json'; readonly value: unknown }

const arbToJsonResult: fc.Arbitrary<ToJsonResult> = fc.oneof(
  { arbitrary: fc.constant<ToJsonResult>({ kind: 'self' }), weight: 2 },
  { arbitrary: arbMutated.map((input): ToJsonResult => ({ kind: 'mutated', input })), weight: 1 },
  { arbitrary: fc.jsonValue().map((value): ToJsonResult => ({ kind: 'json', value })), weight: 1 },
)

/** Variant 1: an own toJSON on `tasks` or `history` that returns a drawn value. */
function arbArrayToJson(state: AppState): fc.Arbitrary<SaveInput> {
  return fc
    .tuple(fc.constantFrom('tasks' as const, 'history' as const), arbToJsonResult)
    .map(([key, result]): SaveInput => ({
      label: `${key} toJSON returns ${result.kind === 'mutated' ? `mutated (${result.input.label})` : result.kind}`,
      kind: 'exotic',
      make: () => {
        const draft = draftOf(state)
        const list = key === 'tasks' ? draft.taskList : draft.historyList
        withOwnToJson(list, function (this: unknown[]): unknown {
          if (result.kind === 'self') return this
          if (result.kind === 'mutated') return partOf(result.input.value, key)
          return result.value
        })
        return draft.root
      },
    }))
}

/** Variant 2: an own toJSON on `tasks` or `history` that throws. */
function arbThrowingArrayToJson(state: AppState): fc.Arbitrary<SaveInput> {
  return fc.constantFrom('tasks' as const, 'history' as const).map(
    (key): SaveInput => ({
      label: `${key} toJSON throws`,
      kind: 'exotic',
      make: () => {
        const draft = draftOf(state)
        withOwnToJson(key === 'tasks' ? draft.taskList : draft.historyList, () => {
          throw new Error(`${key} toJSON`)
        })
        return draft.root
      },
    }),
  )
}

/** What a title getter does on its second and later reads. */
type LaterTitle =
  | { readonly label: string; readonly kind: 'value'; readonly value: unknown }
  | { readonly label: string; readonly kind: 'real' }
  | { readonly label: string; readonly kind: 'throw' }

const arbLaterTitle: fc.Arbitrary<LaterTitle> = fc.oneof(
  {
    arbitrary: fc.constantFrom<LaterTitle>(
      { label: '""', kind: 'value', value: '' },
      { label: '" x"', kind: 'value', value: ' x' },
      { label: '5', kind: 'value', value: 5 },
      { label: 'a throw', kind: 'throw' },
    ),
    weight: 4,
  },
  { arbitrary: fc.constant<LaterTitle>({ label: 'the real title', kind: 'real' }), weight: 2 },
)

/**
 * Variant 3: task i's title is an enumerable getter that returns the real
 * title on its first read and does `later` on every later read. Only for
 * states with at least one task.
 */
function arbStatefulTitle(state: AppState): fc.Arbitrary<SaveInput> {
  return fc
    .tuple(fc.nat({ max: state.tasks.length - 1 }), arbLaterTitle)
    .map(([i, later]): SaveInput => ({
      label: `tasks[${i}].title getter, later reads give ${later.label}`,
      kind: 'exotic',
      make: () => {
        const draft = draftOf(state)
        const task = elementAt(draft.tasks, i)
        const realTitle = task.title
        let reads = 0
        Object.defineProperty(task, 'title', {
          enumerable: true,
          configurable: true,
          get(): unknown {
            reads += 1
            if (reads === 1 || later.kind === 'real') return realTitle
            if (later.kind === 'throw') throw new Error('title getter')
            return later.value
          },
        })
        return draft.root
      },
    }))
}

/** What the root Proxy's get trap does for `toJSON`. */
type ProxyToJson =
  | { readonly kind: 'throw' }
  | { readonly kind: 'undefined' }
  | { readonly kind: 'mutated'; readonly input: S2Input }

const arbProxyToJson: fc.Arbitrary<ProxyToJson> = fc.oneof(
  fc.constant<ProxyToJson>({ kind: 'throw' }),
  fc.constant<ProxyToJson>({ kind: 'undefined' }),
  arbMutated.map((input): ProxyToJson => ({ kind: 'mutated', input })),
)

/**
 * Variant 4: the root wrapped in a Proxy that passes every read through
 * except `toJSON`: the get trap throws, or returns a function that returns
 * undefined, or one that returns a mutated value.
 */
function arbRootProxy(state: AppState): fc.Arbitrary<SaveInput> {
  return arbProxyToJson.map(
    (special): SaveInput => ({
      label: `root Proxy, toJSON ${special.kind === 'mutated' ? `returns mutated (${special.input.label})` : special.kind}`,
      kind: 'exotic',
      make: () =>
        new Proxy(draftOf(state).root, {
          get(target, key, receiver): unknown {
            if (key !== 'toJSON') return Reflect.get(target, key, receiver)
            if (special.kind === 'throw') throw new Error('toJSON trap')
            if (special.kind === 'undefined') return () => undefined
            return () => special.input.value
          },
        }),
    }),
  )
}

/**
 * In-memory-only values for the D14 output check (Properties 4 and 10). The
 * Validator accepts each of them on its first read; whether the output check
 * accepts depends on the drawn variant.
 */
const arbExoticState: fc.Arbitrary<SaveInput> = arbState.chain((state) => {
  const variants = [arbArrayToJson(state), arbThrowingArrayToJson(state), arbRootProxy(state)]
  if (state.tasks.length > 0) variants.push(arbStatefulTitle(state))
  return fc.oneof(...variants)
})

/** Property 10 inputs: plain data, fc.anything() values and exotic values. */
const arbSaveInput: fc.Arbitrary<SaveInput> = fc.oneof(
  { arbitrary: arbState.map((state) => plainInput('reachable', state)), weight: 1 },
  { arbitrary: arbMutated.map(({ label, value }) => plainInput(`mutated: ${label}`, value)), weight: 2 },
  { arbitrary: arbJsonInput.map((value) => plainInput('json input', value)), weight: 1 },
  {
    arbitrary: fc
      .anything()
      .map((value): SaveInput => ({ label: 'anything', kind: 'anything', make: () => value })),
    weight: 1,
  },
  { arbitrary: arbExoticState, weight: 4 },
)

/** The prior text under STORAGE_KEY, or null for no entry. */
const arbPriorText: fc.Arbitrary<string | null> = fc.option(
  fc.oneof(fc.string(), arbState.map((state) => JSON.stringify(state))),
  { nil: null },
)

// ---------------------------------------------------------------------------
// Property 11 generators
// ---------------------------------------------------------------------------

/** The two reasons save gives when setItem throws (Requirements 7.4, 7.5). */
type WriteFailureReason = 'quota-exceeded' | 'write-failed'

/**
 * One thrown value tagged with the reason save must give for it. `make`
 * builds the value inside the property body, so every run gets a fresh
 * instance and fast-check only ever sees this plain box (it probes generated
 * values with the `in` operator, which throws on a revoked Proxy).
 */
interface TaggedThrownValue {
  readonly label: string
  readonly reason: WriteFailureReason
  readonly make: () => unknown
}

/** The known reason of every entry of THROWN_VALUE_FACTORIES (D5, D23). */
const THROWN_VALUE_FACTORY_REASONS: Readonly<Record<string, WriteFailureReason>> = {
  'DOMException QuotaExceededError': 'quota-exceeded',
  '{ name: NS_ERROR_DOM_QUOTA_REACHED }': 'quota-exceeded',
  '{ code: 22 }': 'quota-exceeded',
  '{ code: 1014 }': 'quota-exceeded',
  'Error disk': 'write-failed',
  'throwing name getter': 'write-failed',
  'quota name with throwing code getter': 'write-failed',
  'revoked Proxy': 'write-failed',
  'function named QuotaExceededError': 'write-failed',
}

/** The reason of a THROWN_VALUE_FACTORIES entry; throws when its tag is missing. */
function factoryReason(factory: ThrownValueFactory): WriteFailureReason {
  const reason = THROWN_VALUE_FACTORY_REASONS[factory.label]
  if (reason === undefined) throw new Error(`no reason tag for thrown value "${factory.label}"`)
  return reason
}

function tagged(label: string, reason: WriteFailureReason, make: () => unknown): TaggedThrownValue {
  return { label, reason, make }
}

const QUOTA_NAMES: readonly string[] = ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED']
const QUOTA_CODES: readonly number[] = [22, 1014]

/** Fixed values beyond THROWN_VALUE_FACTORIES, each with its known reason. */
const EXTRA_TAGGED_THROWN_VALUES: readonly TaggedThrownValue[] = [
  tagged('{ name: QuotaExceededError }', 'quota-exceeded', () => ({ name: 'QuotaExceededError' })),
  tagged('Error named NS_ERROR_DOM_QUOTA_REACHED', 'quota-exceeded', () =>
    Object.assign(new Error('full'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' }),
  ),
  tagged('{ name: Other, code: 22 }', 'quota-exceeded', () => ({ name: 'Other', code: 22 })),
  tagged('quota name with throwing name getter and code 22', 'write-failed', () =>
    withThrowingGetter({ code: 22 }, 'name'),
  ),
  tagged('throwing code getter', 'write-failed', () => withThrowingGetter({}, 'code')),
  tagged('DOMException SecurityError', 'write-failed', () => new DOMException('no', 'SecurityError')),
  tagged('TypeError', 'write-failed', () => new TypeError('broken')),
  tagged('{ name: quotaexceedederror }', 'write-failed', () => ({ name: 'quotaexceedederror' })),
  tagged('{ code: "22" }', 'write-failed', () => ({ code: '22' })),
  tagged('{ code: 21 }', 'write-failed', () => ({ code: 21 })),
  tagged('string QuotaExceededError', 'write-failed', () => 'QuotaExceededError'),
  tagged('number 22', 'write-failed', () => 22),
  tagged('number 1014', 'write-failed', () => 1014),
  tagged('null', 'write-failed', () => null),
  tagged('undefined', 'write-failed', () => undefined),
  tagged('function with code 22', 'write-failed', () =>
    Object.assign(() => undefined, { code: 22 }),
  ),
]

/** Names that are not quota names, and codes that are not quota codes. */
const arbOtherName: fc.Arbitrary<string> = fc.string().filter((name) => !QUOTA_NAMES.includes(name))
const arbOtherCode: fc.Arbitrary<number> = fc.integer().filter((code) => !QUOTA_CODES.includes(code))

/**
 * Property 11 thrown values: the 13.7 factories with their known tags, the
 * fixed extra values, generated quota-shaped and other-shaped objects, and
 * generated strings, numbers and functions (never a Quota_Error, D23).
 */
const arbTaggedThrownValue: fc.Arbitrary<TaggedThrownValue> = fc.oneof(
  fc
    .constantFrom(...THROWN_VALUE_FACTORIES)
    .map((factory) => tagged(factory.label, factoryReason(factory), factory.make)),
  fc.constantFrom(...EXTRA_TAGGED_THROWN_VALUES),
  fc
    .tuple(fc.constantFrom(...QUOTA_NAMES), fc.integer())
    .map(([name, code]) => tagged(`{ name: ${name}, code: ${code} }`, 'quota-exceeded', () => ({ name, code }))),
  fc
    .tuple(arbOtherName, fc.constantFrom(...QUOTA_CODES))
    .map(([name, code]) =>
      tagged(`{ name: ${show(name)}, code: ${code} }`, 'quota-exceeded', () => ({ name, code })),
    ),
  fc
    .tuple(arbOtherName, arbOtherCode)
    .map(([name, code]) =>
      tagged(`Error named ${show(name)} with code ${code}`, 'write-failed', () =>
        Object.assign(new Error('other'), { name, code }),
      ),
    ),
  fc.string().map((value) => tagged(`string ${show(value)}`, 'write-failed', () => value)),
  fc.double().map((value) => tagged(`number ${String(value)}`, 'write-failed', () => value)),
  fc
    .constantFrom(...QUOTA_NAMES, 'other')
    .map((name) =>
      tagged(`function named ${name} with code 1014`, 'write-failed', () =>
        Object.defineProperty(Object.assign(() => undefined, { code: 1014 }), 'name', { value: name }),
      ),
    ),
)

// ---------------------------------------------------------------------------
// Property 4 generators
// ---------------------------------------------------------------------------

/** Every LoadResult kind and every SaveResult outcome (Requirement 2.2). */
const LOAD_KINDS = ['loaded', 'empty', 'recovered', 'unavailable'] as const
const SAVE_OUTCOMES = ['ok', 'unavailable', 'quota-exceeded', 'invalid-state', 'write-failed'] as const
type LoadKind = (typeof LOAD_KINDS)[number]
type SaveOutcome = (typeof SAVE_OUTCOMES)[number]

/** The SaveResult outcome name, or null when the value is not a known SaveResult. */
function saveOutcomeOf(result: unknown): SaveOutcome | null {
  if (!isRecord(result)) return null
  if (result.ok === true) return Object.keys(result).length === 1 ? 'ok' : null
  if (result.ok !== false) return null
  const reason = result.reason
  return SAVE_OUTCOMES.find((outcome) => outcome !== 'ok' && outcome === reason) ?? null
}

/** The LoadResult kind, or null when the value is not a known LoadResult. */
function loadKindOf(result: unknown): LoadKind | null {
  if (!isRecord(result) || typeof result.safeToSave !== 'boolean') return null
  return LOAD_KINDS.find((kind) => kind === result.kind) ?? null
}

/** A short label for a thrown value; never throws (the value may be a revoked Proxy). */
function thrownLabel(error: unknown): string {
  try {
    if (error instanceof Error) return `${error.name}: ${error.message}`
    if (typeof error === 'object' && error !== null) return `object ${Object.prototype.toString.call(error)}`
    return `${typeof error} ${String(error)}`
  } catch {
    return 'a value that cannot be described'
  }
}

/** Runs `action` and turns a throw into a failure message that names the thrown value. */
function noThrow<T>(name: string, action: () => T): T {
  let result: T
  try {
    result = action()
  } catch (error: unknown) {
    throw new Error(`${name} threw ${thrownLabel(error)}`)
  }
  return result
}

/** The 13.7 thrown values that are Quota_Errors. */
const QUOTA_FACTORIES: readonly ThrownValueFactory[] = THROWN_VALUE_FACTORIES.filter(
  (factory) => factoryReason(factory) === 'quota-exceeded',
)

/**
 * Fault lists for the calls save makes. A valid state makes one Storage call,
 * so random fault lists rarely hit it; two extra variants put a fault, or a
 * Quota_Error, on save's first call, so every SaveResult outcome is reached.
 */
const arbSaveFaultPlan: fc.Arbitrary<FaultList> = fc.oneof(
  arbFaultPlan,
  arbFault.map((fault): FaultList => [fault]),
  fc
    .constantFrom(...QUOTA_FACTORIES)
    .map((factory): FaultList => [{ kind: 'throw', error: factory.make() }]),
)

/** The faulty Fake_Storage setup of Property 4; `text` null means no entry under STORAGE_KEY. */
interface P4Setup {
  readonly entries: readonly (readonly [string, string])[]
  readonly text: string | null
  readonly loadFaults: FaultList
  readonly saveFaults: FaultList
}

/** One Property 4 case; `setup` null means the storage argument is null. */
interface P4Case {
  readonly now: string
  readonly setup: P4Setup | null
  readonly input: SaveInput
}

/** States for save: reachable, mutated, arbitrary JSON, fc.anything() and exotic values. */
const arbP4SaveInput: fc.Arbitrary<SaveInput> = fc.oneof(
  { arbitrary: arbState.map((state) => plainInput('reachable', state)), weight: 3 },
  { arbitrary: arbMutated.map(({ label, value }) => plainInput(`mutated: ${label}`, value)), weight: 1 },
  { arbitrary: fc.jsonValue().map((value) => plainInput('json value', value)), weight: 1 },
  {
    arbitrary: fc
      .anything()
      .map((value): SaveInput => ({ label: 'anything', kind: 'anything', make: () => value })),
    weight: 1,
  },
  { arbitrary: arbExoticState, weight: 2 },
)

const arbP4Case: fc.Arbitrary<P4Case> = arbInstant.chain((now) =>
  fc.record({
    now: fc.constant(now),
    setup: fc.oneof(
      { arbitrary: fc.constant<P4Setup | null>(null), weight: 1 },
      {
        arbitrary: fc.record({
          entries: arbEntries(now),
          text: fc.option(arbStoredText, { nil: null }),
          loadFaults: arbFaultPlan,
          saveFaults: arbSaveFaultPlan,
        }),
        weight: 5,
      },
    ),
    input: arbP4SaveInput,
  }),
)

// ---------------------------------------------------------------------------
// Properties
//
// Blocks, in this order: "validateStoredState" (Properties 2, 5, 6), "load"
// (3, 7, 8, 9), "save" (10, 11), "load and save" (1, 4). Vitest fails a
// describe block that holds no test, so each block is created by the task
// that adds its first property.
// ---------------------------------------------------------------------------

describe('validateStoredState', () => {
  // Feature: local-storage, Property 2: S2 Agreement with GT-03
  // **Validates: Requirements 4.1, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 12.2, 12.5**
  it('Property 2: S2 Agreement with GT-03', () => {
    fc.assert(
      fc.property(arbS2Input, ({ value: input }) => {
        const validatorAccepts = validateStoredState(input).ok
        if (isInD9Class(input)) {
          expect(validatorAccepts).toBe(false) // D9: only the known direction is asserted
          return
        }
        let referenceAccepts: boolean
        try {
          // appStateViolations is typed AppState but checks unknown input.
          referenceAccepts = appStateViolations(input as AppState).length === 0
        } catch {
          referenceAccepts = false // a throw counts as a rejection (Requirement 12.2)
        }
        expect(validatorAccepts).toBe(referenceAccepts)
      }),
      { numRuns: S2_NUM_RUNS },
    )
  })

  // Feature: local-storage, Property 5: The Validator is total and does not modify its input
  // **Validates: Requirements 4.1, 4.11, 4.14**
  it('Property 5: The Validator is total and does not modify its input', () => {
    fc.assert(
      fc.property(arbTotalityInput, (input) => {
        const before = input.kind === 'json' ? structuredClone(input.value) : undefined

        // A throw here fails the property, which is the "no throw" check.
        const check = validateStoredState(input.value)

        expect(typeof check.ok).toBe('boolean')
        if (!check.ok) expect(check.problems.length).toBeGreaterThan(0)

        if (input.kind === 'json') expect(input.value).toStrictEqual(before)
        if (input.kind === 'frozen') {
          expect(check.ok).toBe(true)
          if (check.ok) expect(check.state).toBe(input.value)
        }
      }),
      { numRuns: NUM_RUNS },
    )
  })

  // Feature: local-storage, Property 6: Problems name paths and never contain stored text
  // **Validates: Requirements 4.2**
  it('Property 6: Problems name paths and never contain stored text', () => {
    // Rejected inputs that still hold a marker; checked after the run so the
    // "contains no marker" check cannot pass only because markers were lost.
    let rejectedWithMarker = 0
    fc.assert(
      fc.property(arbMarkedMutated, ({ value, markers }) => {
        const check = validateStoredState(value)
        if (check.ok) return
        if (holdsMarker(value, markers)) rejectedWithMarker += 1

        expect(check.problems.length).toBeGreaterThan(0)
        for (const message of check.problems) {
          expect(message).toMatch(PRINTABLE_ASCII)
          expect(PROBLEM_PATH_ROOTS.some((root) => message.startsWith(root))).toBe(true)
          for (const marker of markers) expect(message).not.toContain(marker)
        }
      }),
      { numRuns: NUM_RUNS },
    )
    expect(rejectedWithMarker).toBeGreaterThanOrEqual(NUM_RUNS / 10)
  })
})

describe('load', () => {
  // Feature: local-storage, Property 3: S3 No silent loss
  // **Validates: Requirements 6.3, 6.4, 6.5, 6.6, 6.7, 12.3**
  it('Property 3: S3 No silent loss', () => {
    // Runs among results other than 'loaded'; checked after the run so the
    // property is exercised with faults, taken candidates, a written backup
    // and a kept Stored_Text.
    const seen = { notLoaded: 0, faulted: 0, takenCandidates: 0, backedUp: 0, keptInPlace: 0 }
    fc.assert(
      fc.property(arbP3Case, ({ now, entries, text, faults }) => {
        const plan = faultPlanOf(faults)
        const fake = createFakeStorage([...entries, [STORAGE_KEY, text]], plan)
        const before = fake.snapshot()

        const result = load(now, fake)
        if (result.kind === 'loaded') return

        const after = fake.snapshot()
        const candidates = Array.from({ length: MAX_BACKUP_CANDIDATES }, (_, i) =>
          backupCandidateKey(now, i + 1),
        )
        seen.notLoaded += 1
        if (fake.calls.some((call) => plan(call) !== null)) seen.faulted += 1
        if (before.has(backupCandidateKey(now, 1))) seen.takenCandidates += 1

        // T is still under STORAGE_KEY, or a Backup_Candidate for now holds exactly T.
        const keptUnderStorageKey = after.get(STORAGE_KEY) === text
        const heldByCandidate = candidates.some((key) => after.get(key) === text)
        expect(keptUnderStorageKey || heldByCandidate).toBe(true)

        // A reported Backup_Key holds exactly T.
        if (result.kind === 'recovered' && result.backupKey !== null) {
          seen.backedUp += 1
          expect(after.get(result.backupKey)).toBe(text)
        }

        // Not safe to save: T must still be under STORAGE_KEY.
        if (!result.safeToSave) {
          seen.keptInPlace += 1
          expect(after.get(STORAGE_KEY)).toBe(text)
        }

        // Earlier entries under other keys are unchanged; at most one new key.
        for (const [key, value] of before) {
          if (key === STORAGE_KEY) continue
          expect(after.get(key)).toBe(value)
        }
        const newKeys = [...after.keys()].filter((key) => !before.has(key))
        expect(newKeys.length).toBeLessThanOrEqual(1)
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
    expect(seen.notLoaded).toBeGreaterThan(0)
    expect(seen.faulted).toBeGreaterThan(0)
    expect(seen.takenCandidates).toBeGreaterThan(0)
    expect(seen.backedUp).toBeGreaterThan(0)
    expect(seen.keptInPlace).toBeGreaterThan(0)
  })

  // Feature: local-storage, Property 7: Version classification
  // **Validates: Requirements 5.6, 5.7**
  it('Property 7: Version classification', () => {
    // Runs per expected reason; checked after the run so that neither branch
    // of the property can pass vacuously.
    const seen = { corrupt: 0, 'unsupported-version': 0 }
    fc.assert(
      fc.property(arbP7Input, arbInstant, ({ text }, now) => {
        const expected = expectedReason(text)
        fc.pre(expected !== null)
        if (expected === null) return
        seen[expected] += 1

        const fake = createFakeStorage([[STORAGE_KEY, text]])
        const result = load(now, fake)

        expect(result.kind).toBe('recovered')
        if (result.kind === 'recovered') expect(result.reason).toBe(expected)
      }),
      { numRuns: NUM_RUNS },
    )
    expect(seen['unsupported-version']).toBeGreaterThan(0)
    expect(seen.corrupt).toBeGreaterThan(0)
  })

  // Feature: local-storage, Property 8: The backup goes to the first free candidate
  // **Validates: Requirements 6.1, 6.2, 6.6**
  it('Property 8: The backup goes to the first free candidate', () => {
    // Runs per branch; checked after the run so that neither branch can pass
    // vacuously.
    const seen = { free: 0, exhausted: 0 }
    fc.assert(
      fc.property(arbInstant, arbTakenNumbers, arbCorruptText, (now, taken, text) => {
        const takenEntries = [...taken].map(
          (n): readonly [string, string] => [backupCandidateKey(now, n), takenValue(text, n)],
        )
        const fake = createFakeStorage([[STORAGE_KEY, text], ...takenEntries])
        const result = load(now, fake)

        expect(result.kind).toBe('recovered')
        if (result.kind !== 'recovered') return
        expect(result.reason).toBe('corrupt')

        // The first call reads STORAGE_KEY; every getItem after it is a probe.
        const [first, ...rest] = fake.calls
        expect(first?.method).toBe('getItem')
        expect(first?.key).toBe(STORAGE_KEY)
        const probes = rest.filter((call) => call.method === 'getItem').map((call) => call.key)
        const writes = rest.filter((call) => call.method !== 'getItem')

        // Taken candidates keep their values.
        for (const [key, value] of takenEntries) expect(fake.peek(key)).toBe(value)

        const n = firstFreeNumber(taken)
        if (n === null) {
          seen.exhausted += 1
          expect(result.backupKey).toBeNull()
          expect(result.safeToSave).toBe(false)
          expect(probes).toHaveLength(100)
          expect(probes).toEqual(
            Array.from({ length: 100 }, (_, i) => backupCandidateKey(now, i + 1)),
          )
          expect(writes).toEqual([])
          expect(fake.peek(STORAGE_KEY)).toBe(text)
          return
        }

        seen.free += 1
        const expectedKey = backupCandidateKey(now, n)
        expect(result.backupKey).toBe(expectedKey)
        expect(result.safeToSave).toBe(true)
        expect(expectedKey.startsWith(BACKUP_KEY_PREFIX + now)).toBe(true)
        expect(fake.peek(expectedKey)).toBe(text)
        expect(probes).toEqual(Array.from({ length: n }, (_, i) => backupCandidateKey(now, i + 1)))
        expect(rest.slice(0, n).every((call) => call.method === 'getItem')).toBe(true)
        expect(writes.map((call) => [call.method, call.key, call.value])).toEqual([
          ['setItem', expectedKey, text],
          ['removeItem', STORAGE_KEY, undefined],
        ])
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
    expect(seen.free).toBeGreaterThan(0)
    expect(seen.exhausted).toBeGreaterThan(0)
  })

  // Feature: local-storage, Property 9: Load results are consistent and calls are disciplined
  // **Validates: Requirements 2.5, 5.1, 5.2, 5.3, 5.4, 6.4, 6.8**
  it('Property 9: Load results are consistent and calls are disciplined', () => {
    // Runs per branch; checked after the run so that no branch passes vacuously.
    const seen = { invalidNow: 0, loaded: 0, empty: 0, recovered: 0, unavailable: 0, removed: 0 }
    fc.assert(
      fc.property(arbP9Case, ({ now, validNow, setup }) => {
        const plan = setup === null ? null : faultPlanOf(setup.faults)
        let fake: FakeStorage | null = null
        if (setup !== null && plan !== null) {
          const entries: (readonly [string, string])[] = [...setup.entries]
          if (setup.text !== null) entries.push([STORAGE_KEY, setup.text])
          fake = createFakeStorage(entries, plan)
        }

        if (!validNow) {
          seen.invalidNow += 1
          expect(() => load(now, fake)).toThrow(RangeError)
          if (fake !== null) expect(fake.calls).toEqual([])
          return
        }

        const result = load(now, fake)
        seen[result.kind] += 1

        // LoadResult rules (design, Data Models).
        if (result.kind === 'loaded' || result.kind === 'empty') {
          expect(result.safeToSave).toBe(true)
        } else if (result.kind === 'unavailable') {
          expect(result.safeToSave).toBe(false)
        } else {
          expect(result.safeToSave).toBe(result.backupKey !== null)
        }
        if (result.kind !== 'loaded') expect(result.state).toStrictEqual(createInitialState(now))
        const candidates = Array.from({ length: MAX_BACKUP_CANDIDATES }, (_, i) =>
          backupCandidateKey(now, i + 1),
        )
        if (result.kind === 'recovered' && result.backupKey !== null) {
          expect(candidates).toContain(result.backupKey)
        }

        if (fake === null || setup === null || plan === null) {
          expect(result.kind).toBe('unavailable')
          return
        }

        // Call discipline.
        const [first] = fake.calls
        expect(first?.method).toBe('getItem')
        expect(first?.key).toBe(STORAGE_KEY)
        const setCalls = fake.calls.filter((call) => call.method === 'setItem')
        const removeCalls = fake.calls.filter((call) => call.method === 'removeItem')
        if (result.kind !== 'recovered') {
          expect(setCalls).toEqual([])
          expect(removeCalls).toEqual([])
          return
        }

        expect(setCalls.length).toBeLessThanOrEqual(1)
        const setCall = setCalls[0]
        if (setCall !== undefined) {
          expect(candidates).toContain(setCall.key)
          expect(setCall.value).toBe(setup.text)
        }
        if (result.backupKey !== null) expect(setCall?.key).toBe(result.backupKey)

        expect(removeCalls.length).toBeLessThanOrEqual(1)
        const removeCall = removeCalls[0]
        if (removeCall !== undefined) {
          seen.removed += 1
          expect(removeCall.key).toBe(STORAGE_KEY)
          expect(setCall).toBeDefined()
          if (setCall !== undefined) {
            expect(setCall.index).toBeLessThan(removeCall.index)
            expect(plan(setCall)).toBeNull() // the setItem did not fault
          }
        }
      }),
      { numRuns: NUM_RUNS },
    )
    expect(seen.invalidNow).toBeGreaterThan(0)
    expect(seen.loaded).toBeGreaterThan(0)
    expect(seen.empty).toBeGreaterThan(0)
    expect(seen.recovered).toBeGreaterThan(0)
    expect(seen.unavailable).toBeGreaterThan(0)
    expect(seen.removed).toBeGreaterThan(0)
  })
})

describe('save', () => {
  // Feature: local-storage, Property 10: save writes valid text or nothing
  // **Validates: Requirements 7.1, 7.3, 7.6, 7.9, 8.1, 8.2**
  it('Property 10: save writes valid text or nothing', () => {
    // Runs per outcome; checked after the run so that neither outcome, and
    // neither outcome for exotic values, can pass vacuously.
    const seen = { ok: 0, invalid: 0, exoticOk: 0, exoticInvalid: 0 }
    fc.assert(
      fc.property(arbSaveInput, arbPriorText, arbInstant, (input, prior, now) => {
        // A separate value for the Validator verdict, so the value given to
        // save still starts from its first read (exotic getters count reads).
        const validatorAccepts = validateStoredState(input.make()).ok
        const state = input.make()
        const fake = createFakeStorage(prior === null ? [] : [[STORAGE_KEY, prior]])

        // save validates unknown input at runtime (Requirement 7.1).
        const result = save(state as AppState, fake)

        if (!result.ok) {
          expect(result).toEqual({ ok: false, reason: 'invalid-state' })
          seen.invalid += 1
          if (input.kind === 'exotic') seen.exoticInvalid += 1
          expect(fake.calls).toEqual([])
          expect(fake.peek(STORAGE_KEY)).toBe(prior)
          // Accepted plain data is always written.
          expect(input.kind === 'plain' && validatorAccepts).toBe(false)
          return
        }

        expect(result).toEqual({ ok: true })
        seen.ok += 1
        if (input.kind === 'exotic') seen.exoticOk += 1
        // A rejected state is never written.
        expect(validatorAccepts).toBe(true)

        // Exactly one call: setItem(STORAGE_KEY, text). The oracle uses this
        // logged text, because an exotic value can serialise differently on
        // each call.
        expect(fake.calls).toHaveLength(1)
        const [call] = fake.calls
        expect(call?.method).toBe('setItem')
        expect(call?.key).toBe(STORAGE_KEY)
        const text = call?.value
        if (text === undefined) throw new Error('setItem was logged without a value')
        const parsed: unknown = JSON.parse(text)
        expect(validateStoredState(parsed).ok).toBe(true)
        if (input.kind === 'plain') expect(text).toBe(JSON.stringify(state))

        const loaded = load(now, fake)
        expect(loaded.kind).toBe('loaded')
        expect(loaded.state).toStrictEqual(parsed)
      }),
      { numRuns: NUM_RUNS },
    )
    expect(seen.ok).toBeGreaterThan(0)
    expect(seen.invalid).toBeGreaterThan(0)
    expect(seen.exoticOk).toBeGreaterThan(0)
    expect(seen.exoticInvalid).toBeGreaterThan(0)
  })

  // Feature: local-storage, Property 11: save classifies write failures
  // **Validates: Requirements 7.4, 7.5, 7.8**
  it('Property 11: save classifies write failures', () => {
    // Every 13.7 thrown value has a known tag, so none is silently left out.
    for (const factory of THROWN_VALUE_FACTORIES) factoryReason(factory)

    // Runs per reason; checked after the run so that neither reason can pass
    // vacuously.
    const seen: Record<WriteFailureReason, number> = { 'quota-exceeded': 0, 'write-failed': 0 }
    fc.assert(
      fc.property(arbState, arbTaggedThrownValue, arbPriorText, (state, thrown, prior) => {
        // Every setItem throws a freshly built value; other methods have no fault.
        const plan: FaultPlan = (call) =>
          call.method === 'setItem' ? { kind: 'throw', error: thrown.make() } : null
        const fake = createFakeStorage(prior === null ? [] : [[STORAGE_KEY, prior]], plan)

        const result = save(state, fake)
        seen[thrown.reason] += 1

        expect(result).toEqual({ ok: false, reason: thrown.reason })
        // The fault hit the one Storage call save makes for a valid state.
        expect(fake.calls).toHaveLength(1)
        expect(fake.calls[0]?.method).toBe('setItem')
        expect(fake.calls[0]?.key).toBe(STORAGE_KEY)
        expect(fake.peek(STORAGE_KEY)).toBe(prior)
      }),
      { numRuns: NUM_RUNS },
    )
    expect(seen['quota-exceeded']).toBeGreaterThan(0)
    expect(seen['write-failed']).toBeGreaterThan(0)
  })
})

describe('load and save', () => {
  // Feature: local-storage, Property 1: S1 Round trip
  // **Validates: Requirements 5.5, 7.3, 8.1, 12.1**
  it('Property 1: S1 Round trip', () => {
    fc.assert(
      fc.property(arbState, arbInstant, (state, now) => {
        const fake = createFakeStorage()

        expect(save(state, fake)).toEqual({ ok: true })
        expect(fake.peek(STORAGE_KEY)).toBe(JSON.stringify(state))

        const callsBeforeLoad = fake.calls.length
        const result = load(now, fake)

        expect(result.kind).toBe('loaded')
        expect(result.safeToSave).toBe(true)
        expect(result.state).toStrictEqual(state)

        const loadCalls = fake.calls.slice(callsBeforeLoad)
        expect(loadCalls).toHaveLength(1)
        expect(loadCalls[0]?.method).toBe('getItem')
        expect(loadCalls[0]?.key).toBe(STORAGE_KEY)
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
  })

  // Feature: local-storage, Property 4: S4 No throws
  // **Validates: Requirements 5.8, 7.7, 12.4**
  it('Property 4: S4 No throws', () => {
    // Runs per load kind and per save outcome; checked after the run so the
    // property is exercised on every result, not only on the common ones.
    const seenLoad: Record<LoadKind, number> = { loaded: 0, empty: 0, recovered: 0, unavailable: 0 }
    const seenSave: Record<SaveOutcome, number> = {
      ok: 0,
      unavailable: 0,
      'quota-exceeded': 0,
      'invalid-state': 0,
      'write-failed': 0,
    }
    fc.assert(
      fc.property(arbP4Case, ({ now, setup, input }) => {
        // One storage for load and then save, as the app uses it. The save
        // fault list indexes save's own calls, counted from where load stopped.
        let storage: FakeStorage | null = null
        let saveStart: number | null = null
        if (setup !== null) {
          const loadPlan = faultPlanOf(setup.loadFaults)
          const savePlan = faultPlanOf(setup.saveFaults)
          const plan: FaultPlan = (call) =>
            saveStart === null ? loadPlan(call) : savePlan({ ...call, index: call.index - saveStart })
          const entries: (readonly [string, string])[] = [...setup.entries]
          if (setup.text !== null) entries.push([STORAGE_KEY, setup.text])
          storage = createFakeStorage(entries, plan)
        }

        const loaded = noThrow('load', () => load(now, storage))
        const loadKind = loadKindOf(loaded)
        expect(loadKind, `load returned ${show(loaded)}`).not.toBeNull()
        if (loadKind !== null) seenLoad[loadKind] += 1

        saveStart = storage === null ? 0 : storage.calls.length
        const state = input.make()
        // save validates unknown input at runtime (Requirement 7.1).
        const saved = noThrow(`save (${input.label})`, () => save(state as AppState, storage))
        const saveOutcome = saveOutcomeOf(saved)
        expect(saveOutcome, `save returned ${show(saved)}`).not.toBeNull()
        if (saveOutcome !== null) seenSave[saveOutcome] += 1
      }),
      { numRuns: SEQUENCE_NUM_RUNS },
    )
    for (const kind of LOAD_KINDS) expect(seenLoad[kind], `load kind ${kind}`).toBeGreaterThan(0)
    for (const outcome of SAVE_OUTCOMES) {
      expect(seenSave[outcome], `save outcome ${outcome}`).toBeGreaterThan(0)
    }
  })
})
