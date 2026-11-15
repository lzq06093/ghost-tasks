# Design Document: domain-core

## Overview

This design implements the Ghost Tasks domain layer in `src/domain/`. It covers
the data model, the task operations, derived status and ghosts, Soul Energy
settlement, day history and the streak, as specified in `requirements.md`
(decisions D1 to D14).

The domain is a set of pure TypeScript functions. Every function that needs
the current time takes it as a parameter named `now`. No domain module uses the
`Date` object at all: instants are parsed with a strict regular expression and
converted to epoch milliseconds with integer calendar arithmetic. This removes
any chance of reading the system clock or the host time zone, and it avoids
`Date.UTC`'s legacy mapping of years 0 to 99 onto 1900 to 1999.

Key design decisions:

| ID | Decision | Rationale |
|----|----------|-----------|
| DD1 | Instants are converted to epoch ms by a hand-written days-from-civil algorithm, not by `Date.parse` or `Date.UTC`. | Pure and deterministic. `Date.parse` behaviour for non-standard fraction lengths is implementation-defined, and `Date.UTC(y, ...)` maps `0 ≤ y ≤ 99` to `1900 + y`. `Date.parse` is still used, in tests only, as an oracle. |
| DD2 | Fractional seconds of any length are accepted and **truncated** to whole milliseconds. | One precision for all comparisons. Truncation never moves an instant later, so a value written as `...:00.9999` still counts as before `...:01`. |
| DD3 | 24-Hour_Mark counting uses closed-form integer formulas (`floorDiv` / `ceilDiv` built on `%`), O(1) per task. | A user away for months must not cost a loop per day per task. Integer `%` is exact for safe integers, so no floating-point rounding can move a mark across a boundary. |
| DD4 | All state-changing operations check their inputs first and only then settle (D1, D4). | An invalid call returns the same reference without settling, which is what Requirements 2.3, 3.8, 3.9, 4.3 to 4.7, 5.2, 6.1 and 6.2 ask for. |
| DD5 | `Task.subject` is always a string; `''` means "no subject". `NewTaskInput.subject` is optional and defaults to `''`. | `undefined` would not survive `JSON.parse(JSON.stringify(state))` as a key (P6) and is not a JSON value (Requirement 1.3). |
| DD6 | Types use `readonly` fields and `readonly` arrays. | The compiler then rejects most accidental mutation of arguments (Requirement 12.1); a property test with deep-frozen inputs covers the rest. |
| DD7 | The domain exports `formatInstant(epochMs, offsetMinutes)`. | The state layer clock (later spec) needs to write `now` with the user's local UTC offset (D2) and can call this pure helper with values it reads from the platform. The test arbitraries use the same function. |
| DD8 | The Source_Scan_Test reads source text through Vite's `import.meta.glob` with `query: '?raw'`, not through `node:fs`. | `tsconfig.app.json` sets `"types": ["vite/client"]`, so Node typings are not available to files under `src/`. `import.meta.glob` is typed by `vite/client`, needs no file-system paths in source (structure steering), and Vitest runs it through the Vite pipeline. |
| DD9 | Requirement 12.4 ("import only from other files under `src/domain/`") is enforced for **production modules**. Test files (`*.test.ts`) and the single test-support module `test-arbitraries.ts` may also import `vitest` / `fast-check`. | Test files must import `vitest`, so 12.4 cannot apply to them literally. `test-arbitraries.ts` is never imported by production code or by `index.ts`, so it is never bundled. The Source_Scan_Test checks the import rule mechanically. |

Research notes that informed the design:

- Vite's glob import supports arrays of patterns, negative patterns prefixed
  with `!`, `eager: true`, `import: 'default'` and `query: '?raw'` for loading
  files as strings ([Vite features guide](https://vite.dev/guide/features)).
- In fast-check v4, `fc.string()` defaults to the `'grapheme-ascii'` unit;
  `unit: 'binary'` produces any code point combination, with lengths counted
  in code points ([fast-check string docs](https://fast-check.dev/docs/core-blocks/arbitraries/primitives/string/)).
  Title and subject generators therefore pass `unit: 'binary'` explicitly to
  exercise Code_Point_Length with astral characters.
- TypeScript 6.0 and later default `strict` to `true` when it is not set
  ([TypeScript 6 upgrade notes](https://typescript.tv/hands-on/upgrading-to-typescript-6-a-real-world-migration/)).
  The project uses TypeScript `~7.0.2` and `tsconfig.app.json` does not set
  `strict`, so strict mode is on. This spec does not edit tsconfig.
- The days-from-civil and civil-from-days algorithms follow Howard Hinnant's
  public-domain [date algorithms](http://howardhinnant.github.io/date_algorithms.html),
  which are exact for the proleptic Gregorian calendar using integer
  arithmetic only.

## Architecture

The domain sits below the state layer and has no dependencies outside
`src/domain/`. Inside the domain, modules form an acyclic graph from
low-level helpers (calendar, instant parsing) up to the task operations.
`index.ts` is the only module other layers import.

```mermaid
graph TD
  subgraph production["src/domain (production modules)"]
    types[types.ts]
    constants[constants.ts]
    calendar[calendar.ts]
    instant[instant.ts]
    energy[energy.ts]
    history[history.ts]
    validation[validation.ts]
    status[status.ts]
    settlement[settlement.ts]
    streak[streak.ts]
    state[state.ts]
    tasks[tasks.ts]
    index[index.ts]
  end
  arb[test-arbitraries.ts<br/>test support, scanned]
  fc[(fast-check)]

  instant --> calendar
  instant --> constants
  energy --> constants
  history --> types
  history --> constants
  validation --> types
  validation --> constants
  validation --> instant
  status --> types
  status --> constants
  status --> instant
  settlement --> types
  settlement --> constants
  settlement --> calendar
  settlement --> instant
  settlement --> energy
  settlement --> history
  streak --> types
  streak --> calendar
  streak --> history
  state --> types
  state --> constants
  state --> instant
  tasks --> types
  tasks --> constants
  tasks --> instant
  tasks --> energy
  tasks --> history
  tasks --> validation
  tasks --> status
  tasks --> settlement
  tasks --> streak
  index --> types
  index --> constants
  index --> calendar
  index --> instant
  index --> energy
  index --> history
  index --> validation
  index --> status
  index --> settlement
  index --> streak
  index --> state
  index --> tasks
  arb --> fc
  arb --> index
  arb --> calendar
```

Data flow for a state-changing operation (all four task operations share it):

```mermaid
flowchart LR
  A[call op state, args, now] --> B{now valid?<br/>args valid?<br/>target ok?}
  B -- no --> R[return state<br/>same reference]
  B -- yes --> S[settleEnergy state, now]
  S --> C[apply change<br/>tasks / energy / history]
  C --> L[History_Limit]
  L --> N[return new AppState]
```

## Components and Interfaces

### Module and file layout

All files live directly in `src/domain/` (flat, no subfolders). Imports between
domain files use relative specifiers with the `.ts` extension (for example
`import { parseInstant } from './instant.ts'`), matching `src/main.tsx`, and
type-only imports use `import type` (`verbatimModuleSyntax` is on). No `enum`
or `namespace` is used (`erasableSyntaxOnly` is on).

| File | Exports | Imports from domain |
|------|---------|---------------------|
| `types.ts` | All types (see Data Models) | none |
| `constants.ts` | All numeric constants | none |
| `calendar.ts` | `floorDiv`, `ceilDiv`, `CivilDate`, `isLeapYear`, `daysInMonth`, `daysFromCivil`, `civilFromDays`, `parseLocalDate`, `isValidLocalDate`, `formatLocalDate`, `previousLocalDate` | none |
| `instant.ts` | `parseInstant`, `isValidInstant`, `instantToMs`, `localDate`, `formatInstant` | `calendar.ts`, `constants.ts` |
| `energy.ts` | `clampEnergy`, `applyEnergyChange` | `constants.ts` |
| `history.ts` | `emptyDayRecord`, `findDayRecord`, `isGoodDay`, `addToDayRecord`, `applyHistoryLimit` | `types.ts`, `constants.ts` |
| `validation.ts` | `codePointLength`, `normalizeText`, `validateTaskInput`, `validateTaskPatch` | `types.ts`, `constants.ts`, `instant.ts` |
| `status.ts` | `taskStatus`, `deriveGhosts`, `ghostKind` | `types.ts`, `constants.ts`, `instant.ts` |
| `settlement.ts` | `countChargedMarks`, `settleEnergy` | `types.ts`, `constants.ts`, `calendar.ts`, `instant.ts`, `energy.ts`, `history.ts` |
| `streak.ts` | `computeStreak` | `types.ts`, `calendar.ts`, `history.ts` |
| `state.ts` | `createInitialState` | `types.ts`, `constants.ts`, `instant.ts` |
| `tasks.ts` | `addTask`, `updateTask`, `deleteTask`, `completeTask` | `types.ts`, `constants.ts`, `instant.ts`, `energy.ts`, `history.ts`, `validation.ts`, `status.ts`, `settlement.ts`, `streak.ts` |
| `index.ts` | Public barrel (see below) | all production modules above |
| `test-arbitraries.ts` | fast-check arbitraries, scenario runner and `NUM_RUNS` (see Testing Strategy) | `index.ts`, `calendar.ts`; plus `fast-check` (DD9) |

Test files, next to the code they test:

| Test file | Kind |
|-----------|------|
| `calendar.test.ts` | unit |
| `instant.test.ts` | unit |
| `instant.property.test.ts` | property |
| `validation.test.ts` | unit |
| `validation.property.test.ts` | property |
| `status.test.ts` | unit |
| `status.property.test.ts` | property |
| `history.test.ts` | unit |
| `settlement.test.ts` | unit |
| `settlement.property.test.ts` | property |
| `streak.test.ts` | unit |
| `streak.property.test.ts` | property |
| `state.test.ts` | unit |
| `tasks.test.ts` | unit |
| `tasks.property.test.ts` | property |
| `source-scan.test.ts` | Source_Scan_Test (Requirement 12.2, 12.4, 13.3) |

`src/example.test.ts` (the template sample) is outside the domain and is left
untouched.

`test-arbitraries.ts` does not end in `.test.ts`, so the Source_Scan_Test scans
it (D14). It must not contain `Date.now(`, `new Date()`, `localStorage`,
`window`, `document` or `Math.random`; it needs none of them because
fast-check supplies all randomness and `formatInstant` supplies formatting.

### Naming rule for scanned files

The Source_Scan_Test uses case-sensitive substring matching (see below), so
production modules and `test-arbitraries.ts` must not contain the substrings
`window` or `document` anywhere, including inside longer identifiers or
comments (for example `windowStart` or "documented"). Code and comments refer
to the Settlement_Window as the "settlement range" and use the names
`fromMs` / `toMs`.

### Public barrel `index.ts`

```ts
export type {
  TaskId, Task, DayRecord, DayCountField, AppState, TaskStatus, GhostKind,
  Ghost, NewTaskInput, TaskPatch, TaskInputError,
} from './types.ts'
export type { CivilDate } from './calendar.ts'
export * from './constants.ts'
export { isValidLocalDate, previousLocalDate } from './calendar.ts'
export { parseInstant, isValidInstant, localDate, formatInstant } from './instant.ts'
export { clampEnergy } from './energy.ts'
export { isGoodDay } from './history.ts'
export { validateTaskInput, validateTaskPatch } from './validation.ts'
export { taskStatus, deriveGhosts, ghostKind } from './status.ts'
export { settleEnergy } from './settlement.ts'
export { computeStreak } from './streak.ts'
export { createInitialState } from './state.ts'
export { addTask, updateTask, deleteTask, completeTask } from './tasks.ts'
```

Lower-level helpers (`daysFromCivil`, `instantToMs`, `addToDayRecord`,
`countChargedMarks`, `floorDiv`, ...) are exported from their own modules for
unit tests and for other domain modules, but not from the barrel.
`isValidInstant` and `isValidLocalDate` are in the barrel because the storage
layer (later spec) will need them to validate loaded data.

### Exported constants (`constants.ts`)

```ts
export const SCHEMA_VERSION = 1
export const INITIAL_SOUL_ENERGY = 70
export const MIN_SOUL_ENERGY = 0
export const MAX_SOUL_ENERGY = 100
export const ON_TIME_REWARD = 10
export const LATE_REWARD = 4
export const STREAK_BONUS = 5
export const STREAK_BONUS_INTERVAL = 3
export const GHOST_DECAY_PER_MARK = 5
export const MINUTE_MS = 60_000
export const HOUR_MS = 3_600_000
export const DAY_MS = 86_400_000
export const PHANTOM_THRESHOLD_MS = 24 * HOUR_MS
export const WRAITH_THRESHOLD_MS = 72 * HOUR_MS
export const TITLE_MAX_LENGTH = 80
export const SUBJECT_MAX_LENGTH = 40
export const HISTORY_LIMIT = 365
```

### Exported function signatures

Every exported function, with its exact TypeScript signature. "Same ref" means
the function returns its `state` argument itself (D1).

#### `calendar.ts`

`calendar.ts` is the lowest domain module and imports nothing. It owns the
only copies of `floorDiv` and `ceilDiv`; `instant.ts` and `settlement.ts`
import them from here instead of keeping private copies.

```ts
/** Floor division for integers a and positive integer b, exact (uses %). */
export function floorDiv(a: number, b: number): number
export function ceilDiv(a: number, b: number): number
export interface CivilDate {
  readonly year: number   // proleptic Gregorian, 0..9999 for formatted values
  readonly month: number  // 1..12
  readonly day: number    // 1..31
}
export function isLeapYear(year: number): boolean
export function daysInMonth(year: number, month: number): number
/** Days since 1970-01-01 (may be negative). Inputs must be integers. */
export function daysFromCivil(year: number, month: number, day: number): number
export function civilFromDays(days: number): CivilDate
/** Day number of a valid `YYYY-MM-DD` string, else null. */
export function parseLocalDate(value: string): number | null
export function isValidLocalDate(value: unknown): value is string
/** `YYYY-MM-DD`; throws RangeError when the year is outside 0..9999. */
export function formatLocalDate(days: number): string
/** The calendar day before `date`, or null when `date` is invalid or is 0000-01-01. */
export function previousLocalDate(date: string): string | null
```

`floorDiv(a, b) = (a − r) / b` with `r = ((a % b) + b) % b`; `a − r` is an
exact multiple of `b`, so the division is exact. `ceilDiv(a, b) = −floorDiv(−a, b)`.

`isLeapYear`: divisible by 4 and (not by 100 or by 400). `daysInMonth`:
`[31, 28 or 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]`.
`parseLocalDate` uses `/^(\d{4})-(\d{2})-(\d{2})$/` plus the month and day
range check. `daysFromCivil` and `civilFromDays` are Hinnant's algorithms, with
every division done by the exported `floorDiv` on integers, so no `Date` object
is involved.

#### `instant.ts`

```ts
/** Epoch milliseconds of a Valid_Instant (fraction truncated), else null. */
export function parseInstant(value: string): number | null
export function isValidInstant(value: unknown): value is string
/** Epoch ms of an instant that the caller guarantees is valid; throws RangeError otherwise. */
export function instantToMs(value: string): number
/** Local_Date (D2): the first 10 characters of a Valid_Instant, exactly as written. */
export function localDate(instant: string): string
/**
 * Writes `YYYY-MM-DDTHH:MM:SS.sss±HH:MM` for an integer epochMs and an integer
 * offsetMinutes in -1439..1439. Offset 0 is written `+00:00`.
 * Throws RangeError for non-integer input or a resulting year outside 0..9999.
 */
export function formatInstant(epochMs: number, offsetMinutes: number): string
```

**Valid_Instant parsing.** `parseInstant` matches

```
^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|([+-])(\d{2}):(\d{2}))$
```

(no `u` flag, so `\d` is ASCII digits only; `T` and `Z` must be upper case)
and then checks: month 1–12; day 1–`daysInMonth(year, month)`; hour 0–23;
minute 0–59; second 0–59 (no leap second, no `24:00`); offset hour 0–23;
offset minute 0–59. `-00:00` is accepted and means UTC.

Conversion, all in integers:

```
fractionMs = fraction === undefined ? 0 : Number((fraction + '00').slice(0, 3))   // truncate (DD2)
offsetMin  = Z ? 0 : sign * (offsetHour * 60 + offsetMinute)
epochMs    = daysFromCivil(year, month, day) * DAY_MS
           + hour * HOUR_MS + minute * MINUTE_MS + second * 1000 + fractionMs
           - offsetMin * MINUTE_MS
```

The largest magnitude (year 9999) is about 2.5e14, well inside
`Number.MAX_SAFE_INTEGER`, so every step is exact. Two instants are compared
by comparing their `epochMs` values (Requirement 2.2), so
`2025-10-31T18:00:00+08:00` equals `2025-10-31T10:00Z`.

`formatInstant` is the inverse direction: `local = epochMs + offsetMinutes ×
MINUTE_MS`, `days = floorDiv(local, DAY_MS)` (imported from `calendar.ts`), `msOfDay = local − days × DAY_MS`,
then `civilFromDays(days)` and zero-padded fields. For every integer `epochMs`
in range, `parseInstant(formatInstant(epochMs, o)) === epochMs`.

#### `energy.ts`

```ts
/** Clamps to MIN_SOUL_ENERGY..MAX_SOUL_ENERGY. */
export function clampEnergy(value: number): number
/** One energy change (Requirement 11.2): clampEnergy(energy + delta). */
export function applyEnergyChange(energy: number, delta: number): number
```

Every delta is an integer and the initial energy is 70, so energy stays an
integer without rounding.

#### `history.ts`

```ts
export function emptyDayRecord(date: string): DayRecord          // all counts 0
export function findDayRecord(history: readonly DayRecord[], date: string): DayRecord | undefined
export function isGoodDay(record: DayRecord): boolean            // onTime >= 1 && newGhosts === 0
/**
 * Returns a new history, sorted by date ascending with one record per date,
 * where `field` of the record for `date` is increased by `amount` (a positive
 * integer). Creates the record with emptyDayRecord(date) when it is missing.
 * Does not apply the History_Limit.
 */
export function addToDayRecord(
  history: readonly DayRecord[],
  date: string,
  field: DayCountField,
  amount: number,
): DayRecord[]
/** Keeps the HISTORY_LIMIT records with the most recent dates (D11). */
export function applyHistoryLimit(history: readonly DayRecord[]): DayRecord[]
```

Dates are `YYYY-MM-DD` with a four-digit year, so plain string comparison
orders them chronologically. `applyHistoryLimit` assumes sorted input and
returns `history.slice(-HISTORY_LIMIT)` (a copy, also when nothing is dropped).

#### `validation.ts`

```ts
export function codePointLength(value: string): number   // [...value].length
/** Trimmed string, or '' when value is not a string (DD5). */
export function normalizeText(value: unknown): string
/** Error codes in this fixed order: title, subject, due. Empty array = valid. */
export function validateTaskInput(input: NewTaskInput, now: string): TaskInputError[]
/** Validates only the keys present in the patch (Object.hasOwn). */
export function validateTaskPatch(patch: TaskPatch, now: string): TaskInputError[]
```

Field rules shared by both functions:

| Field | Rule | Error |
|-------|------|-------|
| title | `codePointLength(normalizeText(title)) === 0` | `'title-empty'` |
| title | `codePointLength(normalizeText(title)) > TITLE_MAX_LENGTH` | `'title-too-long'` |
| subject | `codePointLength(normalizeText(subject)) > SUBJECT_MAX_LENGTH` | `'subject-too-long'` |
| dueAt | `!isValidInstant(dueAt)` | `'due-invalid'` |
| dueAt | valid, `now` valid, and `parseInstant(dueAt) < parseInstant(now)` | `'due-in-past'` |

`dueAt` equal to `now` is not in the past. When `now` itself is invalid,
`'due-in-past'` is not reported; `addTask` and `updateTask` reject the
invalid `now` separately (Requirement 2.3). `String.prototype.trim` is the
trim function. A missing or non-string title counts as empty and a missing
subject counts as `''`, so `{ subject: undefined }` in a patch clears the
subject.

#### `status.ts`

```ts
/** Throws RangeError when now is not a Valid_Instant (D12). */
export function taskStatus(task: Task, now: string): TaskStatus
/** [] when now is not a Valid_Instant (Requirement 2.4). */
export function deriveGhosts(tasks: readonly Task[], now: string): Ghost[]
export function ghostKind(overdueMs: number): GhostKind
```

- `taskStatus`: `completedAt === null` → `dueMs < nowMs ? 'haunted' : 'active'`;
  otherwise `completedMs <= dueMs ? 'done' : 'exorcised'`.
- `deriveGhosts`: one pass over `tasks` in order; for each haunted task
  `{ taskId: task.id, kind: ghostKind(overdueMs), overdueMs: nowMs − dueMs }`.
  A ghost carries only the task id. Callers that need the title or subject
  (for example the UI, for the ghost's accessible name) look the task up in
  `state.tasks` by `taskId`.
- `ghostKind`: `overdueMs >= WRAITH_THRESHOLD_MS` → `'wraith'`, else
  `>= PHANTOM_THRESHOLD_MS` → `'phantom'`, else `'wisp'`. The comparisons are
  ordered so that `NaN` falls through to `'wisp'`.

#### `settlement.ts`

```ts
/** Number of 24-Hour_Marks of `task` charged in the range [fromMs, toMs). */
export function countChargedMarks(task: Task, fromMs: number, toMs: number): number
export function settleEnergy(state: AppState, now: string): AppState
```

`settlement.ts` imports `ceilDiv` from `calendar.ts` for the mark formulas
below; it does not define or export its own copy of `floorDiv` or `ceilDiv`.

#### `streak.ts`

```ts
/** 0 when today is not a valid YYYY-MM-DD date (Requirement 10.5). */
export function computeStreak(history: readonly DayRecord[], today: string): number
```

#### `state.ts`

```ts
/** Throws RangeError when now is not a Valid_Instant (D12). */
export function createInitialState(now: string): AppState
```

Returns `{ schemaVersion: 1, tasks: [], history: [], soulEnergy: 70, energyUpdatedAt: now }`.

#### `tasks.ts`

```ts
export function addTask(state: AppState, input: NewTaskInput, now: string): AppState
export function updateTask(state: AppState, id: TaskId, patch: TaskPatch, now: string): AppState
export function deleteTask(state: AppState, id: TaskId, now: string): AppState
export function completeTask(state: AppState, id: TaskId, now: string): AppState
```

### Algorithm: `settleEnergy(state, now)`

1. `nowMs = parseInstant(now)`. If `nowMs === null`, return `state` (same ref,
   Requirement 2.3).
2. `fromMs = instantToMs(state.energyUpdatedAt)`, `toMs = nowMs`. If
   `toMs <= fromMs`, return `state` (same ref, Requirement 8.1). This also
   covers a clock that moved backwards.
3. For each task, with `dueMs = instantToMs(task.dueAt)` and
   `doneMs = task.completedAt === null ? Infinity : instantToMs(task.completedAt)`:
   1. **Marks** (Requirement 8.2, D9). Mark `k ≥ 1` is `m_k = dueMs + k × DAY_MS`.
      It is charged when `fromMs ≤ m_k < toMs` and `doneMs > m_k`. The two
      upper conditions combine into `m_k < upper` with
      `upper = min(toMs, doneMs)`. Then, in O(1):
      ```
      kLo   = max(1, ceilDiv(fromMs − dueMs, DAY_MS))     // first k with m_k ≥ fromMs
      kHi   = ceilDiv(upper − dueMs, DAY_MS) − 1          // last  k with m_k < upper
      marks = max(0, kHi − kLo + 1)
      ```
      `upper` is finite because `toMs` is finite. Example: due at 0, range
      `[0, DAY_MS + 1)`, not completed: `kLo = 1`, `kHi = ceil((DAY_MS+1)/DAY_MS) − 1 = 1`,
      one mark. Completed exactly at `DAY_MS`: `upper = DAY_MS`, `kHi = 0`, no
      mark (D9).
   2. **Ghost appearance** (Requirement 8.3). If `fromMs ≤ dueMs < toMs` and
      `doneMs > dueMs`, add 1 to a local `Map<string, number>` under
      `localDate(task.dueAt)`.
4. **Energy** (Requirement 8.2, 11.2). `totalMarks = Σ marks`.
   `soulEnergy = max(MIN_SOUL_ENERGY, state.soulEnergy − GHOST_DECAY_PER_MARK × totalMarks)`.
   Each charged mark is one energy change of −5, clamped before the next one.
   For decrements, `n` successive clamps equal one clamp of the sum (see the
   proof below), so the single expression is exactly the per-change result.
   The upper clamp at 100 can never trigger here.
5. **History** (Requirement 8.3, 8.4). Fold the map into the history with
   `addToDayRecord(history, date, 'newGhosts', count)` for each entry, then
   `applyHistoryLimit`.
6. Return `{ ...state, soulEnergy, history, energyUpdatedAt: now }`
   (Requirement 8.4). `tasks` is passed through by reference; settlement never
   changes tasks.

Cost: O(T) for the scan plus O(H + G log G) for the history merge, where T is
the number of tasks, H the history length (≤ 365) and G the number of distinct
new-ghost dates.

#### Why settlement is idempotent (P4, Requirement 8.5)

After `s1 = settleEnergy(s, n)` with `n` later than `s.energyUpdatedAt`,
`s1.energyUpdatedAt === n`. A second call with the same `n` hits step 2
(`toMs <= fromMs`) and returns `s1` itself. If `n` is not later than
`s.energyUpdatedAt`, or is invalid, both calls return `s`. In every case
`settleEnergy(settleEnergy(s, n), n)` deep-equals `settleEnergy(s, n)`.

#### Why settlement is splittable (P5, Requirement 8.6)

Let `t0 = energyUpdatedAt ≤ t1 ≤ t2` (as moments).

- If `t1 = t0`, the first call returns `s` and the second call is the one-shot
  call.
- If `t0 < t1 < t2`, the ranges `[t0, t1)` and `[t1, t2)` are disjoint and
  their union is `[t0, t2)`. Settlement does not change `tasks`, so both steps
  see the same tasks, and the conditions `doneMs > m_k` and `doneMs > dueMs`
  do not depend on the range. Each mark and each due time therefore falls in
  exactly one step: `marks = marks1 + marks2` per task, and the new-ghost
  counts per date add up the same way. Addition of counts commutes.
- **Energy and clamping.** With `a = 5 × marks1 ≥ 0` and `b = 5 × marks2 ≥ 0`,
  split settlement yields `max(0, max(0, e − a) − b)` and one-shot settlement
  yields `max(0, e − a − b)`. These are equal for all `a, b ≥ 0`: if
  `e − a ≥ 0` the inner `max` is the identity; if `e − a < 0`, the left side
  is `max(0, −b) = 0` and the right side is `max(0, e − a − b) = 0` because
  `e − a − b < 0`. Clamping at 0 composes this way only because every change
  inside settlement is a decrement. If a gain `g > 0` could happen between the
  two steps, split settlement would give `max(0, e − a) + g − b` (clamped)
  while one-shot gives `max(0, e − a + g − b)`, which differ when `e < a`.
  That cannot happen inside `settleEnergy`: gains exist only in
  `completeTask`, and D4 makes `completeTask` settle up to `now` before adding
  any reward, so a gain is always applied at the end of an already-settled
  range.
- **History_Limit.** Write `top(D)` for the 365 most recent dates of a date
  set. A date `x` dropped by the first step's limit has at least 365 more
  recent dates in the history. Merging never removes dates, so those 365
  dates are still present in every later history, and `x` is dropped again by
  every later limit, whether or not the second step adds to `x`. Therefore
  `top(top(D1) ∪ D2) = top(D1 ∪ D2)`, and every date that survives has the
  same summed counts in both orders.
- `energyUpdatedAt` denotes the moment `t2` in both results. If `t1` and `t2`
  denote the same moment but are written differently (for example `Z` and
  `+00:00`), the split result keeps `t1`'s spelling. Requirement 8.6 compares
  `energyUpdatedAt` as a moment, so this case satisfies it. The P5 test
  generates both instants with `formatInstant` and one offset per run, so in
  the test equal moments are also equal strings.

### Algorithm: `addTask(state, input, now)`

1. `now` invalid → same ref.
2. `validateTaskInput(input, now)` non-empty → same ref (Requirement 3.8).
3. `input.id === ''` or an existing task has `id === input.id` → same ref
   (Requirement 3.9).
4. `s1 = settleEnergy(state, now)`.
5. Return `{ ...s1, tasks: [...s1.tasks, { id: input.id, title: normalizeText(input.title), subject: normalizeText(input.subject), dueAt: input.dueAt, createdAt: now, completedAt: null }] }`.

The stored `dueAt` is the caller's string, unchanged; it is already validated.

### Algorithm: `updateTask(state, id, patch, now)`

1. `now` invalid → same ref.
2. Present keys: `title`, `subject`, `dueAt` for which `Object.hasOwn(patch, key)`.
   Other keys are ignored (Requirement 4.1). No present key → same ref
   (Requirement 4.7).
3. No task with this `id` → same ref (4.3). `completedAt !== null` → same ref (4.4, D6).
4. `taskStatus(task, now) === 'haunted'` and `dueAt` is present → same ref,
   whatever its value (4.5, D13).
5. `validateTaskPatch(patch, now)` non-empty → same ref (4.6). For `dueAt`
   this includes `'due-in-past'` (D5).
6. `s1 = settleEnergy(state, now)`; replace the task with a copy where each
   present key gets its normalized value (`normalizeText` for title and
   subject; the string itself for `dueAt`).

A haunted task may still change `title` and `subject`. An active task may be
rescheduled to any `dueAt ≥ now`.

### Algorithm: `deleteTask(state, id, now)`

1. `now` invalid → same ref.
2. No task with this `id` → same ref, no settlement (5.2).
3. `s1 = settleEnergy(state, now)`; return `{ ...s1, tasks: s1.tasks.filter((t) => t.id !== id) }` (5.1, D4).

### Algorithm: `completeTask(state, id, now)`

```mermaid
flowchart TD
  A[completeTask state, id, now] --> V{now valid, task exists,<br/>completedAt null?}
  V -- no --> R[return state, same ref]
  V -- yes --> S[1. s1 = settleEnergy state, now]
  S --> C[2. set task.completedAt = now]
  C --> E[3. onTime = nowMs <= dueMs<br/>energy = applyEnergyChange +10 or +4]
  E --> B0[4. before = findDayRecord s1.history, today]
  B0 --> H[5. history = addToDayRecord today, onTime or late, 1]
  H --> L[6. history = applyHistoryLimit history]
  L --> Q{7. onTime and before.onTime = 0<br/>and before.newGhosts = 0?}
  Q -- no --> OUT[return new state]
  Q -- yes --> K{streak = computeStreak history, today<br/>streak > 0 and streak % 3 = 0?}
  K -- no --> OUT
  K -- yes --> P[energy = applyEnergyChange energy, +5]
  P --> OUT
```

Steps, with `today = localDate(now)` (D2):

1. Settle up to `now` (6.3, D4). Settlement may add `newGhosts` to today's
   record, so the bonus check below reads the history **after** settlement.
2. Replace the task with `{ ...task, completedAt: now }` (6.3).
3. `onTime = nowMs <= dueMs`. `energy = applyEnergyChange(s1.soulEnergy, onTime ? ON_TIME_REWARD : LATE_REWARD)`
   (6.4, 6.5, 11.2).
4. Read today's record from `s1.history` (absent means all counts 0). These
   are the "before" counts.
5. `addToDayRecord(s1.history, today, onTime ? 'onTime' : 'late', 1)`, which
   creates the record with zero counts when it is missing (6.7).
6. Apply the History_Limit (6.7).
7. Bonus (6.6, D7): only if `onTime`, `before.onTime === 0` and
   `before.newGhosts === 0`. Then today has just become a Good_Day. Compute
   `streak = computeStreak(history, today)` on the limited history; if
   `streak > 0 && streak % STREAK_BONUS_INTERVAL === 0`, apply
   `applyEnergyChange(energy, STREAK_BONUS)` as a separate, separately clamped
   change. Because `onTime` and `newGhosts` only go up, this branch runs at
   most once per date.
8. Return `{ ...s1, tasks, history, soulEnergy: energy }`. `energyUpdatedAt`
   is `now` (from step 1) when `now` was later than the previous value.

### Algorithm: `computeStreak(history, today)`

1. `parseLocalDate(today) === null` → 0 (10.5).
2. Build `Map<string, DayRecord>` from `history`.
3. `rec = map.get(today)`.
   - `rec` with `newGhosts > 0` → return 0 (10.3).
   - `rec` that is a Good_Day → `start = today` (10.2).
   - otherwise (no record, or `onTime = 0` and `newGhosts = 0`) →
     `start = previousLocalDate(today)` (10.4).
4. `count = 0; d = start`. While `d !== null`, `map` has `d` and
   `isGoodDay(map.get(d))`: `count += 1; d = previousLocalDate(d)` (10.1).
5. Return `count`.

Calendar-day arithmetic is pure: `previousLocalDate(d) =
formatLocalDate(parseLocalDate(d) − 1)`, using day numbers from
`daysFromCivil`. Month ends, year ends and 29 February follow from the
day-number representation. Each counted day is a distinct date with its own
record, so `count ≤ history.length` (10.6); the loop runs at most
`history.length + 1` times.

### Source_Scan_Test design (`source-scan.test.ts`)

```ts
const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
```

The keys are relative module ids such as `./settlement.ts`; no file-system
path appears in the source. The test:

1. Asserts the key set equals the expected list of production modules plus
   `./test-arbitraries.ts`, so the scan cannot pass vacuously when the glob
   finds nothing, and a new file must be added to the list deliberately.
2. For every scanned file, fails on any of: substring `Date.now(`; regex
   `/\bnew\s+Date\b(?!\s*\(\s*[^\s)])/` (catches `new Date()` and `new Date`
   without parentheses, allows `new Date(x)`); substrings `localStorage`,
   `window`, `document`, `Math.random` (12.2). Matching is case-sensitive.
3. For every production module, every import or re-export specifier
   (`from '...'`, `import '...'`, `import('...')`) starts with `./` and does
   not contain `..` (12.4). For `./test-arbitraries.ts`, `fast-check` is also
   allowed (DD9).
4. For every scanned file, the text matches
   `/^[\t\n\r\x20-\x7E]*$/` (printable ASCII only). This is a mechanical proxy
   for 12.5: it does not prove English, but it rejects non-Latin scripts.

A failure message names the module id and the matched pattern.

## Data Models

### Types (`types.ts`)

```ts
export type TaskId = string

export interface Task {
  readonly id: TaskId
  readonly title: string          // trimmed, 1..80 code points
  readonly subject: string        // trimmed, 0..40 code points; '' = none (DD5)
  readonly dueAt: string          // Valid_Instant
  readonly createdAt: string      // Valid_Instant (the `now` of addTask)
  readonly completedAt: string | null  // Valid_Instant or null
}

export interface DayRecord {
  readonly date: string           // YYYY-MM-DD (Local_Date)
  readonly onTime: number         // non-negative integer
  readonly late: number           // non-negative integer
  readonly newGhosts: number      // non-negative integer (D3)
}

export type DayCountField = 'onTime' | 'late' | 'newGhosts'

export interface AppState {
  readonly schemaVersion: 1
  readonly tasks: readonly Task[]
  readonly history: readonly DayRecord[]   // sorted by date, unique, <= 365
  readonly soulEnergy: number              // integer 0..100
  readonly energyUpdatedAt: string         // Valid_Instant
}

export type TaskStatus = 'active' | 'haunted' | 'done' | 'exorcised'
export type GhostKind = 'wisp' | 'phantom' | 'wraith'

/** Derived only; never stored (Requirement 1.4). */
export interface Ghost {
  readonly taskId: TaskId         // id of the haunted task; look the Task up by id
  readonly kind: GhostKind
  readonly overdueMs: number      // now - dueAt, > 0
}

export interface NewTaskInput {
  readonly id: TaskId
  readonly title: string
  readonly subject?: string       // default '' (DD5)
  readonly dueAt: string
}

export interface TaskPatch {
  readonly title?: string
  readonly subject?: string
  readonly dueAt?: string
}

export type TaskInputError =
  | 'title-empty'
  | 'title-too-long'
  | 'subject-too-long'
  | 'due-invalid'
  | 'due-in-past'
```

These types follow the brief that Requirement 1.1 refers to: the same type
names, field names, field order and field types, including
`Task.subject: string` and `Ghost = { taskId, kind, overdueMs }`.
`DayRecord.newGhosts` is the field added by D3. The only difference from the
brief's type text is the `readonly` modifiers on fields and arrays (DD6).

### Valid_AppState

An AppState is valid when all of the following hold. Every domain function
assumes a valid input state and returns a valid state (P8):

- Own keys are exactly `schemaVersion`, `tasks`, `history`, `soulEnergy`,
  `energyUpdatedAt`; `schemaVersion === 1`.
- Every task has exactly the keys `id`, `title`, `subject`, `dueAt`,
  `createdAt`, `completedAt`, satisfying the comments above; ids are unique
  and non-empty.
- `history` is sorted by `date` ascending, has unique dates, at most 365
  records, and only non-negative integer counts.
- `soulEnergy` is an integer from 0 to 100.
- All values are strings, finite numbers, `null`, arrays or plain objects
  (Requirement 1.3), so `JSON.parse(JSON.stringify(state))` deep-equals the
  state (P6).

### Example serialized state

```json
{
  "schemaVersion": 1,
  "tasks": [
    {
      "id": "t-1",
      "title": "Read chapter 4",
      "subject": "Biology",
      "dueAt": "2025-10-31T18:00:00+08:00",
      "createdAt": "2025-10-29T09:12:00.000+08:00",
      "completedAt": null
    }
  ],
  "history": [{ "date": "2025-10-30", "onTime": 1, "late": 0, "newGhosts": 0 }],
  "soulEnergy": 75,
  "energyUpdatedAt": "2025-11-01T08:00:00.000+08:00"
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Properties 1 to 7 are the invariants P1 to P7 of Requirement 13.1, with the
same numbers. Properties 8 to 15 are supporting properties derived from the
prework analysis. "Reachable state" means a state produced by
`createInitialState` followed by a generated sequence of domain operations
(see Testing Strategy), which is how every Valid_AppState in the app arises.

### Property 1: Soul Energy stays an integer from 0 to 100

*For any* start instant and any sequence of `addTask`, `updateTask`,
`deleteTask`, `completeTask`, `settleEnergy` calls and clock moves (valid and
invalid arguments mixed), every state returned along the way has a
`soulEnergy` that is an integer with `0 ≤ soulEnergy ≤ 100`.

**Validates: Requirements 11.1, 11.2, 13.1**

### Property 2: Ghosts are exactly the not completed, already due tasks

*For any* list of valid tasks and any Valid_Instant `now` (including values
equal to some task's `dueAt`), `deriveGhosts(tasks, now)` equals, element by
element and in order, the list obtained by keeping the tasks with
`completedAt === null` and `parseInstant(dueAt) < parseInstant(now)` and
mapping each to `{ taskId: task.id, kind, overdueMs: nowMs − dueMs }`, where `kind` is
`'wisp'` below 24 h, `'phantom'` from 24 h to below 72 h and `'wraith'` from
72 h. In particular its length equals the number of such tasks, and for every
task `taskStatus(task, now)` matches the oracle classification
(`active` / `haunted` / `done` / `exorcised`).

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 13.1**

### Property 3: A completed task never haunts again

*For any* reachable state, any task in it with `completedAt === null`, any
completion instant `t` and any instant `t' ≥ t`, after
`s1 = completeTask(state, id, t)` the list `deriveGhosts(s1.tasks, t')`
contains no ghost whose `taskId` is `id`.

**Validates: Requirements 6.3, 7.5, 13.1**

### Property 4: Settlement is idempotent

*For any* reachable state `s` and any string `now` (valid, invalid, earlier
or later than `s.energyUpdatedAt`), `settleEnergy(settleEnergy(s, now), now)`
deep-equals `settleEnergy(s, now)`.

**Validates: Requirements 8.1, 8.5, 13.1**

### Property 5: Settlement is splittable

*For any* reachable state `s` and any non-negative durations `a` and `b`, with
`t1 = formatInstant(eMs + a, o)` and `t2 = formatInstant(eMs + a + b, o)`
where `eMs` is the moment of `s.energyUpdatedAt` and `o` is the run's offset,
`split = settleEnergy(settleEnergy(s, t1), t2)` and `once = settleEnergy(s, t2)`
have deep-equal `schemaVersion`, `tasks`, `history` and `soulEnergy`, and
`parseInstant(split.energyUpdatedAt) === parseInstant(once.energyUpdatedAt)`
(compared as moments, not as strings).
Durations include 0, exact multiples of 24 h, values 1 ms either side of a
24-Hour_Mark, and spans of many days, so that marks fall on both sides of the
split and energy reaches 0 in the first step.

**Validates: Requirements 8.2, 8.3, 8.4, 8.6, 9.3, 11.2, 13.1**

### Property 6: Every returned state survives a JSON round trip

*For any* start instant and any operation sequence as in Property 1, every
returned state `s` satisfies `JSON.parse(JSON.stringify(s))` deep-equals `s`
(Vitest `toStrictEqual`, so `undefined`-valued keys, `NaN`, `Infinity` and
non-plain objects all fail).

**Validates: Requirements 1.3, 13.1**

### Property 7: The streak is bounded by the history length

*For any* history of DayRecords with unique dates (sorted, with runs of
consecutive dates and random counts) and any `today` string (a date in the
history, the day after its last date, a random valid date, or an invalid
string), `computeStreak(history, today)` is an integer with
`0 ≤ result ≤ history.length`.

**Validates: Requirements 10.5, 10.6, 13.1**

### Property 8: Every returned state is a Valid_AppState

*For any* start instant and operation sequence as in Property 1, every
returned state has exactly the AppState keys, every task has exactly the Task
keys with trimmed title (1 to 80 code points) and subject (0 to 40 code
points), unique non-empty ids and valid instants, and `history` is sorted by
date with unique dates, at most 365 records and non-negative integer counts.

**Validates: Requirements 1.4, 9.1, 9.2, 9.3**

### Property 9: Closed-form settlement matches a naive model

*For any* reachable state, any list of extra valid tasks merged into it, and
any `now`, `settleEnergy(state, now)` equals a model computed by brute force:
if `now` is invalid or not later than `energyUpdatedAt`, the result is
`state` itself; otherwise the model loops `k = 1, 2, ...` over each task's
24-Hour_Marks inside `[energyUpdatedAt, now)`, counts those with
`completedAt === null` or `completedAt > mark`, subtracts 5 per mark with a
clamp after each subtraction, adds `newGhosts` for each `dueAt` in the range
with `completedAt === null` or `completedAt > dueAt` under
`localDate(dueAt)`, applies the 365-record limit and sets
`energyUpdatedAt = now`.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 11.2**

### Property 10: Completion applies the reward, the day record and the bonus

*For any* reachable state, any task in it with `completedAt === null` and any
valid `now`, `completeTask(state, id, now)` equals the model built from
`s1 = settleEnergy(state, now)`: the task gets `completedAt = now`; energy is
`clamp(s1.soulEnergy + 10)` if `now ≤ dueAt`, else `clamp(s1.soulEnergy + 4)`;
the record for `localDate(now)` (created with zero counts if missing) gains 1
in `onTime` or `late`; the limit is applied; and, if the completion was on
time and the record had `onTime = 0` and `newGhosts = 0` before, a further
`clamp(+5)` is applied exactly when `computeStreak` on the new history is a
positive multiple of 3.

**Validates: Requirements 6.3, 6.4, 6.5, 6.6, 6.7, 11.2**

### Property 11: Rejected calls return the same reference

*For any* reachable state and any generated rejection case, the call returns
its `state` argument itself (`===`). Cases: an invalid `now` for `addTask`,
`updateTask`, `deleteTask`, `completeTask` and `settleEnergy`; `addTask` with
input that `validateTaskInput` rejects, an empty id or a duplicate id;
`updateTask` with an unknown id, a completed task, a haunted task and a patch
containing the key `dueAt` (any value, including a future instant and
`undefined`), any invalid patched field, or no recognised key; `deleteTask`
and `completeTask` with an unknown id; `completeTask` on a completed task.
Also, `deriveGhosts(tasks, invalidNow)` returns `[]`.

**Validates: Requirements 2.3, 2.4, 3.8, 3.9, 4.3, 4.4, 4.5, 4.6, 4.7, 5.2, 6.1, 6.2**

### Property 12: Accepted edits match settle-then-change

*For any* reachable state and valid `now`:
for any valid `NewTaskInput` with a fresh non-empty id (title and subject
padded with random whitespace), `addTask` equals `settleEnergy(state, now)`
with one task appended whose `id` is `input.id`, title and subject are
trimmed, `dueAt` is `input.dueAt`, `createdAt = now` and `completedAt = null`;
for any accepted patch on a not completed task (possibly carrying extra keys
such as `id`, `createdAt` or `completedAt`), `updateTask` equals
`settleEnergy(state, now)` with only that task's present keys replaced by
their trimmed values; and for any existing id, `deleteTask` equals
`settleEnergy(state, now)` with that task removed.

**Validates: Requirements 3.1, 4.1, 4.2, 5.1, 12.3**

### Property 13: Validation matches the field rules

*For any* title, subject (code point strings including astral characters,
whitespace-only and padded strings, and lengths around 40 and 80) and `dueAt`
(valid instants before, at and after `now`, and invalid strings), and any
valid `now`, `validateTaskInput(input, now)` equals the list built in the
fixed order title, subject, due from: `'title-empty'` when the trimmed title
has 0 code points, `'title-too-long'` when it has more than 80,
`'subject-too-long'` when the trimmed subject has more than 40,
`'due-invalid'` when `dueAt` is not a Valid_Instant, and `'due-in-past'`
when it is valid and earlier than `now`. An empty list is returned exactly
when none apply.

**Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**

### Property 14: Instant parsing is exact and spelling-independent

*For any* integer `epochMs` in the generated range and any offsets `o1`, `o2`:
`parseInstant(formatInstant(epochMs, o1)) === epochMs`; any respelling of that
moment (with or without seconds or fraction, `Z` for offset 0, more than three
fraction digits) parses to the same value after truncation to milliseconds;
for strings with zero or three fraction digits the result equals
`Date.parse` of the same string (test-only oracle); taskStatus gives the same
result for `now` spelled with `o1` or `o2`; and every string produced by the
invalid-instant generator parses to `null`.

**Validates: Requirements 2.1, 2.2**

### Property 15: Domain functions never modify their arguments

*For any* reachable state, operation and arguments, calling the operation on
deep-frozen arguments does not throw and leaves the arguments deep-equal to a
`structuredClone` taken before the call.

**Validates: Requirements 12.1**

## Error Handling

The domain never throws for bad arguments to the state-changing functions; it
returns its input instead (D1). Only the two functions without a neutral
result throw (D12).

| Function | Invalid `now` | Other rejected input | Result |
|----------|---------------|----------------------|--------|
| `createInitialState` | throws `RangeError` | none | new initial state |
| `taskStatus` | throws `RangeError` | none | status |
| `deriveGhosts` | returns `[]` | none | ghost list |
| `ghostKind` | n/a | `NaN` or `overdueMs < 24 h` → `'wisp'` | tier |
| `validateTaskInput` / `validateTaskPatch` | skips `'due-in-past'` | none (returns codes) | error codes |
| `settleEnergy` | same ref | `now` not later than `energyUpdatedAt` → same ref | settled state |
| `addTask` | same ref | validation errors, empty or duplicate id → same ref | settled state + task |
| `updateTask` | same ref | no recognised key, unknown id, completed task, haunted task with `dueAt` key, invalid field → same ref | settled state + patched task |
| `deleteTask` | same ref | unknown id → same ref, no settlement | settled state − task |
| `completeTask` | same ref | unknown id, already completed → same ref | settled state + completion |
| `computeStreak` | n/a | invalid `today` → 0 | streak |

The RangeError messages are fixed English strings, for example
`'createInitialState: now is not a valid instant'`. They do not include the
argument value.

**Broken state invariants.** Functions assume a Valid_AppState (requirements
introduction). If a stored instant inside the state is invalid,
`instantToMs` throws `RangeError('Invalid instant in state')` instead of
letting `NaN` flow into energy or history. This is a programming error that
the storage layer (later spec) prevents by validating loaded data.

**Clock moving backwards.** If `now` is earlier than `energyUpdatedAt`,
settlement is a no-op (Requirement 8.1) and the operation still applies its
change. For example, `completeTask` then records `completedAt = now`, which is
earlier than `energyUpdatedAt`. Marks before `energyUpdatedAt` were already
charged and are not charged again, because the next settlement range starts
at `energyUpdatedAt`.

## Testing Strategy

### Tools and configuration

- Vitest (`npm test` = `vitest run`, jsdom environment, already configured)
  and fast-check 4.x. No new dependencies and no config changes.
- `test-arbitraries.ts` exports `NUM_RUNS = 100` and
  `SEQUENCE_NUM_RUNS = 200`. Every `fc.assert` passes
  `{ numRuns: NUM_RUNS }` or, for operation-sequence properties (1, 6, 8, 15),
  `{ numRuns: SEQUENCE_NUM_RUNS }`. The minimum is 100 runs per property.
- Each correctness property is implemented by exactly one `it(...)` with one
  `fc.assert`. Each is preceded by a tag comment:
  `// Feature: domain-core, Property 1: Soul Energy stays an integer from 0 to 100`.
- Property test failures are reproduced with the seed and path that
  fast-check prints; no seed is fixed in the code.

### Shared arbitraries (`test-arbitraries.ts`)

Imports `fast-check`, the public barrel `./index.ts`, and `./calendar.ts` for
`formatLocalDate` and `parseLocalDate` (not in the barrel). Exports (types
from fast-check's `Arbitrary<T>`; no `any`):

```ts
export const NUM_RUNS = 100
export const SEQUENCE_NUM_RUNS = 200
export const RANGE_START_MS = 1_577_836_800_000 // 2020-01-01T00:00:00Z
export const RANGE_END_MS = 2_051_222_400_000   // 2035-01-01T00:00:00Z
export const arbEpochMs: fc.Arbitrary<number>          // integer in [RANGE_START_MS, RANGE_END_MS)
export const arbOffsetMinutes: fc.Arbitrary<number>    // -720, -600, -300, -180, 0, 60, 330, 345, 480, 540, 630, 840
export function arbSpellingOf(epochMs: number): fc.Arbitrary<string>  // respellings of one moment
export const arbInstant: fc.Arbitrary<string>
export const arbInvalidInstant: fc.Arbitrary<string>
export const arbTitle: fc.Arbitrary<string>
export const arbSubject: fc.Arbitrary<string | undefined>
export const arbTask: fc.Arbitrary<Task>                // valid, not necessarily reachable
export const arbHistory: fc.Arbitrary<DayRecord[]>
export function arbTodayFor(history: readonly DayRecord[]): fc.Arbitrary<string>
export type Operation = /* discriminated union, see below */
export const arbScenario: fc.Arbitrary<Scenario>
export function runScenario(scenario: Scenario): ScenarioStep[]
export const arbReachable: fc.Arbitrary<Reachable>      // { state, nowMs, offsetMinutes }
export function appStateViolations(state: AppState): string[]  // [] when valid (Property 8)
export function deepFreeze<T>(value: T): T
```

Generator details:

- **Instants.** `arbSpellingOf(ms)` writes `formatInstant(ms, o)` and then
  optionally drops `.sss` when it is `.000`, drops `:SS` when the seconds and
  millis are zero, writes `Z` instead of `+00:00`, or appends extra fraction
  digits. `arbInstant = arbEpochMs.chain(arbSpellingOf)`.
- **Invalid instants.** Mutations of valid strings: month `00` / `13`; day
  `00`, `32`, `02-30`, `02-29` in a non-leap year; hour `24`; minute or second
  `60`; offset `+24:00` or `+05:60`; missing offset; lower-case `t` or `z`;
  space instead of `T`; `+0800` without colon; empty fraction `.`; non-ASCII
  digits; plus `fc.string()` filtered by `!isValidInstant` as a fallback.
- **Titles and subjects.** `fc.oneof` of `fc.string({ unit: 'binary', maxLength: 90 })`,
  whitespace-only strings (spaces, tabs, `\n`, `\u00A0`, `\u3000`), valid
  strings padded with whitespace, and exact-length strings of 39 to 41 and
  79 to 81 code points built from astral characters such as `\u{1F47B}`.
- **History (P7).** A start day number, then an array of segments
  `{ gapDays: 1..3, length: 0..10 }`; each covered date gets
  `onTime 0..2`, `late 0..2`, `newGhosts` 0 with probability 0.7 else 1..2, so
  long Good_Day runs are common. Dates are formatted with `formatLocalDate`.
  `arbTodayFor(history)` draws `today` from: a date in the history, the day after the last date,
  a random valid date, or an invalid string (`2025-02-30`, `2025-13-01`,
  `20251031`, `''`).
- **Operation sequences (P1, P6, P8, P15 and reachable states).**

  ```ts
  type Operation =
    | { kind: 'advance'; deltaMs: number }
    | { kind: 'add'; idSlot: number; title: string; subject: string | undefined; due: DueChoice }
    | { kind: 'update'; target: number; patch: PatchChoice }
    | { kind: 'delete'; target: number }
    | { kind: 'complete'; target: number }
    | { kind: 'settle' }
    | { kind: 'invalidNow'; op: 'add' | 'update' | 'delete' | 'complete' | 'settle' }
  ```

  A `Scenario` is `{ startMs, offsetMinutes, ops }` with 0 to 40 operations.
  `runScenario` starts with `createInitialState(formatInstant(startMs, o))`
  and keeps a clock. `advance` moves it by a `deltaMs` drawn from 0, 1 ms to
  2 h, exact multiples of 24 h, multiples of 24 h ± 1 ms, up to 10 days, and
  rarely −1 h to −1 ms (clock moving backwards). Other operations use the
  current clock as `now`. `idSlot` 0..7 maps to `t0`..`t7` (duplicates are
  likely) and 8 maps to `''`. `due` is an offset from `now` in
  [−2 days, +6 days] with extra weight on 0 and ±1 ms, or an invalid string.
  `target` selects an existing task by index modulo the task count, or an
  unknown id. `PatchChoice` mixes title / subject / dueAt keys, extra keys and
  invalid values. `runScenario` returns every intermediate
  `{ op, before, after, now }`.
- **Reachable states.** `arbReachable` runs a scenario and returns the final
  state, the clock and the offset.

### Property test files

| Property | Test file | What the generator produces |
|----------|-----------|-----------------------------|
| P1 Energy 0..100 | `tasks.property.test.ts` | `arbScenario`; asserts after every step |
| P2 Ghosts = not completed and due | `status.property.test.ts` | `fc.array(arbTask, { maxLength: 20 })` and a `now` that is either `arbInstant` or a respelling of one task's `dueAt` (7.9), or that task's `dueAt` ± 1 ms, ± 24 h, ± 72 h |
| P3 Completed task never haunts | `status.property.test.ts` | `arbReachable`, a task index, a completion delta ≥ 0 from the clock, and a later delta ≥ 0 up to 30 days |
| P4 Settlement idempotent | `settlement.property.test.ts` | `arbReachable` and a `now` that is earlier, equal (different spelling) or later than `energyUpdatedAt`, or invalid |
| P5 Settlement splittable | `settlement.property.test.ts` | `arbReachable` and durations `a`, `b` from the mark-aware duration generator; both instants written with `formatInstant` and the scenario offset |
| P6 JSON round trip | `tasks.property.test.ts` | `arbScenario`; asserts after every step |
| P7 Streak ≤ history length | `streak.property.test.ts` | `arbHistory.chain((h) => fc.tuple(fc.constant(h), arbTodayFor(h)))` |
| P8 Valid_AppState | `tasks.property.test.ts` | `arbScenario`; `appStateViolations(after)` is `[]` after every step |
| P9 Settlement model | `settlement.property.test.ts` | `arbReachable` plus up to 10 extra `arbTask`s with `dueAt` near `energyUpdatedAt`, and a later `now` up to 30 days ahead or an earlier one |
| P10 Completion model | `tasks.property.test.ts` | `arbReachable` with at least one open task, a delta from the clock (on time, exactly at `dueAt`, late, across midnight in the offset) |
| P11 Rejections keep reference | `tasks.property.test.ts` | `arbReachable` and a rejection case from a `fc.oneof` over all listed cases |
| P12 Accepted edits model | `tasks.property.test.ts` | `arbReachable`, a valid input with fresh id or an accepted patch or an existing id |
| P13 Validation rules | `validation.property.test.ts` | `arbTitle`, `arbSubject`, `dueAt` around `now` or invalid, `arbInstant` as `now` |
| P14 Instant parsing | `instant.property.test.ts` | `arbEpochMs`, two offsets, `arbSpellingOf`, `arbInvalidInstant` |
| P15 Purity | `tasks.property.test.ts` | `arbScenario`; each step runs on `deepFreeze`d copies of its arguments |

### Unit test files

| Test file | Boundaries and cases |
|-----------|----------------------|
| `calendar.test.ts` | `floorDiv` and `ceilDiv` with negative, zero and positive `a` and `b = 7`: `floorDiv` of −8, −7, −1, 0, 6, 7 is −2, −1, −1, 0, 0, 1; `ceilDiv` of −8, −1, 0, 1, 7, 8 is −1, 0, 0, 1, 1, 2 (compared with `===`, because `ceilDiv(-1, 7)` yields `-0`); leap years 1900 (no), 2000 (yes), 2024 (yes), 2100 (no); `daysFromCivil(1970, 1, 1) === 0`; known day numbers for 2000-03-01 and 2024-02-29; `previousLocalDate` across month end, year end and 1 March in leap and non-leap years; `0000-01-01` → `null`; invalid dates. |
| `instant.test.ts` | Accepts `...T18:00+08:00`, `...T10:00:00.000Z`, `-00:00`, `2024-02-29`; rejects `2023-02-29`, `24:00`, `:60`, `+24:00`, lower-case `z`, missing offset, space separator; fraction `.1` → 100 ms and `.123999` → 123 ms; `Z` and `+08:00` spellings of one moment compare equal; `localDate('2025-10-31T23:30:00Z') === '2025-10-31'` (D2); `formatInstant` examples and RangeError for out-of-range years. |
| `validation.test.ts` | Each error code alone: `''`, `'   '` → `title-empty`; 80 code points OK, 81 → `title-too-long` (with astral characters, where UTF-16 length is 160 and 162); subject 40 OK, 41 → `subject-too-long`; invalid `dueAt` → `due-invalid`; `dueAt = now − 1 ms` → `due-in-past`; `dueAt = now` → valid; multiple codes in fixed order; `validateTaskPatch` only checks present keys. |
| `status.test.ts` | `now` exactly at `dueAt` → `active`, no ghost (7.9); 1 ms overdue → `wisp`; 24 h − 1 ms → `wisp`; exactly 24 h → `phantom`; 72 h − 1 ms → `phantom`; exactly 72 h → `wraith`; `completedAt === dueAt` → `done`; 1 ms later → `exorcised`; `taskStatus` RangeError for invalid `now` (D12); `deriveGhosts` returns `[]` for invalid `now`; `ghostKind(NaN) === 'wisp'`. |
| `history.test.ts` | `addToDayRecord` creates a record with zero counts and inserts it in date order; increments an existing record; 365 records + 1 newer date → oldest dropped, 365 kept; 365 records + 1 older date → the new older record dropped; exactly 365 kept unchanged. |
| `settlement.test.ts` | Mark exactly at `energyUpdatedAt` charged (half-open start); mark exactly at `now` not charged (half-open end); completion exactly at a mark avoids that mark (D9); 10 days away with 3 ghosts charged in one call; energy at 3 with one mark → 0; energy 0 stays 0; `newGhosts` filed under `localDate(dueAt)`; a `dueAt` written with `Z` filed under its UTC date, also when the `+08:00` reading would be the next day (D2); invalid `now` and `now ≤ energyUpdatedAt` → same ref. |
| `streak.test.ts` | Good today → counts today (10.2); no record today → starts yesterday (10.4); today `onTime = 0, newGhosts = 0` → starts yesterday; today `newGhosts > 0` → 0 (10.3); gap in dates stops the count; a non-good day stops the count; run across a month end and a year end; invalid `today` → 0 (10.5). |
| `state.test.ts` | `createInitialState` exact object for `+08:00` and `Z` instants (1.2); RangeError for invalid `now` (D12). |
| `tasks.test.ts` | Every invalid-input case of Requirements 2 to 6 as an explicit example returning the same reference: invalid `now` for each operation; each `TaskInputError`; empty and duplicate id; unknown id for update, delete and complete; editing a completed task (D6); empty patch and foreign-key-only patch; **D13**: a haunted task with patch `{ dueAt: <future instant> }`, `{ dueAt: <past instant> }`, `{ dueAt: 'nonsense' }`, `{ dueAt: undefined }` and `{ title: 'x', dueAt: <future> }` all return the same reference, while `{ title: 'x' }` on the same haunted task is accepted; completing an already completed task. Energy: at 100 an on-time completion stays 100, and the bonus on top still gives 100; at 0 a late completion gives 4. Completion exactly at `dueAt` is on time (+10). **Every-third-day bonus**: completing on time on 3 consecutive good days gives +5 on day 3 only, again on day 6, not on days 4 and 5, not when today already has `newGhosts > 0`, and not twice on the same day. A `now` written with `Z` files the completion under its UTC date. `completeTask` with 365 existing records and a new date keeps 365. `deleteTask` result equals `settleEnergy(state, now)` without the task. |
| `source-scan.test.ts` | Source_Scan_Test as designed above (12.2, 12.4, 12.5 proxy, 13.3), including the guard that the scanned key set is the expected list. |

### Mapping to Requirement 13.2

| Requirement 13.2 item | Covered in |
|-----------------------|------------|
| `now` exactly at `dueAt` | `status.test.ts`, `tasks.test.ts` |
| Exactly 24 h and exactly 72 h overdue | `status.test.ts` |
| Energy at 0 and at 100 | `settlement.test.ts`, `tasks.test.ts` |
| 365-record History_Limit | `history.test.ts`, `tasks.test.ts` |
| Bonus on every third Good_Day | `tasks.test.ts` |
| `Z` instant filed under its UTC date (D2) | `instant.test.ts`, `settlement.test.ts`, `tasks.test.ts` |
| Each invalid-input case in Requirements 2 to 6 | `tasks.test.ts`, `status.test.ts`, `state.test.ts`, `validation.test.ts` |

### What is not property-tested

The type exports (1.1) are checked by `tsc -b` in `npm run build`. The scan
checks (12.2, 12.4, 12.5) are static checks run once. The streak walk itself
(10.1, 10.2, 10.4) is example-tested, because an oracle would repeat the same
loop. The delivery requirements (13.4, 13.5) are process checks at delivery
time.

## Notes for review

These choices are not fixed by the requirements and are worth a look:

1. **Types follow the brief.** `Ghost = { taskId, kind, overdueMs }`,
   `Task.subject: string` with `''` for "no subject" (DD5) and the other
   types match the brief exactly. The design adds `readonly` modifiers
   (readonly fields and readonly arrays) as a compile-time guard for
   Requirement 12.1 (DD6). This is the only deviation from the brief's type
   text.
2. **Requirement 12.4 scope (DD9).** Import rules apply to production modules.
   Test files and `test-arbitraries.ts` may import `vitest` / `fast-check`.
   `test-arbitraries.ts` sits in `src/domain/`, is type-checked by
   `npm run build`, and is never bundled.
3. **Scan matching.** Case-sensitive substring matching for `window` and
   `document` is stricter than an identifier match. Domain code must avoid
   these words even inside longer names and comments.
4. **ASCII-only source files** are enforced as a proxy for 12.5.
5. **Fractions are truncated** to milliseconds (DD2), and offsets up to
   `±23:59` and years `0000` to `9999` are accepted.
6. **`formatInstant` writes `+00:00`, not `Z`,** for offset 0, and is exported
   for the state layer clock (DD7).
7. **Requirement 8.6 compares `energyUpdatedAt` as a moment.** Split
   settlement with `t1` and `t2` at the same moment but spelled differently
   keeps `t1`'s spelling, and this case is now covered by Requirement 8.6.
8. **`validateTaskInput` with an invalid `now`** does not report
   `'due-in-past'`; the operations reject the invalid `now` on their own.
