# Design Document: local-storage (GT-04)

## Overview

This design adds the storage layer of Ghost Tasks in `src/storage/`. It reads
the AppState from localStorage under `STORAGE_KEY` (`'ghost-tasks:v1'`),
validates it, backs up stored text that cannot be used under
`BACKUP_KEY_PREFIX + now` (with `#2` to `#100` on collision), and writes the
AppState back. It adds one export to `src/domain/index.ts` (`codePointLength`),
updates one comment in `src/domain/test-arbitraries.ts` (Requirement 10.4),
and changes no domain behavior.

The layer has four public functions:

- `validateStoredState(value)`: a total, pure check of an unknown value
  against the AppState rules (Requirement 4).
- `load(now, storage?)`: reads, classifies and, when needed, backs up the
  stored text, and always returns a `LoadResult` (Requirements 5 and 6).
- `save(state, storage?)`: validates and writes the AppState, and always
  returns a `SaveResult` (Requirement 7).
- `browserStorage()`: the only code that touches `window.localStorage`
  (Requirement 3).

`load` does not settle energy. The state layer (GT-05) settles once after
`load`, and it decides what to show the user for each `LoadResult` kind.

### Design decisions

D1 to D14 are in `requirements.md`. The decisions below (D15 to D28) are new
in this design and follow the roadmap format "D<n>: decision, reason".

| ID | Decision | Reason |
|----|----------|--------|
| D15 | `src/storage/` has one module per concern: `types.ts`, `keys.ts`, `json.ts`, `validate.ts`, `browser-storage.ts`, `load.ts`, `save.ts`, plus the test-support module `fake-storage.ts` and the barrel `index.ts`. The barrel exports exactly the Requirement 2 API. Internal helpers are exported from their own modules so that tests in `src/storage/` can import them; other layers see only the barrel. | Small files keep each rule in one place and make the scan rules (D13) easy to state per file. Tests may import any file under `src/storage/` (Requirement 9.2). |
| D16 | `browserStorage()` is a one-line wrapper around an internal `storageFromHost(host)`, which receives the global object (or `undefined`) and does the D4 checks. `browserStorage()` passes `typeof window === 'undefined' ? undefined : window`. | The D4 failure cases (getter throws, `null`, `undefined`) can then be tested with plain fake hosts, without stubbing `window` in jsdom. The real path is still tested once through `browserStorage()` and the jsdom localStorage (Requirement 11.11). |
| D17 | The in-memory Fake_Storage lives in the non-test module `src/storage/fake-storage.ts`. It is scanned like production code (D13), imports only `./types.ts`, and is never imported by the barrel or by production modules. A call chosen by a fault plan is logged, has no effect on the stored entries, and then throws the planned value or (for `getItem` only) returns the planned value. | A `*.test.ts` file with no tests fails in Vitest, and importing one test file from another registers its tests twice. The domain layer uses the same pattern (`test-arbitraries.ts`). A faulted call without effect matches a real quota failure, where `setItem` writes nothing. |
| D18 | All storage property tests and their generators live in one file, `src/storage/storage.property.test.ts`. | Requirement 9.1 forbids non-test files under `src/storage/` from importing `fast-check` or `test-arbitraries.ts`, so shared generators cannot live in a support module. One file avoids copying the mutation generators between test files. |
| D19 | The Validator reads each fixed path at most once into a local variable. The root walk, each task walk and each history record walk run inside their own `try`. A caught exception adds the message `<path> could not be read`. Messages name a path and a rule only. Missing expected keys are named (they are fixed names). Unknown keys are counted, never named. | One read per path keeps one call consistent even with a stateful getter. Per-element `try` keeps the other messages useful. Unknown key names come from stored data, so leaving them out keeps any stored text out of messages (D6). |
| D20 | The history order rule compares a record's `date` with the `date` of the record before it only when both are Valid_Dates. | An invalid date already adds a problem, so the comparison would only add a duplicate message. Acceptance is the same as comparing always. |
| D21 | The duplicate-id rule looks at every task element that is a Plain_Object with a string `id`. The message names both indexes (`tasks[3].id repeats tasks[1].id`), not the id text. | Same set of accepted values as appStateViolations, and no stored text in messages. |
| D22 | `save` runs the D14 output check in one internal helper, `checkedText(state)` in `save.ts`, which returns the text to write or `null`. It runs after the first Validator check and after the storage argument resolved to a non-`null` Storage. `JSON.stringify`, the `typeof` check, `parseJson` and the second Validator run inside one `try`. A failure of this step always gives `'invalid-state'` and never goes through `isQuotaError`; only errors thrown by `setItem` are classified as quota or write failures. The parsed value is only checked, never written: `setItem` receives the exact text that was checked. | Requirement 7.9 maps every failure of this step to `'invalid-state'`, and Requirement 7.2 puts `'unavailable'` before it when Storage is `null`. One helper keeps the second check in one place and leaves `save` with one `try` per Storage call. Writing the checked text, not a new serialisation, means the text on disk is the one that passed (D14, Requirement 8.2). |
| D23 | The Quota_Error check returns `false` unless the thrown value has `typeof value === 'object'` and is not `null`. It reads `name` and then `code` inside one `try`, both before comparing. A function value is not an object for this check. | D5 says a non-object gives `'write-failed'` and a throwing read of `name` or `code` gives `'write-failed'`. Reading both first means a throwing `code` getter is caught even when `name` matches. |
| D24 | `load` checks `now` first and only then resolves the storage argument. Neither function uses a default parameter. Both resolve the argument in the body with `resolveStorage(storage)`: `undefined` becomes `browserStorage()`, anything else is used as given. | A default parameter is evaluated before the body, so `browserStorage()` would run before the `now` check. Resolving in the body keeps Requirement 5.1 simple ("throw before any Storage method") and treats explicit `undefined` like an omitted argument (D4). |
| D25 | The `'unsupported-version'` check runs on the parsed value before the Validator. It reads only `schemaVersion`, with `Object.hasOwn`, on a Plain_Object, inside a `try`. | D3 says other fields are not inspected. Running it first gives the same result as running it after the Validator, because the Validator rejects every `schemaVersion` other than `1`. |
| D26 | The Storage_Scan_Test excludes its own file from the glob. It checks import specifiers in both non-test files (Requirement 9.1) and test files (Requirement 9.2). The name rules (9.3, 9.4) and the printable ASCII check apply to non-test files only. | The scan test must contain the forbidden names as patterns. The domain Source_Scan_Test uses the same split. Test files may need non-ASCII test data, which they write as `\u` escapes by convention. |
| D27 | The Validator accepts `-0` for `soulEnergy` and for DayRecord counts. JSON writes `-0` as `0`, so such a state loads back as `0`. One unit test records this. | `Number.isInteger(-0)` and `Number.isSafeInteger(-0)` are true and `-0 >= 0`, so criteria 4.8 and 4.9 accept it, and appStateViolations accepts it too. Reachable states never contain `-0` (`clampEnergy` returns the constant `0`, counts start at `0` and only grow), so S1 is not affected. The D14 check parses the text to `0`, which the Validator accepts, and Requirement 8.1 compares the loaded state with `JSON.parse(JSON.stringify(state))`, so the round trip holds. |
| D28 | Run counts: 200 runs for S1, S3, S4 and Property 8, 300 runs for S2, and `NUM_RUNS` (100) for every other property. | S1 and S4 draw whole scenarios, S2 has a large mutation space, and S3 and Property 8 combine texts, taken keys and fault plans. 100 is the minimum (Requirement 12). |

## Architecture

### Layer position

```mermaid
flowchart TD
  UI["src/ui/ (later)"] --> State["src/state/ (GT-05)"]
  UI --> DomainBarrel
  State --> StorageBarrel["src/storage/index.ts"]
  State --> DomainBarrel["src/domain/index.ts"]
  StorageBarrel --> StorageModules["src/storage/*.ts"]
  StorageModules --> DomainBarrel
  StorageModules -.->|"browser-storage.ts only"| LS[("window.localStorage")]
```

### Module dependencies inside `src/storage/`

Solid arrows are value or type imports in non-test files. No module imports
the barrel except other layers. `fake-storage.ts` is imported by test files
only.

```mermaid
flowchart LR
  index["index.ts (barrel)"] --> keys["keys.ts"]
  index --> types["types.ts"]
  index --> validate["validate.ts"]
  index --> load["load.ts"]
  index --> save["save.ts"]
  index --> browser["browser-storage.ts"]
  load --> keys
  load --> types
  load --> json["json.ts"]
  load --> validate
  load --> browser
  save --> keys
  save --> types
  save --> validate
  save --> browser
  validate --> types
  browser --> types
  fake["fake-storage.ts (test support)"] --> types
  types --> D["../domain/index.ts"]
  validate --> D
  load --> D
  save --> D
```

`json.ts` and `keys.ts` import nothing. `types.ts` imports only the type
`AppState` from the Domain_Barrel.

### Data flow of `load`

```mermaid
flowchart TD
  A["load(now, storage?)"] --> B{"isValidInstant(now)?"}
  B -- no --> X["throw RangeError"]
  B -- yes --> C["initial = createInitialState(now)<br/>target = resolveStorage(storage)"]
  C --> E{"target === null?"}
  E -- yes --> U["unavailable"]
  E -- no --> F["text = target.getItem(STORAGE_KEY)"]
  F -- throws --> U
  F --> G{"text === null?"}
  G -- yes --> EM["empty"]
  G -- no --> H{"typeof text === 'string'?"}
  H -- no --> U
  H -- yes --> I["parsed = parseJson(text)"]
  I --> J{"parsed.ok and<br/>isUnsupportedVersionValue?"}
  J -- yes --> RV["recover(reason 'unsupported-version')"]
  J -- no --> K{"parsed.ok and<br/>validateStoredState ok?"}
  K -- yes --> L["loaded"]
  K -- no --> RC["recover(reason 'corrupt')"]
  RV --> R["findBackupKey, setItem, removeItem"]
  RC --> R
  R --> RR["recovered"]
```

## Components and Interfaces

### Module and file layout

Every file below is under `src/storage/`. "Imports" lists every import
specifier the file may use. No file name or exported identifier contains
`window` or `document` (D13 scan).

| File | Exports | Imports |
|------|---------|---------|
| `index.ts` | the public API of Requirement 2 (see below) | `./keys.ts`, `./types.ts`, `./validate.ts`, `./load.ts`, `./save.ts`, `./browser-storage.ts` |
| `types.ts` | types `StorageLike`, `LoadResult`, `SaveResult`, `StoredStateCheck` | `../domain/index.ts` (type `AppState`) |
| `keys.ts` | `STORAGE_KEY`, `BACKUP_KEY_PREFIX`, `MAX_BACKUP_CANDIDATES`, `backupCandidateKey` | none |
| `json.ts` | type `JsonParseResult`, `parseJson` | none |
| `validate.ts` | `validateStoredState`, `isPlainObject` | `./types.ts`, `../domain/index.ts` |
| `browser-storage.ts` | `browserStorage`, `storageFromHost`, `resolveStorage` | `./types.ts` |
| `load.ts` | `load`, `isUnsupportedVersionValue`, type `BackupKeySearch`, `findBackupKey` | `./keys.ts`, `./types.ts`, `./json.ts`, `./validate.ts`, `./browser-storage.ts`, `../domain/index.ts` |
| `save.ts` | `save`, `checkedText`, `isQuotaError` | `./keys.ts`, `./types.ts`, `./json.ts`, `./validate.ts`, `./browser-storage.ts`, `../domain/index.ts` (type `AppState`) |
| `fake-storage.ts` | types `StorageMethod`, `StorageCall`, `Fault`, `FaultPlan`, `FakeStorage`; `createFakeStorage`, `NO_FAULTS` | `./types.ts` |

Test files (Testing Strategy has the full list): `validate.test.ts`,
`load.test.ts`, `save.test.ts`, `browser-storage.test.ts`,
`storage.property.test.ts`, `storage-scan.test.ts`.

Only `browser-storage.ts` contains the names `window` and `localStorage`,
also in comments. Comments in every other non-test file must avoid these
words and the substring `document` (which also matches "documented" and
"documentation").

### Public barrel `src/storage/index.ts`

```ts
// Public entry point of the storage layer. Other layers import storage only
// through this module.

export type { StorageLike, LoadResult, SaveResult, StoredStateCheck } from './types.ts'
export { STORAGE_KEY, BACKUP_KEY_PREFIX } from './keys.ts'
export { validateStoredState } from './validate.ts'
export { load } from './load.ts'
export { save } from './save.ts'
export { browserStorage } from './browser-storage.ts'
```

### Types (`types.ts`)

The exported types are exactly the shapes in Requirement 2.2 and D6.

```ts
import type { AppState } from '../domain/index.ts'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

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

export type SaveResult =
  | { ok: true }
  | { ok: false; reason: 'unavailable' | 'quota-exceeded' | 'invalid-state' | 'write-failed' }

export type StoredStateCheck =
  | { ok: true; state: AppState }
  | { ok: false; problems: string[] }
```

The browser's `Storage` type is assignable to `StorageLike`, so
`window.localStorage` can be returned as a `StorageLike` without a cast.

### Keys (`keys.ts`)

```ts
export const STORAGE_KEY = 'ghost-tasks:v1'
export const BACKUP_KEY_PREFIX = 'ghost-tasks:corrupt:'

/** Number of Backup_Candidates tried (D1). */
export const MAX_BACKUP_CANDIDATES = 100

/**
 * The n-th Backup_Candidate for `now` (1-based): n = 1 gives
 * BACKUP_KEY_PREFIX + now, n >= 2 gives BACKUP_KEY_PREFIX + now + '#' + n.
 * `now` is used exactly as written (D8).
 */
export function backupCandidateKey(now: string, n: number): string
```

`STORAGE_KEY` and `BACKUP_KEY_PREFIX` are declared with `const` and no type
annotation, so their types are the literal types `'ghost-tasks:v1'` and
`'ghost-tasks:corrupt:'`. No Backup_Candidate can equal `STORAGE_KEY`,
because the prefixes differ after `ghost-tasks:`.

### JSON parse wrapper (`json.ts`)

```ts
export type JsonParseResult = { ok: true; value: unknown } | { ok: false }

/** JSON.parse inside a try; any thrown value, including RangeError, gives { ok: false } (D7). */
export function parseJson(text: string): JsonParseResult
```

`load` and `save` both use `parseJson`: `load` on the Stored_Text, `save` on
the text it is about to write (D14). There is no stringify wrapper:
`checkedText` in `save.ts` calls `JSON.stringify` inside its own `try`
(D22, Requirement 7.9).

### Validator (`validate.ts`)

```ts
import type { StoredStateCheck } from './types.ts'

/**
 * Plain_Object (D11): typeof 'object', not null, not an array, prototype
 * exactly Object.prototype. May throw for exotic values (for example a revoked
 * Proxy); callers run it inside a try.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown>

/** Total, pure check of a stored value against the AppState rules (Requirement 4, D6, D7). */
export function validateStoredState(value: unknown): StoredStateCheck
```

Internal (not exported) helpers, named for the tasks phase:

```ts
type Problems = string[]

/** Exact_Keys check. Adds one message per missing key and one for the count of unknown keys. */
function checkExactKeys(
  value: Record<string, unknown>,
  expected: readonly string[],
  path: string,
  problems: Problems,
): ReadonlySet<string> // the expected keys that are present

function checkTrimmedText(value: unknown, min: number, max: number, path: string, problems: Problems): void
function checkTask(value: unknown, path: string, problems: Problems, seenIds: Map<string, number>, index: number): void
function checkDayRecord(value: unknown, path: string, problems: Problems): string | null // the date when it is a Valid_Date
```

The expected key lists are module constants:

```ts
const APP_STATE_KEYS = ['schemaVersion', 'tasks', 'history', 'soulEnergy', 'energyUpdatedAt'] as const
const TASK_KEYS = ['id', 'title', 'subject', 'dueAt', 'createdAt', 'completedAt'] as const
const DAY_RECORD_KEYS = ['date', 'onTime', 'late', 'newGhosts'] as const
const DAY_COUNT_KEYS = ['onTime', 'late', 'newGhosts'] as const
```

### Browser access (`browser-storage.ts`)

```ts
import type { StorageLike } from './types.ts'

/**
 * D4 checks on a host object: returns host.localStorage when it can be read
 * and is neither null nor undefined, else null. Never throws, never calls a
 * Storage method, keeps no state.
 */
export function storageFromHost(host: { readonly localStorage?: unknown } | undefined): StorageLike | null

/** window.localStorage, or null (Requirement 3, D4, D16). */
export function browserStorage(): StorageLike | null

/** D24: undefined becomes browserStorage(); null and StorageLike values are returned as given. */
export function resolveStorage(storage: StorageLike | null | undefined): StorageLike | null
```

`storageFromHost` returns the value as `StorageLike` after the `null` and
`undefined` checks. It does not check the method shapes, because D4 requires
no test calls. If a broken host returns a non-storage object, `load` and
`save` catch the resulting exceptions (Requirements 5.8 and 7.7).

### Load (`load.ts`)

```ts
import type { LoadResult, StorageLike } from './types.ts'

/** Requirements 5 and 6. Throws RangeError only when now is not a Valid_Instant. */
export function load(now: string, storage?: StorageLike | null): LoadResult

/** Unsupported_Version_Value (D3, D25). Never throws. */
export function isUnsupportedVersionValue(value: unknown): boolean

export type BackupKeySearch =
  | { kind: 'free'; key: string }
  | { kind: 'probe-failed' }
  | { kind: 'exhausted' }

/** D1: probes Backup_Candidates 1..MAX_BACKUP_CANDIDATES in order with getItem. Never throws. */
export function findBackupKey(storage: StorageLike, now: string): BackupKeySearch
```

Internal helper:

```ts
function recover(
  storage: StorageLike,
  storedText: string,
  reason: 'corrupt' | 'unsupported-version',
  now: string,
  initial: AppState,
): LoadResult
```

### Save (`save.ts`)

```ts
import type { AppState } from '../domain/index.ts' // type only, through the barrel
import type { SaveResult, StorageLike } from './types.ts'

/** Requirement 7. Never throws. */
export function save(state: AppState, storage?: StorageLike | null): SaveResult

/**
 * D14 output check (D22): JSON.stringify(state), then parseJson of that text,
 * then validateStoredState of the parsed value. Returns the text when every
 * step succeeds and the Validator accepts, else null. Never throws, calls no
 * Storage method.
 */
export function checkedText(state: unknown): string | null

/** Quota_Error by duck typing on name and code (D5, D23). Never throws. */
export function isQuotaError(error: unknown): boolean
```

`save.ts` imports `../domain/index.ts` for the `AppState` type only, which
Requirement 9.1 allows. `checkedText` takes `unknown` because it serialises
whatever value `save` received; it is exported for unit tests and not
re-exported by the barrel.

### Test support (`fake-storage.ts`)

```ts
import type { StorageLike } from './types.ts'

export type StorageMethod = 'getItem' | 'setItem' | 'removeItem'

export interface StorageCall {
  readonly index: number // 0-based position in the call log
  readonly method: StorageMethod
  readonly key: string
  readonly value?: string // setItem only
}

/** `return` is honoured for getItem only; for other methods it is treated as no fault. */
export type Fault =
  | { readonly kind: 'throw'; readonly error: unknown }
  | { readonly kind: 'return'; readonly value: unknown }

export type FaultPlan = (call: StorageCall) => Fault | null

export const NO_FAULTS: FaultPlan

export interface FakeStorage extends StorageLike {
  /** Every call in order, including faulted ones. */
  readonly calls: readonly StorageCall[]
  /** Reads an entry without logging a call. */
  peek(key: string): string | null
  /** A copy of all entries, without logging a call. */
  snapshot(): ReadonlyMap<string, string>
}

export function createFakeStorage(
  entries?: Iterable<readonly [string, string]>,
  plan?: FaultPlan,
): FakeStorage
```

Entries are kept in a `Map<string, string>`, so keys such as `__proto__`
behave like any other key. A non-faulted call behaves like the Web Storage
API: `getItem` returns the entry or `null`, `setItem` stores
`String(value)`, `removeItem` deletes. A faulted call is logged first, changes
nothing, and then throws `fault.error` or (for `getItem`) returns
`fault.value` (D17). `peek` and `snapshot` let assertions read the entries
without adding to `calls`.

### Changes outside `src/storage/`

Two files under `src/domain/` change, and no other file there is edited.

`src/domain/index.ts` (Requirement 10.1, 10.3), one line:

| Before | After |
|--------|-------|
| `export { validateTaskInput, validateTaskPatch } from './validation.ts'` | `export { codePointLength, validateTaskInput, validateTaskPatch } from './validation.ts'` |

`src/domain/test-arbitraries.ts` (Requirement 10.4), comment only. The
import line below it (`import { codePointLength } from './validation.ts'`)
stays as it is, and no code changes:

| Before | After |
|--------|-------|
| `// Not in the barrel by design: code point counting for Property 8 checks.` | `// Code point counting for Property 8 checks. Also exported by the barrel since GT-04; imported directly like the other helpers above.` |

Nothing else is needed. The Validator's other domain dependencies are
already exported: `SCHEMA_VERSION`, `TITLE_MAX_LENGTH`, `SUBJECT_MAX_LENGTH`,
`HISTORY_LIMIT`, `MIN_SOUL_ENERGY` and `MAX_SOUL_ENERGY` (through
`export * from './constants.ts'`), `isValidInstant`, `isValidLocalDate`,
`createInitialState` and the type `AppState`.

Effect on the domain:

- `codePointLength` is an existing pure function. Exporting it changes no
  behavior, and all GT-03 tests keep passing (Requirement 10.2).
- The domain Source_Scan_Test globs `./*.ts` in `src/domain/` minus
  `*.test.ts`. No file is added or removed there, so its `EXPECTED_MODULES`
  key set is unchanged. The new line in `index.ts` uses the specifier
  `./validation.ts`, which its import rule allows, and adds only printable
  ASCII and no forbidden name.
- The new comment in `test-arbitraries.ts` is printable ASCII and contains
  no forbidden name, so the domain Source_Scan_Test still passes. The file's
  imports and code are unchanged (Requirement 10.4).

### Algorithm: `validateStoredState(value)`

The walk reads only fixed paths (D7, Requirement 4.12) and never recurses
into values of unknown depth. Each path is read once (D19). Paths in
messages have the form `schemaVersion`, `tasks[2].dueAt`, `history[0].late`,
or `state` for the root.

1. `problems = []`.
2. In a `try` (root walk; on a caught exception push `state could not be read`):
   1. If `!isPlainObject(value)`, push `state is not a plain object` and stop
      the walk.
   2. `present = checkExactKeys(value, APP_STATE_KEYS, 'state', problems)`.
      For each expected key not in `Object.keys(value)` push
      `state is missing key "<key>"`. If `Object.keys(value)` has `n > 0`
      keys outside the list, push `state has <n> unknown keys`. An own
      `"__proto__"` key counts as unknown (D11).
   3. Each step below runs only when its key is in `present`. A missing key
      already has a message.
   4. `schemaVersion`: read once. If not `=== SCHEMA_VERSION`, push
      `schemaVersion is not 1`.
   5. `tasks`: read once into `tasks`. If `!Array.isArray(tasks)`, push
      `tasks is not an array`. Otherwise read `length` once, create
      `seenIds = new Map<string, number>()`, and for `i` from 0 to
      `length - 1` read `tasks[i]` once and call `checkTask` (step 3).
   6. `history`: read once into `history`. If not an array, push
      `history is not an array`. Otherwise read `length` once. If
      `length > HISTORY_LIMIT`, push
      `history has <length> records, more than <HISTORY_LIMIT>`. Then, with
      `previousDate: string | null = null`, for each `j` read `history[j]`
      once, call `date = checkDayRecord(...)` (step 4), and when `date` and
      `previousDate` are both non-null and `!(previousDate < date)`, push
      `history[j].date is not after history[j-1].date` (D20). Set
      `previousDate = date`.
   7. `soulEnergy`: read once. Require `typeof === 'number'`,
      `Number.isInteger`, `>= MIN_SOUL_ENERGY` and `<= MAX_SOUL_ENERGY`, else
      push `soulEnergy is not an integer from 0 to 100`.
   8. `energyUpdatedAt`: read once. If `!isValidInstant(...)`, push
      `energyUpdatedAt is not a valid instant`.
3. `checkTask(element, 'tasks[i]', ...)`, inside its own `try` (on a caught
   exception push `tasks[i] could not be read`):
   1. If `!isPlainObject(element)`, push `tasks[i] is not a plain object` and
      return.
   2. `checkExactKeys(element, TASK_KEYS, 'tasks[i]', problems)`; check only
      present keys below.
   3. `id`: require a non-empty string, else push
      `tasks[i].id is not a non-empty string`. When `id` is a string: if
      `seenIds` has it at index `k`, push `tasks[i].id repeats tasks[k].id`
      (D21); otherwise record `i`.
   4. `title`: `checkTrimmedText(title, 1, TITLE_MAX_LENGTH, ...)`.
      `subject`: `checkTrimmedText(subject, 0, SUBJECT_MAX_LENGTH, ...)`.
      `checkTrimmedText` pushes `<path> is not a string`, or
      `<path> is not trimmed` (when `value !== value.trim()`), or
      `<path> is not <min> to <max> code points long` (using
      `codePointLength`). The text itself never appears.
   5. `dueAt`, `createdAt`: `isValidInstant`, else
      `<path> is not a valid instant`. `completedAt`: `null` or
      `isValidInstant`, else `tasks[i].completedAt is neither null nor a valid instant`.
4. `checkDayRecord(element, 'history[j]', ...)`, inside its own `try` (on a
   caught exception push `history[j] could not be read` and return `null`):
   1. If `!isPlainObject(element)`, push `history[j] is not a plain object`
      and return `null`.
   2. `checkExactKeys(element, DAY_RECORD_KEYS, ...)`; check only present
      keys below.
   3. `date`: `isValidLocalDate`, else push
      `history[j].date is not a valid YYYY-MM-DD date`.
   4. For each of `onTime`, `late`, `newGhosts`: require
      `Number.isSafeInteger(x) && x >= 0`, else push
      `history[j].<field> is not a non-negative safe integer` (D9).
   5. Return `date` when it is a Valid_Date, else `null`.
5. Return `problems.length === 0 ? { ok: true, state: value as AppState } : { ok: false, problems }`.

The single `as AppState` cast is justified in a comment: the walk above has
checked every rule of the `AppState` type and Requirement 4. No other cast
or `any` is used. The Validator writes nothing to its input
(Requirement 4.14), and holds no copy of the domain rules: limits come from
the constants, instants from `isValidInstant`, dates from
`isValidLocalDate`, and lengths from `codePointLength` (Requirement 4.13).

`Array.isArray`, `Object.keys`, `Object.getPrototypeOf`, `length` and index
reads can all run Proxy traps or getters. They all happen inside one of the
`try` blocks, so the Validator returns for every input (Requirement 4.11).
The loop over `length` is the only unbounded work, and it is linear.

### Algorithm: `load(now, storage)`

1. If `!isValidInstant(now)`, throw
   `new RangeError('load: now is not a valid instant')`. Nothing else has run
   yet, so no Storage method is called (Requirement 5.1, D24).
2. `initial = createInitialState(now)`. This cannot throw now.
3. `target = resolveStorage(storage)` (D4, D24). If `target === null`, return
   `{ kind: 'unavailable', state: initial, safeToSave: false }`
   (Requirements 2.5, 5.2).
4. In a `try`, `text = target.getItem(STORAGE_KEY)`. On any thrown value,
   return `unavailable` (Requirement 5.2).
5. If `text === null`, return `{ kind: 'empty', state: initial, safeToSave: true }`
   (Requirement 5.4).
6. If `typeof text !== 'string'`, return `unavailable` (D12, Requirement 5.3).
   From here `text` is the Stored_Text.
7. `parsed = parseJson(text)`.
8. If `parsed.ok && isUnsupportedVersionValue(parsed.value)`, return
   `recover(target, text, 'unsupported-version', now, initial)`
   (Requirement 5.6, D3, D25).
9. If `parsed.ok`, `check = validateStoredState(parsed.value)`. If
   `check.ok`, return `{ kind: 'loaded', state: check.state, safeToSave: true }`.
   The state is the parsed value, unchanged and not settled (Requirement 5.5).
10. Otherwise return `recover(target, text, 'corrupt', now, initial)`
    (Requirement 5.7). This covers a throwing `JSON.parse`, a missing or
    non-number `schemaVersion`, and `schemaVersion: 1` with any broken rule.

`isUnsupportedVersionValue(value)`: in a `try`, return
`isPlainObject(value) && Object.hasOwn(value, 'schemaVersion') && typeof value.schemaVersion === 'number' && value.schemaVersion !== SCHEMA_VERSION`;
on a caught exception return `false`. `1.0` parses to `1` and is version 1.
`1e400` parses to `Infinity` and is unsupported (D3).

`findBackupKey(storage, now)` (D1):

1. For `n` from 1 to `MAX_BACKUP_CANDIDATES`:
   1. `key = backupCandidateKey(now, n)`.
   2. In a `try`, `existing = storage.getItem(key)`. On any thrown value,
      return `{ kind: 'probe-failed' }`.
   3. If `existing === null`, return `{ kind: 'free', key }`. Any other
      value, including `undefined` or a non-string, means the key is taken.
2. Return `{ kind: 'exhausted' }`.

`recover(storage, storedText, reason, now, initial)` (Requirement 6):

1. `search = findBackupKey(storage, now)`. If `search.kind !== 'free'`,
   return `{ kind: 'recovered', reason, backupKey: null, state: initial, safeToSave: false }`
   with no `setItem` and no `removeItem` (Requirement 6.6).
2. In a `try`, `storage.setItem(search.key, storedText)`. On any thrown
   value, return the same `backupKey: null`, `safeToSave: false` result, with
   no `removeItem` (Requirement 6.5).
3. In a `try`, `storage.removeItem(STORAGE_KEY)`. A thrown value is ignored
   (D2, Requirement 6.7).
4. Return `{ kind: 'recovered', reason, backupKey: search.key, state: initial, safeToSave: true }`
   (Requirement 6.4).

`load` calls `setItem` only with the key from `findBackupKey` and
`removeItem` only with `STORAGE_KEY` (Requirement 6.8). Every Storage call is
inside a `try`, `parseJson` and `isUnsupportedVersionValue` never throw, and
the Validator never throws, so step 1 is the only throw (Requirement 5.8).

### Algorithm: `save(state, storage)`

1. `check = validateStoredState(state)`. If `!check.ok`, return
   `{ ok: false, reason: 'invalid-state' }`. No Storage method is called and
   `browserStorage()` is not called either (Requirement 7.1).
2. `target = resolveStorage(storage)`. If `target === null`, return
   `{ ok: false, reason: 'unavailable' }` (Requirements 2.5, 7.2).
3. `text = checkedText(state)` (D14, D22). If `text === null`, return
   `{ ok: false, reason: 'invalid-state' }` with no Storage call
   (Requirement 7.9).
4. In a `try`, `target.setItem(STORAGE_KEY, text)` and return `{ ok: true }`
   (Requirement 7.3). On a thrown value, return `'quota-exceeded'` when
   `isQuotaError(error)` is true, else `'write-failed'`
   (Requirements 7.4, 7.5).

`checkedText(state)` (D14, D22), all inside one `try`; any thrown value
returns `null`:

1. `text = JSON.stringify(state)`. If `typeof text !== 'string'`, return
   `null`. This covers a root `toJSON` (for example from a Proxy `get` trap)
   that returns `undefined` or a function.
2. `parsed = parseJson(text)`. If `!parsed.ok`, return `null`.
3. If `!validateStoredState(parsed.value).ok`, return `null`.
4. Return `text`.

The first Validator check reads each fixed path once (D19), while
`JSON.stringify` reads every own enumerable property again and calls any
`toJSON` it finds. Values that exist only in memory can therefore pass step
1 of `save` and still fail `checkedText`: an array with an own `toJSON`
(arrays' non-index properties are not read by the Validator), a getter
that returns a different value or throws on its second read, or a Proxy
whose `get` trap for `toJSON` throws. All of them give `'invalid-state'`
and no Storage call. A thrown value from this step is never passed to
`isQuotaError`, so it can never become `'quota-exceeded'` or
`'write-failed'`.

`save` calls only `setItem`, and only with `STORAGE_KEY` (Requirement 7.6).
The text passed to `setItem` is the one `checkedText` parsed and validated,
so every text `save` writes is an Accepted_Value after `JSON.parse`
(Requirement 8.2). Every step that can throw is inside a `try`, so `save`
never throws (Requirement 7.7).

`isQuotaError(error)` (D5, D23):

1. If `typeof error !== 'object' || error === null`, return `false`.
2. In a `try`: `name = error.name`, then `code = error.code` (both read
   through a `Record<string, unknown>` view, no `any`). Return
   `name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014`.
3. On a caught exception, return `false`.

The check references neither `window` nor `DOMException` (Requirement 7.8).

### Algorithm: `browserStorage()` and `storageFromHost(host)`

`browserStorage()` returns
`storageFromHost(typeof window === 'undefined' ? undefined : window)`. The
`typeof` check does not throw when `window` is not declared.

`storageFromHost(host)` (D4):

1. If `host === undefined`, return `null`.
2. In a `try`, `value = host.localStorage`. On any thrown value (for example
   a `SecurityError`), return `null`.
3. If `value === null || value === undefined`, return `null`.
4. Return `value` as `StorageLike`.

Every call reads the property again and nothing is cached
(Requirement 3.3). No Storage method is called (Requirement 3.4).

`resolveStorage(storage)` returns `browserStorage()` when `storage` is
`undefined`, else `storage` (`null` stays `null`).

## Data Models

### Stored text

The text under `STORAGE_KEY` is `JSON.stringify(state)` of an AppState with
`schemaVersion: 1`. `save` writes it only after `checkedText` has parsed it
and the Validator has accepted the parsed value (D14), so `load` always reads
it as `loaded`. Example (one task, one day of history):

```json
{"schemaVersion":1,"tasks":[{"id":"t0","title":"Essay draft","subject":"History","dueAt":"2026-11-16T18:00:00.000+09:00","createdAt":"2026-11-16T09:12:30.000+09:00","completedAt":null}],"history":[{"date":"2026-11-15","onTime":1,"late":0,"newGhosts":0}],"soulEnergy":80,"energyUpdatedAt":"2026-11-16T09:12:30.000+09:00"}
```

Ghosts and task status are never stored (structure steering); they are
derived by the domain from the tasks and `now`.

### Backup keys

For `now = '2026-11-16T20:15:00.000+09:00'` the Backup_Candidates are:

```
ghost-tasks:corrupt:2026-11-16T20:15:00.000+09:00
ghost-tasks:corrupt:2026-11-16T20:15:00.000+09:00#2
...
ghost-tasks:corrupt:2026-11-16T20:15:00.000+09:00#100
```

The value under the Backup_Key is the Stored_Text, byte for byte. `load`
never reads backups back; they exist so that a developer or a later feature
can recover the text.

### Classification of a Stored_Text

| Stored_Text after `JSON.parse` | Result |
|--------------------------------|--------|
| `getItem` returns `null` | `empty` |
| `getItem` throws or returns a non-string | `unavailable` (D12) |
| `JSON.parse` throws | `recovered`, `corrupt` |
| Plain_Object with own number `schemaVersion !== 1` (incl. `0`, `-1`, `1.5`, `Infinity`) | `recovered`, `unsupported-version` |
| Accepted_Value | `loaded` |
| Anything else (missing or non-number `schemaVersion`, `"2"`, `schemaVersion: 1` with a broken rule, arrays, primitives) | `recovered`, `corrupt` |

### LoadResult invariants

These hold for every result and are checked by Property 9:

- `safeToSave` is `true` for `loaded` and `empty`, `false` for
  `unavailable`, and for `recovered` it equals `backupKey !== null`.
- For every kind other than `loaded`, `state` deep-equals
  `createInitialState(now)`.
- For `recovered` with a non-null `backupKey`, the key is one of the
  Backup_Candidates for `now`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Properties 1 to 4 are S1 to S4 of Requirement 12. Properties 5 to 11 are
supporting properties added by this design. After the prework, these
overlaps were merged: the "first free key" checks of Requirements 6.1, 6.2
and 6.6 are one property (8), and the call-discipline checks of
Requirements 5.1, 5.2, 6.4 and 6.8 are folded into the result-consistency
property (9) instead of separate ones. Requirement 8.1 is covered twice: S1
(Property 1) checks it on reachable states, as Requirement 12.1 states, and
"save writes valid text or nothing" (Property 10) checks it for every value
`save` writes, including values that exist only in memory, by comparing the
loaded state with the parse of the written text (D14). Requirement 8.2 is
also covered by Property 10.

### Property 1: S1 Round trip

*For any* state taken from arbReachable or from any step of a scenario run
with arbScenario and runScenario, and *for any* Valid_Instant `now` from
arbInstant, `save(state, fake)` on an empty Fake_Storage returns
`{ ok: true }` and writes exactly `JSON.stringify(state)`, and
`load(now, fake)` then returns `kind: 'loaded'` with `safeToSave: true` and
a state that is `toStrictEqual` to the saved state (which, for these plain
data states, equals `JSON.parse(JSON.stringify(state))`). During `load`, the
Fake_Storage logs exactly one call, `getItem(STORAGE_KEY)`.

**Validates: Requirements 5.5, 7.3, 8.1, 12.1**

### Property 2: S2 Agreement with GT-03

*For any* input from the S2 input generator (mutated reachable states,
arbitrary JSON values and AppState-shaped records of arbitrary JSON values,
see Testing Strategy), if the input is not in the D9 class, then
`validateStoredState(input).ok` is `true` exactly when
`appStateViolations(input)` returns `[]`, where a throw from
appStateViolations counts as a rejection. *For any* input in the D9 class,
`validateStoredState(input).ok` is `false`.

**Validates: Requirements 4.1, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 12.2, 12.5**

### Property 3: S3 No silent loss

*For any* Stored_Text `T` placed under STORAGE_KEY, *for any* set of other
entries (including taken Backup_Candidates), *for any* fault plan, and *for
any* Valid_Instant `now`, after `load(now, fake)` returns a result whose
kind is not `'loaded'`:

- STORAGE_KEY still holds `T`, or a Backup_Candidate key for `now` holds
  exactly `T`;
- when `backupKey` is not `null`, the entry under `backupKey` is exactly `T`;
- when `safeToSave` is `false`, STORAGE_KEY still holds `T`;
- every entry that existed before the call under a key other than
  STORAGE_KEY holds the same value after it, and at most one new key exists.

**Validates: Requirements 6.3, 6.4, 6.5, 6.6, 6.7, 12.3**

### Property 4: S4 No throws

*For any* Stored_Text (arbitrary strings, arbitrary JSON, JSON of mutated
and valid states, deeply nested JSON), *for any* other entries, *for any*
fault plan that throws arbitrary values or returns non-string values from
`getItem` on randomly chosen calls, *for any* Valid_Instant `now`, and *for
any* `state` value (valid, mutated, arbitrary JSON, `fc.anything()`, and
in-memory-only values from arbExoticState), neither
`load(now, s)` nor `save(state, s)` throws, where `s` is the faulty
Fake_Storage or `null`, and each returns a value of its result type (a known
`kind`, or `ok` with a known `reason`).

**Validates: Requirements 5.8, 7.7, 12.4**

### Property 5: The Validator is total and does not modify its input

*For any* value from `fc.anything()` with null-prototype objects, sparse
arrays, boxed values, Maps, Sets and typed arrays enabled, and *for any*
JSON value, `validateStoredState` returns a StoredStateCheck without
throwing, and when it rejects, `problems` is non-empty. The input
deep-equals a `structuredClone` taken before the call (for JSON inputs).
*For any* reachable state that has been deep-frozen with `deepFreeze`, the
Validator returns `ok: true` with `state` being the same reference as the
input.

**Validates: Requirements 4.1, 4.11, 4.14**

### Property 6: Problems name paths and never contain stored text

*For any* mutated reachable state whose every task title and subject is
first replaced by a unique marker string (for example `qxTitle3zq`,
`qxSubj3zq`), when the Validator rejects the state, every message in
`problems` is non-empty printable ASCII, starts with one of `state`,
`schemaVersion`, `tasks`, `history`, `soulEnergy` or `energyUpdatedAt`, and
contains no marker.

**Validates: Requirements 4.2**

### Property 7: Version classification

*For any* Plain_Object text whose own `schemaVersion` is a JSON number other
than `1` (finite doubles, integers, `1e400`, `-1e400`) and whose other keys
are arbitrary JSON, `load` returns `kind: 'recovered'` with reason
`'unsupported-version'`. *For any* text that is not JSON, or that parses to a
non-Plain_Object, or to a Plain_Object whose `schemaVersion` is missing or
not a number, or that is `JSON.stringify` of a mutated state whose parsed
value has `schemaVersion: 1` and is rejected by appStateViolations and is
not in the D9 class, `load` returns `kind: 'recovered'` with reason
`'corrupt'`. The oracle is always applied to `JSON.parse(text)`, not to the
in-memory mutated value, because `JSON.stringify` drops prototypes,
`undefined` keys and non-finite numbers.

**Validates: Requirements 5.6, 5.7**

### Property 8: The backup goes to the first free candidate

*For any* Valid_Instant `now` in any spelling and *for any* set `K` of taken
candidate numbers in 1..100 (a taken prefix of random length plus random
extra numbers), with a corrupt Stored_Text and no faults: if some number is
not in `K`, `load` writes the Stored_Text under
`backupCandidateKey(now, n)` for the smallest such `n`, whose text begins
with `BACKUP_KEY_PREFIX + now` exactly, and the probes are `getItem` calls on
candidates 1 to `n` in order. If `K` holds all 100 numbers, `load` returns
`backupKey: null` and `safeToSave: false`, makes exactly 100 probes, and
calls neither `setItem` nor `removeItem`.

**Validates: Requirements 6.1, 6.2, 6.6**

### Property 9: Load results are consistent and calls are disciplined

*For any* `now` (Valid_Instant or from arbInvalidInstant), *for any* storage
(`null` or a Fake_Storage with arbitrary entries and fault plan):

- when `now` is invalid, `load` throws a `RangeError` and the Fake_Storage
  logs no call;
- otherwise the result satisfies the LoadResult invariants of Data Models;
  the first logged call is `getItem(STORAGE_KEY)`; `loaded`, `empty` and
  `unavailable` log no `setItem` or `removeItem`; there is at most one
  `setItem`, its key is a Backup_Candidate for `now`, and its value is the
  Stored_Text; there is at most one `removeItem`, its key is STORAGE_KEY, and
  it follows a `setItem` that did not fault.

**Validates: Requirements 2.5, 5.1, 5.2, 5.3, 5.4, 6.4, 6.8**

### Property 10: save writes valid text or nothing

*For any* value `state` (reachable, mutated, arbitrary JSON,
`fc.anything()`, or an in-memory-only value from arbExoticState), *for any*
prior text `P` under STORAGE_KEY (or none), and *for any* Valid_Instant
`now`, with a Fake_Storage without faults, `save(state, fake)` returns
either `{ ok: false, reason: 'invalid-state' }` or `{ ok: true }`, and:

- when it returns `'invalid-state'`, it logged no call and STORAGE_KEY
  still holds `P`;
- when it returns `{ ok: true }`, it logged exactly one call,
  `setItem(STORAGE_KEY, text)`; `validateStoredState(JSON.parse(text)).ok`
  is `true`; and a following `load(now, fake)` returns `kind: 'loaded'` with
  a state `toStrictEqual` to `JSON.parse(text)`;
- when the Validator rejects `state`, the result is `'invalid-state'`;
- when `state` is plain data (reachable, mutated or JSON input) and the
  Validator accepts it, the result is `{ ok: true }` and
  `text === JSON.stringify(state)`.

The oracle uses the logged `text`, not a new `JSON.stringify(state)`,
because an exotic value can serialise differently on each call.

**Validates: Requirements 7.1, 7.3, 7.6, 7.9, 8.1, 8.2**

### Property 11: save classifies write failures

*For any* state from arbState (which passes both Validator checks of
`save`) and *for any* thrown value from a tagged generator
(quota-shaped values tagged `'quota-exceeded'`; strings, numbers, `null`,
`undefined`, functions, plain errors with other names or codes, objects whose
`name` or `code` getter throws, and revoked Proxies tagged `'write-failed'`),
when `setItem` throws that value, `save` returns `{ ok: false, reason }` with
the reason of the tag, and STORAGE_KEY holds what it held before.

**Validates: Requirements 7.4, 7.5, 7.8**

## Error Handling

The storage layer reports every failure as a value. It throws in exactly one
case, and it never logs (no `console` calls), so stored text never reaches a
log.

| Situation | Function | Outcome |
|-----------|----------|---------|
| `now` is not a Valid_Instant | `load` | throws `RangeError` before any Storage call (programming error in the caller) |
| storage argument `null`, or `browserStorage()` returns `null` | `load` | `unavailable`, `safeToSave: false` |
| | `save` | `{ ok: false, reason: 'unavailable' }` (after validation) |
| `window` missing, `window.localStorage` throws or is `null`/`undefined` | `browserStorage` | `null` |
| `getItem(STORAGE_KEY)` throws, or returns a non-string non-null value | `load` | `unavailable`, nothing written (D12) |
| nothing stored | `load` | `empty` |
| `JSON.parse` throws (any error, including `RangeError`) | `load` | `recovered`, `corrupt` |
| numeric `schemaVersion !== 1` | `load` | `recovered`, `unsupported-version` |
| Validator rejects the parsed value | `load` | `recovered`, `corrupt` |
| a backup probe throws, or 100 candidates taken | `load` | `recovered`, `backupKey: null`, `safeToSave: false`, nothing written (D1) |
| backup `setItem` throws | `load` | `recovered`, `backupKey: null`, `safeToSave: false`, STORAGE_KEY untouched |
| `removeItem(STORAGE_KEY)` throws after the backup | `load` | `recovered` with the Backup_Key, `safeToSave: true` (D2) |
| reading the input throws (Proxy trap, getter) | Validator | the read counts as a broken rule: `<path> could not be read` (D7, D19) |
| Validator rejects `state` | `save` | `invalid-state`, no Storage call |
| `JSON.stringify(state)` throws (throwing `toJSON`, getter or Proxy trap) or returns a non-string, `JSON.parse` of that text throws, or the Validator rejects the parsed value | `save` | `invalid-state`, no Storage call (D14, D22) |
| `setItem` throws a Quota_Error | `save` | `quota-exceeded` |
| `setItem` throws anything else, or reading `name`/`code` throws | `save` | `write-failed` (D5, D23) |

What the caller does with each result (messages to the user, whether to
call `save`) belongs to GT-05. The rule for the caller is `safeToSave`: when
it is `false`, saving would overwrite the only copy of the user's data.

## Testing Strategy

### Tools and configuration

- Vitest in the jsdom environment (`vite.config.ts`), run with `npm test`
  (`vitest run`). jsdom provides `window.localStorage` for the one test that
  uses the real browser path (Requirement 11.11).
- fast-check for property tests. Each property is implemented by a single
  `fc.assert(fc.property(...), { numRuns })` test. Run counts follow D28:
  `SEQUENCE_NUM_RUNS` (200) from `test-arbitraries.ts` for Properties 1, 3,
  4 and 8, a local `S2_NUM_RUNS = 300` for Property 2, and `NUM_RUNS` (100)
  for Properties 5, 6, 7, 9, 10 and 11.
- Each property test carries a comment tag in the form
  `// Feature: local-storage, Property <n>: <property title>`, for example
  `// Feature: local-storage, Property 3: S3 No silent loss`.
- Test files sit next to the code. Unit tests use `*.test.ts`; property tests
  use `*.property.test.ts` (structure steering).
- Test files import from files under `src/storage/`, `../domain/index.ts`,
  `../domain/test-arbitraries.ts`, `vitest` and `fast-check` only
  (Requirement 9.2). They may contain `window` and `localStorage`.
- Where a test passes an unknown value to `appStateViolations` (typed
  `AppState`), the `as AppState` cast has a comment saying that
  appStateViolations checks unknown input. No `any` is used.

PBT applies to this feature because the Validator is a pure function over a
large input space, and `load` and `save` are deterministic given a
Fake_Storage. Unit tests pin each case of the brief once; property tests
cover the input space.

### Fake_Storage (`fake-storage.ts`, D17)

`createFakeStorage(entries, plan)` is the only storage used by unit and
property tests, except the jsdom test. The fault plan receives each call
with its index, method and key, so tests can target "the 3rd call",
"every `setItem`", "the probe of candidate `#2`" or "`removeItem` of
STORAGE_KEY". Unit tests build plans with small inline functions; the
property file builds them from generated arrays.

### Generators (all in `storage.property.test.ts`, D18)

From `test-arbitraries.ts`: `arbReachable`, `arbScenario`, `runScenario`,
`arbInstant`, `arbInvalidInstant`, `appStateViolations`, `deepFreeze`,
`NUM_RUNS`, `SEQUENCE_NUM_RUNS`. From the Domain_Barrel: `formatInstant`,
`previousLocalDate`, `createInitialState` and the constants.

- `arbState`: `fc.oneof(arbReachable.map((r) => r.state), arbScenarioStep)`,
  where `arbScenarioStep` runs `runScenario(scenario)` and picks
  `steps[i].after` for a drawn index, or the scenario start state
  `createInitialState(formatInstant(startMs, offsetMinutes))` when there are
  no steps.
- `arbMutated`: `arbState.chain((state) => arbMutationFor(state))`. A
  mutation works on a JSON copy (`JSON.parse(JSON.stringify(state))`;
  reachable states are JSON-safe by domain Property 6) and returns
  `{ label, value }`. The catalogue:

  | Target | Mutations |
  |--------|-----------|
  | none | identity (weight about 15%, so accepted inputs appear) |
  | root | replace by `null`, a number, a string, an array, an `Object.create(null)` copy, a class instance copy; delete one of the 5 keys; add an unknown key `extra` with a JSON value; add an own enumerable `"__proto__"` key (`Object.defineProperty`) |
  | `schemaVersion` | `0`, `2`, `-1`, `1.5`, `'1'`, `null`, `true` |
  | `soulEnergy` | `-1`, `101`, `50.5`, `NaN`, `Infinity`, `-Infinity`, `'70'`, `null` |
  | `energyUpdatedAt` | a value from arbInvalidInstant, `0`, `null` |
  | `tasks` | `null`, `{}`, `'x'`, `0` |
  | `history` | `null`, `{}`, `'x'`; 366 valid records with strictly ascending dates (built backwards from `2030-12-31` with `previousLocalDate`) |
  | `tasks[i]` (index drawn, modulo length; root mutation when empty) | replace by `null`, `[]`, `'x'`, `1`, an `Object.create(null)` copy; delete one key; add an unknown key |
  | `tasks[i].id` | `''`, `0`, `null`, the id of another task (when there are at least two) |
  | `tasks[i].title` | `''`, `' ' + title`, `title + ' '`, 81 ASCII letters, 81 ghost emoji (`\u{1F47B}`), `5`, `null` |
  | `tasks[i].subject` | `' x'`, `'x '`, 41 ASCII letters, `null`, `undefined` (key kept) |
  | `tasks[i].dueAt`, `.createdAt` | a value from arbInvalidInstant, `null`, `0` |
  | `tasks[i].completedAt` | a value from arbInvalidInstant, `0`, `false` |
  | `history[j]` (root mutation when empty) | replace by `null`, `[]`, `'x'`, an `Object.create(null)` copy; delete one key; add an unknown key |
  | `history[j].date` | `'2025-02-30'`, `'20250101'`, `''`, `20250101`; the date of `history[j-1]` (equal dates); swap with `history[j-1]` |
  | `history[j].onTime`, `.late`, `.newGhosts` | `-1`, `0.5`, `'1'`, `null`, `NaN`, `Infinity`; D9 class: `2 ** 53`, `1e300` |
  | any of the paths above | replace by `fc.jsonValue()` |

  No mutation creates sparse arrays, Proxies or getters (see Notes for review).
- `arbExoticState`: in-memory-only values for the D14 check (Properties 4
  and 10). Each starts from a fresh JSON copy of an arbState value and
  applies one of:
  - an own `toJSON` on the `tasks` or `history` array that returns a drawn
    value: the array itself (serialises to valid text), an arbMutated
    `tasks` or `history` value, or `fc.jsonValue()`;
  - an own `toJSON` on the `tasks` or `history` array that throws;
  - on one task (when there is one), `title` replaced by an enumerable
    getter that returns the real title on the first read and a drawn value
    (`''`, `' x'`, `5`, or the real title) on later reads, or throws on later
    reads;
  - the root wrapped in a Proxy that passes every read through except
    `toJSON`, for which the `get` trap throws, returns a function that
    returns `undefined`, or returns a function that returns a drawn
    arbMutated value.

  The Validator accepts every arbExoticState value on its first read,
  because none of these changes is visible to it (D19, arrays' non-index
  properties are never read). Whether `checkedText` accepts depends on the
  drawn variant, so Property 10 sees both outcomes. Each value is built
  inside `.map`, so every run gets fresh getters and Proxies.
- `arbJsonInput`: `fc.jsonValue()`, plus an AppState-shaped
  `fc.record({ schemaVersion, tasks, history, soulEnergy, energyUpdatedAt })`
  whose fields are `fc.oneof(<a valid-looking value>, fc.jsonValue())` and
  whose arrays hold `fc.jsonValue()` or task- and record-shaped
  `fc.record`s, so the walk reaches the element rules.
- `arbS2Input`: `fc.oneof(arbMutated (weight 3), arbJsonInput (weight 1))`.
- `isInD9Class(value)`: true when `value` is a Plain_Object whose own
  `history` is an array with at least one Plain_Object element whose
  `onTime`, `late` or `newGhosts` is a number with `Number.isInteger` true,
  `>= 0` and `Number.isSafeInteger` false. It reads inside a `try` and
  returns `false` on a throw.
- `arbStoredText`: `fc.oneof` of `fc.string()`, `fc.json()`,
  `JSON.stringify` of `arbMutated` values (values that do not serialize are
  skipped with a fallback string), `JSON.stringify` of `arbState`, version
  texts (Property 7 generator), and a constant deeply nested text
  (`'['.repeat(100_000) + ']'.repeat(100_000)`).
- `arbThrownValue`: `fc.oneof` of `fc.anything()`, quota-shaped values
  (`new DOMException('full', 'QuotaExceededError')`,
  `{ name: 'NS_ERROR_DOM_QUOTA_REACHED' }`, `{ code: 22 }`,
  `{ code: 1014 }`), `new Error('disk')`, objects whose `name` or `code`
  getter throws, a revoked Proxy, and a function named
  `QuotaExceededError`. Values that need a fresh object are built inside
  `.map`, so each run gets its own instance.
- `arbFaultPlan`: an array of up to 110 `fc.option(arbFault)` entries, one
  per call index (calls past the end have no fault). `arbFault` is
  `{ kind: 'throw', error: arbThrownValue }` or, for `getItem` only,
  `{ kind: 'return', value }` with a non-string, non-null value
  (`undefined`, `42`, `{}`, `true`). `return` faults never return `null` or a
  string, so a fault can make a key look taken or unreadable but never free
  (see Notes for review).
- `arbEntries`: other keys with string values, including a taken prefix of
  Backup_Candidates of random length 0 to 100 for the drawn `now`.

### Property test file

`src/storage/storage.property.test.ts` holds Properties 1 to 11, one `it`
per property, grouped in `describe` blocks: "validateStoredState"
(2, 5, 6), "load" (3, 7, 8, 9), "save" (10, 11), and "load and save"
(1, 4).

For Property 2 the body is:

```ts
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
```

If Property 2 fails on an input outside the D9 class, the delivery reports
the shrunk counterexample to the developer and changes neither the Validator
nor appStateViolations (Requirement 12.5).

### Unit test files

| File | Covers |
|------|--------|
| `validate.test.ts` | Accepts `createInitialState(now)` and the Data Models example, `state` is the same reference (4.1). One rejection per rule 4.3 to 4.10, each asserting the expected path message. Non-object roots (`null`, `undefined`, `0`, `'x'`, `[]`, `true`). Own `"__proto__"` key from `JSON.parse` gives `state has 1 unknown keys` (D11). `Object.create(null)` root and class-instance root rejected. A root Proxy whose traps throw, a revoked Proxy and a throwing `tasks` getter give `could not be read` without throwing (4.11). A Proxy with throwing traps as a `title` value gives `tasks[0].title is not a string` and no trap fires; a title nested 100 000 arrays deep is rejected without throwing (4.12, D7). `schemaVersion` written `1.0` in JSON is accepted (D3). A deep-frozen state is accepted (4.14). A rejected state with title `qxSecretzq` has no message containing it (D6). **D9 difference (11.12):** the history count in `JSON.parse('...9007199254740993...')` is rejected by the Validator with `history[0].onTime is not a non-negative safe integer` and accepted by appStateViolations (returns `[]`). `codePointLength` imported from `../domain/index.ts` counts `'\u{1F47B}'` as 1 (10.1). |
| `load.test.ts` | Barrel API: `STORAGE_KEY`, `BACKUP_KEY_PREFIX` values and the four functions imported from `./index.ts` (2.1, 2.3). **Normal data (11.1):** save then load gives `loaded`, deep-equal state, and load logs only `getItem(STORAGE_KEY)`. **No data (11.2):** empty fake gives `empty` with `createInitialState(now)`, no writes. **Corrupt data (11.3):** `'not json {'`, `'{"hello":1}'`, and a valid state with `title: ''` each give `recovered`/`corrupt`, `backupKey` = base key holding the text, STORAGE_KEY removed, `safeToSave: true`. **Wrong schema version (11.4):** `schemaVersion: 2` gives `unsupported-version`; `"2"` gives `corrupt`; `0`, `-1`, `1.5`, `1e400` give `unsupported-version`; missing gives `corrupt` (D3). **Null storage (11.5):** `load(now, null)` gives `unavailable`. **getItem throws (11.6):** `unavailable`, one logged call, entry intact. `getItem` returning `42`, `undefined`, `{}` gives `unavailable`, no writes (D12). **Backup write throws (11.8):** `backupKey: null`, `safeToSave: false`, STORAGE_KEY still holds the text, no `removeItem`. **Collision (11.9):** base key taken gives `...#2`; a throwing probe gives `backupKey: null` and no `setItem`; 100 taken candidates give `backupKey: null`, exactly 100 probes, no `setItem` (D1). **removeItem throws (11.13):** Backup_Key returned with `safeToSave: true`, backup holds the text (D2). Invalid `now` (`'2026-02-30T00:00Z'`, `''`) throws `RangeError` with zero logged calls (5.1). `now` written with `Z` and with `+00:00` gives two different backup keys (D8). **D27:** a state with `soulEnergy: -0` saves, and loads back with `Object.is(state.soulEnergy, 0)`. The 100 000-deep nested text gives `corrupt` without throwing (D7). |
| `save.test.ts` | Valid state gives `{ ok: true }` and exactly one call, `setItem(STORAGE_KEY, JSON.stringify(state))` (7.3). **Null storage (11.5):** `save(state, null)` gives `unavailable`. An invalid state with `null` storage gives `invalid-state` (validation first). **Quota (11.7):** `setItem` throwing `new DOMException('full', 'QuotaExceededError')`, `{ name: 'NS_ERROR_DOM_QUOTA_REACHED' }`, `{ code: 22 }`, `{ code: 1014 }` gives `quota-exceeded`. **Other errors (11.7):** `new Error('disk')`, `'boom'`, `null`, `undefined`, an object with a throwing `name` getter, `{ name: 'QuotaExceededError' }` with a throwing `code` getter (D23), and a function named `QuotaExceededError` give `write-failed`. **Invalid state (11.10):** a state with `soulEnergy: 101` gives `invalid-state`, no call is logged, and the text under STORAGE_KEY is unchanged. **Output check (D14, 7.9):** each case below passes the first Validator check, gives `{ ok: false, reason: 'invalid-state' }`, logs no Storage call, and leaves the text under STORAGE_KEY unchanged: (a) a valid state whose `tasks` array has an own `toJSON` returning `[{ id: '' }]` (serialises to invalid data); (b) a valid state whose `history` array has an own `toJSON` that throws; (c) a task whose `title` getter returns a valid title on the first read and throws on the second, so the throw happens during `JSON.stringify`; (d) a root Proxy whose `get` trap throws for `toJSON` and passes every other read through; (e) a root Proxy whose `toJSON` returns `undefined`, so `JSON.stringify` returns a non-string. A valid state whose `tasks` array has an own `toJSON` returning the array's own elements gives `{ ok: true }`, and the written text loads back as `loaded`. `checkedText` returns the text for a valid state and `null` for cases (a) to (e). `isQuotaError` on a recording Proxy reads exactly `name` and then `code` (7.8). |
| `browser-storage.test.ts` | `browserStorage()` returns `window.localStorage` (`toBe`, 3.1). `storageFromHost`: `undefined`, a host whose `localStorage` getter throws a `SecurityError` `DOMException`, `{ localStorage: null }`, `{ localStorage: undefined }` and `{}` give `null` without throwing (3.2); a host holding a Fake_Storage returns it with no logged call (3.4); a counting getter is read once per call, and a changed value is returned on the next call (3.3). `resolveStorage`: `undefined` gives `browserStorage()`'s result, `null` gives `null`, a fake is returned as is. **jsdom localStorage (11.11):** `save(state)` then `load(now)` with no storage argument, and `load(now, undefined)`, give `loaded` and a deep-equal state; a corrupt text written with `window.localStorage.setItem` gives `recovered` and `window.localStorage.getItem(backupKey)` equals the text (2.4). Isolation: `beforeEach` and `afterEach` call `window.localStorage.removeItem` for `STORAGE_KEY` and for `backupCandidateKey(TEST_NOW, n)` with `n` from 1 to 3, where `TEST_NOW` is a fixed instant used only by this file. |
| `storage-scan.test.ts` | The Storage_Scan_Test (next section, D13, D26). |

### Traceability: load and save rules, decisions and tests

| Rule or decision | Design section | Tests |
|------------------|----------------|-------|
| 5.1 invalid `now` throws first | Algorithm: load, step 1 (D24) | `load.test.ts` invalid now; Property 9 |
| 5.2 null storage or throwing `getItem` | load, steps 3 and 4 | `load.test.ts` 11.5, 11.6; Property 9 |
| 5.3 non-string `getItem` (D12) | load, step 6 | `load.test.ts` D12 case; Properties 4, 9 |
| 5.4 empty | load, step 5 | `load.test.ts` 11.2; Property 9 |
| 5.5 loaded, unchanged | load, step 9 | `load.test.ts` 11.1; Property 1 |
| 5.6 unsupported version (D3) | load, step 8; `isUnsupportedVersionValue` (D25) | `load.test.ts` 11.4; Property 7 |
| 5.7 corrupt (D3, D7) | load, step 10 | `load.test.ts` 11.3, 11.4, deep nesting; Property 7 |
| 5.8 load never throws | load, closing paragraph | Property 4 |
| 6.1 base key from `now` as written (D8) | `keys.ts`, `findBackupKey` | `load.test.ts` D8 case; Property 8 |
| 6.2 first free candidate (D1) | `findBackupKey` | `load.test.ts` 11.9 `#2`; Property 8 |
| 6.3 text unchanged in backup | `recover`, step 2 | `load.test.ts` 11.3; Property 3 |
| 6.4 remove and return key | `recover`, steps 3 and 4 | `load.test.ts` 11.3; Properties 3, 9 |
| 6.5 backup write throws | `recover`, step 2 | `load.test.ts` 11.8; Property 3 |
| 6.6 probe throws or all taken (D1) | `findBackupKey`, `recover` step 1 | `load.test.ts` 11.9; Properties 3, 8 |
| 6.7 `removeItem` throws (D2) | `recover`, step 3 | `load.test.ts` 11.13; Property 3 |
| 6.8 keys used by `setItem`/`removeItem` | `recover` | Property 9 |
| 7.1 invalid state | Algorithm: save, step 1 | `save.test.ts` 11.10; Property 10 |
| 7.2 null storage | save, step 2 | `save.test.ts` 11.5 |
| 7.3 output check, write and ok (D14, D22) | save, steps 3 and 4; `checkedText` | `save.test.ts` valid state, `toJSON` returning the elements; Properties 1, 10 |
| 7.4 quota (D5) | `isQuotaError` | `save.test.ts` quota cases; Property 11 |
| 7.5 other `setItem` errors (D5, D23) | save, step 4; `isQuotaError` | `save.test.ts` write-failed cases; Property 11 |
| 7.6 only `setItem(STORAGE_KEY)` | save, closing paragraph | Property 10 |
| 7.7 save never throws | save, closing paragraph | Property 4 |
| 7.8 quota check reads `name`, `code` only | `isQuotaError` | `save.test.ts` recording Proxy; Storage_Scan_Test |
| 7.9 output check fails (D14, D22) | save, step 3; `checkedText` | `save.test.ts` output check cases (a) to (e); Property 10 |
| 8.1 round trip | save step 3 and load step 9 | `load.test.ts` 11.1, D27 case; Properties 1, 10 |
| 8.2 written text is accepted | `checkedText` | `save.test.ts` output check; Property 10 |
| D1 100 candidates, probe failure | `findBackupKey` | `load.test.ts` 11.9; Property 8 |
| D2 `removeItem` failure tolerated | `recover`, step 3 | `load.test.ts` 11.13 |
| D3 version edge cases | `isUnsupportedVersionValue` | `load.test.ts` 11.4; `validate.test.ts` `1.0`; Property 7 |
| D4 `browserStorage` checks, `undefined` argument | `storageFromHost`, `resolveStorage` | `browser-storage.test.ts` |
| D5 quota duck typing | `isQuotaError` | `save.test.ts`; Property 11 |
| D6 Validator result and messages | Validator algorithm | `validate.test.ts`; Property 6 |
| D7 total Validator, fixed paths, parse errors | Validator algorithm; `parseJson` | `validate.test.ts` Proxy, getter, deep nesting; Property 5 |
| D8 key from `now` as written | `backupCandidateKey` | `load.test.ts` D8 case; Property 8 |
| D9 safe-integer difference | Validator step 4.4 | `validate.test.ts` 11.12; Property 2 D9 branch |
| D10 no cross-field time rules | Validator (no such rule) | Properties 1 and 2 on reachable states with `dueAt < createdAt` |
| D11 Plain_Object, `Object.keys`, `__proto__`, string order | `isPlainObject`, `checkExactKeys`, step 2.6 | `validate.test.ts`; Property 2 |
| D12 non-string `getItem` | load, step 6 | `load.test.ts`; Property 9 |
| D13 scan rules | Storage_Scan_Test design | `storage-scan.test.ts` |
| D14 save checks its own output | `checkedText` (D22) | `save.test.ts` output check; Properties 4, 10 |

## Storage scan test design (`storage-scan.test.ts`, D13, D26)

The test reads the storage sources as text with Vite's `import.meta.glob`,
like the domain Source_Scan_Test, so it needs no file-system path:

```ts
const sources = import.meta.glob<string>(['./*.ts', '!./storage-scan.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
```

Files are split by name: names ending in `.test.ts` are test files, all
others are non-test files.

Exact key sets, so the scan cannot pass vacuously:

- Non-test: `./browser-storage.ts`, `./fake-storage.ts`, `./index.ts`,
  `./json.ts`, `./keys.ts`, `./load.ts`, `./save.ts`, `./types.ts`,
  `./validate.ts`.
- Test: `./browser-storage.test.ts`, `./load.test.ts`, `./save.test.ts`,
  `./storage.property.test.ts`, `./validate.test.ts`.

Import specifiers are collected with the same three patterns as the domain
scan (`from '...'`, `import '...'`, `import('...')`).

| Rule | Applies to | Check |
|------|-----------|-------|
| 9.1 | non-test files | every specifier is `../domain/index.ts`, or starts with `./` and contains no `..` |
| 9.2 | test files | every specifier is allowed by 9.1, or is `../domain/test-arbitraries.ts`, `vitest` or `fast-check` |
| 9.3 | non-test files | `localStorage` and `window` appear only in `./browser-storage.ts` (case-sensitive substring) |
| 9.4 | non-test files | none of `document`, `Date.now(`, `new Date` without an argument (the domain regex `/\bnew\s+Date\b(?!\s*\(\s*[^\s)])/`) or `Math.random` |
| 9.6 proxy | non-test files | printable ASCII only (`/^[\t\n\r\x20-\x7E]*$/`) |

Requirement 9.5 asks that the scan fails when a rule is broken. Besides the
per-file checks, the test has detector self-checks: each rule function is
run on short sample strings that break it (for example
`import { x } from '../state/index.ts'`, `const s = window.localStorage`,
`new Date()`, `Math.random()`, `'\u00E9'` as an actual non-ASCII character
built with `String.fromCodePoint`) and must report a violation, and on
samples that follow it (`new Date(ms)`, `import { load } from './load.ts'`)
and must report none.

The domain Source_Scan_Test is not changed and does not see
`src/storage/`.

## Delivery and verification

Checkpoints run in this order before the commit, with the real output shown
(Requirement 13.1):

1. `npm test`: all GT-03 tests and all new storage tests pass.
2. `npm run build`: `tsc -b` (strict) and `vite build` succeed.
3. `npm run lint`: oxlint reports no errors.
4. `npm run dev` (Requirement 13.2): start it as a background process, read
   its output for the `Local:` URL (normally `http://localhost:5173/`), then
   request the page with
   `Invoke-WebRequest -Uri <url> -UseBasicParsing` and check that
   `StatusCode` is `200` and the content contains `<div id="root"></div>`.
   Then stop the background process and report that it was stopped.

The commit (Requirement 13.3 to 13.7) is one local commit with the message
`GT-04: add local storage with validation and backups`, made with files
staged by name, not pushed and not amended. Staged files:

- `src/storage/index.ts`, `types.ts`, `keys.ts`, `json.ts`, `validate.ts`,
  `browser-storage.ts`, `load.ts`, `save.ts`, `fake-storage.ts`
- `src/storage/validate.test.ts`, `load.test.ts`, `save.test.ts`,
  `browser-storage.test.ts`, `storage.property.test.ts`,
  `storage-scan.test.ts`
- `src/domain/index.ts`, `src/domain/test-arbitraries.ts` (comment only,
  Requirement 10.4)
- `.kiro/specs/local-storage/.config.kiro`, `requirements.md`, `design.md`,
  `tasks.md`, `tasks.meta.json`
- `.kiro/specs/domain-core/tasks.md`, `.kiro/specs/domain-core/tasks.meta.json`

`.kiro/steering/structure.md` is not staged (it was committed in
`d568cfc`). No dependency is added, so `package.json` and
`package-lock.json` stay out of the commit. After the commit, the report
shows `git status` and lists any tracker changes made after it.

## Notes for review

Decisions a reviewer should check:

1. **D9, known disagreement.** Unsafe DayRecord counts are rejected by the
   Validator and accepted by appStateViolations. Property 2 asserts only the
   Validator side for these inputs, and `validate.test.ts` records the
   difference.
2. **New disagreement class found while designing: sparse arrays.**
   appStateViolations walks `tasks` and `history` with `forEach`, which skips
   holes. The Validator reads every index, so a hole reads as `undefined`
   and fails the Plain_Object rule. Example: `tasks: new Array(1)` in an
   otherwise valid state is accepted by appStateViolations and rejected by
   the Validator. `JSON.parse` never creates holes, so no stored text can
   reach this case. The S2 generators do not create holes, and neither side
   is changed (Requirement 12.5). Property 5 feeds sparse arrays to the
   Validator only to check that it does not throw.
3. **Another possible disagreement: values that change between reads.**
   appStateViolations reads some paths more than once (for example
   `state.history[i - 1]` and its `date`), and the Validator reads each path
   once (D19). A getter or Proxy that returns different values on each read
   can make them disagree. Such values cannot come from `JSON.parse` and are
   not generated in S2.
4. **D14 resolves Requirements 8.1 and 8.2 for in-memory-only values
   (D22, D27).** `save` parses and validates the exact text it writes, so an
   own `toJSON`, a stateful getter or a Proxy that serialises to invalid
   text gives `'invalid-state'` and writes nothing. Property 10 checks this
   with arbExoticState. `-0` is written as `0` and loads back as `0`, which
   Requirement 8.1 allows because it compares with
   `JSON.parse(JSON.stringify(state))`.
5. **D17, a test-support file in `src/storage/`.** `fake-storage.ts` is not
   a test file, so it is compiled by `tsc -b`, linted and scanned. It is
   never imported by production code, so Vite does not bundle it. This
   mirrors `src/domain/test-arbitraries.ts`.
6. **D18, one property test file.** All eleven properties live in
   `storage.property.test.ts`, because shared fast-check generators cannot
   live in a non-test storage file (Requirement 9.1).
7. **D19, messages.** Unknown key names are counted, not printed, and no
   field value is printed. Messages are less specific than appStateViolations
   messages, but no stored text can reach them.
8. **D23, quota check edge cases.** A thrown function is never a Quota_Error,
   and a quota `name` with a throwing `code` getter gives `'write-failed'`.
9. **D16, `storageFromHost`.** The D4 failure cases are tested through this
   internal helper rather than by stubbing `window` in jsdom. Only the
   success path goes through `browserStorage()` itself.
10. **Fault plans in S3 never fake a free key.** A `getItem` fault returns
    only non-string, non-null values. A storage that answers `null` for a key
    that holds data would let `load` overwrite an earlier backup; that is a
    broken storage outside what `load` can detect, so S3 does not generate
    it.
11. **Comment in `test-arbitraries.ts`.** Requirement 10.4 covers the stale
    "Not in the barrel by design" comment: it is replaced as shown in
    "Changes outside `src/storage/`", with no code change, and the file is
    in the Requirement 13.4 commit list.
12. **D28, run counts.** Properties 1, 3, 4 and 8 use 200 runs and Property 2
    uses 300. If the suite becomes slow, these can be lowered to 100 without
    breaking Requirement 12.
