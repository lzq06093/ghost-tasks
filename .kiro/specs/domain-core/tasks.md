# Implementation Plan: domain-core

## Overview

This plan builds the pure domain layer in `src/domain/` in TypeScript, following
the file layout, signatures, algorithms and test strategy of `design.md`. Work
goes bottom-up: types, constants and calendar arithmetic, instant parsing,
energy and validation, status and ghosts, history, settlement, streak and
initial state, the task operations, and the property tests that need reachable
states. The barrel `index.ts` and the Source_Scan_Test come next, then one
final verification and the single local commit.

Rules that apply to every task:

- Scope is `src/domain/` only. `src/example.test.ts` is left untouched, because
  the design keeps it. No new dependencies, no config changes, no edits to
  `requirements.md`, `design.md`, `.config.kiro` or steering files.
- Strict TypeScript. No `any`. Relative imports with the `.ts` extension,
  `import type` for type-only imports, no `enum` or `namespace`.
- Production modules never use the `Date` object. `Date.parse` is allowed only
  inside test files, as the oracle in Property 14.
- Every scanned file (production modules and `test-arbitraries.ts`) is
  printable ASCII only and never contains the substrings `window`, `document`,
  `localStorage`, `Math.random`, `Date.now(` or `new Date` without an argument,
  also not inside longer identifiers or comments. The Settlement_Window is
  called the "settlement range" in code, with the names `fromMs` / `toMs`.
- Every test step runs the command named in the task and shows the real
  command output. A test is never reported as passing unless it was run.
- If a property test fails, fix the implementation. Do not weaken the property.
  If the failure suggests the spec itself is wrong, stop and ask the user.
- No task commits, except the last one.

## Tasks

- [x] 1. Types, constants and calendar arithmetic
  - [x] 1.1 Create `src/domain/types.ts` and `src/domain/constants.ts`
    - `types.ts`: `TaskId`, `Task`, `DayRecord`, `DayCountField`, `AppState`, `TaskStatus`, `GhostKind`, `Ghost`, `NewTaskInput`, `TaskPatch`, `TaskInputError`, exactly as in the design's Data Models section, with `readonly` fields and arrays (DD6), `Task.subject: string` (DD5) and `DayRecord.newGhosts` (D3)
    - `constants.ts`: every constant listed under "Exported constants", with the given values
    - Run `npx tsc -p tsconfig.app.json` and show the real output
    - _Requirements: 1.1, 1.3, 1.4_
    - _Properties: none (shape later checked by P6, P8)_

  - [x] 1.2 Implement `src/domain/calendar.ts`
    - Export `floorDiv`, `ceilDiv`, `CivilDate`, `isLeapYear`, `daysInMonth`, `daysFromCivil`, `civilFromDays`, `parseLocalDate`, `isValidLocalDate`, `formatLocalDate`, `previousLocalDate` with the design's signatures; `calendar.ts` imports nothing
    - `floorDiv(a, b) = (a - r) / b` with `r = ((a % b) + b) % b`, and `ceilDiv(a, b) = -floorDiv(-a, b)`, as in the design; these are the only copies in the domain
    - `daysFromCivil` and `civilFromDays` use Hinnant's integer algorithms, with every division done by the exported `floorDiv`
    - `parseLocalDate` uses `/^(\d{4})-(\d{2})-(\d{2})$/` plus month and day range checks; `formatLocalDate` throws `RangeError` for years outside 0..9999; `previousLocalDate('0000-01-01')` and invalid input return `null`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/calendar --passWithNoTests` and show the real output
    - _Requirements: 2.1, 8.2, 10.1, 10.4, 10.5_
    - _Properties: none (used by P5, P7, P9, P14)_

  - [x] 1.3 Write unit tests in `src/domain/calendar.test.ts`
    - `floorDiv` and `ceilDiv` with `b = 7`: `floorDiv` of -8, -7, -1, 0, 6, 7 is -2, -1, -1, 0, 0, 1; `ceilDiv` of -8, -1, 0, 1, 7, 8 is -1, 0, 0, 1, 1, 2; compared with `===`, because `ceilDiv(-1, 7)` yields `-0` (as in the design)
    - Leap years 1900, 2000, 2024, 2100; `daysFromCivil(1970, 1, 1) === 0`; known day numbers for 2000-03-01 and 2024-02-29; `civilFromDays` round trip for those days
    - `previousLocalDate` across a month end, a year end, and 1 March in leap and non-leap years; `0000-01-01` gives `null`; invalid dates (`2025-02-30`, `2025-13-01`, `20251031`, `''`) are rejected by `parseLocalDate` and `isValidLocalDate`
    - Run `npx vitest run src/domain/calendar` and show the real output
    - _Requirements: 2.1, 8.2, 10.1, 10.5_
    - _Properties: none_

- [x] 2. Instant parsing and formatting
  - [x] 2.1 Implement `src/domain/instant.ts`
    - Export `parseInstant`, `isValidInstant`, `instantToMs`, `localDate`, `formatInstant` with the design's signatures; imports only `./calendar.ts` and `./constants.ts`
    - `parseInstant` uses the design's regular expression (no `u` flag), the range checks (no leap second, no `24:00`, offset up to `23:59`, `-00:00` accepted) and the integer epoch conversion, truncating fractions to milliseconds (DD1, DD2)
    - `instantToMs` throws `RangeError('Invalid instant in state')` for an invalid value; `localDate` returns the first 10 characters (D2)
    - `formatInstant` writes `YYYY-MM-DDTHH:MM:SS.sss+HH:MM` (offset 0 as `+00:00`), using `floorDiv` imported from `./calendar.ts`, and throws `RangeError` for non-integer input, an offset outside -1439..1439 or a year outside 0..9999 (DD7)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/instant --passWithNoTests` and show the real output
    - _Requirements: 2.1, 2.2_
    - _Properties: P14_

  - [x] 2.2 Create `src/domain/test-arbitraries.ts` with the instant generators
    - Export `NUM_RUNS = 100`, `SEQUENCE_NUM_RUNS = 200`, `RANGE_START_MS`, `RANGE_END_MS`, `arbEpochMs`, `arbOffsetMinutes`, `arbSpellingOf`, `arbInstant`, `arbInvalidInstant` as described in the design's "Shared arbitraries" section
    - Until task 13.1, import domain values from the individual modules (`./instant.ts`, `./calendar.ts`); task 13.1 switches these imports to the barrel
    - Only `fast-check` and domain modules are imported; no `Date`, no `Math.random`, ASCII only
    - Run `npx tsc -p tsconfig.app.json` and show the real output
    - _Requirements: 13.1_
    - _Properties: P14 (generators)_

  - [x] 2.3 Write unit tests in `src/domain/instant.test.ts`
    - Accepts `...T18:00+08:00`, `...T10:00:00.000Z`, `-00:00`, `2024-02-29`; rejects `2023-02-29`, `24:00`, `:60`, `+24:00`, lower-case `z`, missing offset, space separator
    - Fraction `.1` gives 100 ms and `.123999` gives 123 ms; `Z` and `+08:00` spellings of one moment compare equal
    - `localDate('2025-10-31T23:30:00Z') === '2025-10-31'` (Z instant filed under its UTC date, D2)
    - `formatInstant` examples, including offset 0 written as `+00:00`, and `RangeError` for out-of-range years and non-integer input
    - Run `npx vitest run src/domain/instant` and show the real output
    - _Requirements: 2.1, 2.2, 13.2_
    - _Properties: none_

  - [x] 2.4 Property 14: instant parsing is exact and spelling-independent
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/instant.property.test.ts`, preceded by `// Feature: domain-core, Property 14: Instant parsing is exact and spelling-independent`
    - Generators: `arbEpochMs`, two offsets from `arbOffsetMinutes`, `arbSpellingOf`, `arbInvalidInstant`
    - Checks: `parseInstant(formatInstant(ms, o1)) === ms`; every respelling parses to the same truncated value; `Date.parse` oracle agrees for zero or three fraction digits; every invalid instant parses to `null`. The `taskStatus` spelling check of this property is added in task 4.4's file, since `status.ts` does not exist yet
    - Run `npx vitest run src/domain/instant` and show the real output
    - _Requirements: 2.1, 2.2_
    - _Properties: P14_

- [x] 3. Energy and input validation
  - [x] 3.1 Implement `src/domain/energy.ts`
    - Export `clampEnergy` (clamps to `MIN_SOUL_ENERGY..MAX_SOUL_ENERGY`) and `applyEnergyChange(energy, delta) = clampEnergy(energy + delta)`; imports only `./constants.ts`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain --passWithNoTests` and show the real output
    - _Requirements: 11.1, 11.2_
    - _Properties: none directly (checked by P1, P5, P9, P10)_

  - [x] 3.2 Implement `src/domain/validation.ts`
    - Export `codePointLength`, `normalizeText`, `validateTaskInput`, `validateTaskPatch` with the design's signatures
    - Error codes in the fixed order title, subject, due, using the field rules table: `title-empty`, `title-too-long` (> 80 code points), `subject-too-long` (> 40 code points), `due-invalid`, `due-in-past` (only when both `dueAt` and `now` are valid and `dueAt < now`; `dueAt === now` is valid)
    - `validateTaskPatch` checks only keys present by `Object.hasOwn`; a present `subject: undefined` counts as `''`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/validation --passWithNoTests` and show the real output
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 4.1, 4.6_
    - _Properties: P13_

  - [x] 3.3 Add `arbTitle` and `arbSubject` to `src/domain/test-arbitraries.ts`
    - `fc.oneof` of `fc.string({ unit: 'binary', maxLength: 90 })`, whitespace-only strings (spaces, tabs, `\n`, `\u00A0`, `\u3000`), padded valid strings, and exact-length astral strings of 39 to 41 and 79 to 81 code points (escape sequences only, ASCII source); `arbSubject` may also produce `undefined`
    - Run `npx tsc -p tsconfig.app.json` and show the real output
    - _Requirements: 3.2, 3.3, 3.4, 13.1_
    - _Properties: P13 (generators)_

  - [x] 3.4 Write unit tests in `src/domain/validation.test.ts`
    - `''` and `'   '` give `title-empty`; 80 code points pass and 81 give `title-too-long`, also with astral characters (UTF-16 length 160 and 162)
    - Subject of 40 code points passes, 41 gives `subject-too-long`; invalid `dueAt` gives `due-invalid`; `now - 1 ms` gives `due-in-past`; `dueAt === now` passes
    - Several errors appear in the fixed order; `validateTaskPatch` checks only present keys; invalid `now` skips `due-in-past`
    - Run `npx vitest run src/domain/validation` and show the real output
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 13.2_
    - _Properties: none_

  - [x] 3.5 Property 13: validation matches the field rules
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/validation.property.test.ts`, preceded by `// Feature: domain-core, Property 13: Validation matches the field rules`
    - Generators: `arbTitle`, `arbSubject`, `arbInstant` as `now`, and `dueAt` before, at or after `now` (built with `formatInstant`) or from `arbInvalidInstant`
    - Compare `validateTaskInput` with an oracle list built in the order title, subject, due
    - Run `npx vitest run src/domain/validation` and show the real output
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_
    - _Properties: P13_

- [x] 4. Derived status and ghosts
  - [x] 4.1 Implement `src/domain/status.ts`
    - Export `taskStatus`, `deriveGhosts`, `ghostKind` with the design's signatures; imports `./types.ts`, `./constants.ts`, `./instant.ts`
    - `taskStatus` throws `RangeError('taskStatus: now is not a valid instant')` for an invalid `now` (D12); `deriveGhosts` returns `[]` for an invalid `now`; ghosts are `{ taskId, kind, overdueMs }` in task order
    - `ghostKind` compares against `WRAITH_THRESHOLD_MS` then `PHANTOM_THRESHOLD_MS`, so `NaN` gives `'wisp'`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/status --passWithNoTests` and show the real output
    - _Requirements: 2.4, 2.5, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9_
    - _Properties: P2_

  - [x] 4.2 Add `arbTask` to `src/domain/test-arbitraries.ts`
    - Valid tasks with trimmed titles and subjects within limits, valid instants for `dueAt` and `createdAt`, and `completedAt` either `null` or a valid instant before, at or after `dueAt`
    - Run `npx tsc -p tsconfig.app.json` and show the real output
    - _Requirements: 13.1_
    - _Properties: P2, P9 (generators)_

  - [x] 4.3 Write unit tests in `src/domain/status.test.ts`
    - `now` exactly at `dueAt` gives `active` and no ghost (7.9); 1 ms overdue gives `wisp`; 24 h minus 1 ms gives `wisp`; exactly 24 h gives `phantom`; 72 h minus 1 ms gives `phantom`; exactly 72 h gives `wraith`
    - `completedAt === dueAt` gives `done`; 1 ms later gives `exorcised`
    - `taskStatus` throws `RangeError` for an invalid `now`; `deriveGhosts` returns `[]` for an invalid `now`; `ghostKind(NaN) === 'wisp'`
    - Run `npx vitest run src/domain/status` and show the real output
    - _Requirements: 2.4, 2.5, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 13.2_
    - _Properties: none_

  - [x] 4.4 Property 2: ghosts are exactly the not completed, already due tasks
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/status.property.test.ts`, preceded by `// Feature: domain-core, Property 2: Ghosts are exactly the not completed, already due tasks`
    - Generators: `fc.array(arbTask, { maxLength: 20 })` and a `now` that is `arbInstant`, a respelling of one task's `dueAt`, or that `dueAt` plus or minus 1 ms, 24 h or 72 h
    - Checks `deriveGhosts` element by element against the oracle, and `taskStatus` against the oracle classification for every task
    - Also add, in this file, the `taskStatus` part of Property 14: the same task gives the same status for `now` written with two different offsets (a second `it(...)` tagged `// Feature: domain-core, Property 14: Instant parsing is exact and spelling-independent`)
    - Run `npx vitest run src/domain/status` and show the real output
    - _Requirements: 2.2, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.8, 7.9, 13.1_
    - _Properties: P2, P14_

- [x] 5. Checkpoint: foundation modules
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 6. Day history
  - [x] 6.1 Implement `src/domain/history.ts`
    - Export `emptyDayRecord`, `findDayRecord`, `isGoodDay`, `addToDayRecord`, `applyHistoryLimit` with the design's signatures; imports `./types.ts`, `./constants.ts`
    - `addToDayRecord` returns a new array sorted by date with one record per date, creating a zero record when missing; `applyHistoryLimit` returns `history.slice(-HISTORY_LIMIT)` (a copy)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/history --passWithNoTests` and show the real output
    - _Requirements: 9.1, 9.2, 9.3, 6.7_
    - _Properties: none directly (checked by P5, P8, P9, P10)_

  - [x] 6.2 Write unit tests in `src/domain/history.test.ts`
    - `addToDayRecord` creates a zero record and inserts it in date order; increments an existing record; leaves the input array unchanged
    - 365 records plus 1 newer date: the oldest is dropped and 365 remain; 365 records plus 1 older date: the new older record is dropped; exactly 365 records are kept unchanged
    - `isGoodDay` for `onTime >= 1 && newGhosts === 0` and its negations
    - Run `npx vitest run src/domain/history` and show the real output
    - _Requirements: 9.1, 9.2, 9.3, 13.2_
    - _Properties: none_

- [x] 7. Soul Energy settlement
  - [x] 7.1 Implement `src/domain/settlement.ts`
    - Export only `countChargedMarks` and `settleEnergy` with the design's signatures; imports `./types.ts`, `./constants.ts`, `./calendar.ts` (for `ceilDiv`), `./instant.ts`, `./energy.ts`, `./history.ts`; no own copy of `floorDiv` or `ceilDiv`
    - Follow the design's `settleEnergy` algorithm: same reference for an invalid `now` or `now` not later than `energyUpdatedAt`; O(1) mark count per task with `kLo` / `kHi` over the half-open range with `upper = min(toMs, doneMs)` (D9, DD3); `newGhosts` per `localDate(dueAt)`; energy `max(MIN_SOUL_ENERGY, soulEnergy - GHOST_DECAY_PER_MARK * totalMarks)`; history merge, then History_Limit; `energyUpdatedAt = now`; `tasks` passed through by reference
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/settlement --passWithNoTests` and show the real output
    - _Requirements: 2.3, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.3, 11.1, 11.2_
    - _Properties: P4, P5, P9_

  - [x] 7.2 Write unit tests in `src/domain/settlement.test.ts`
    - Mark exactly at `energyUpdatedAt` is charged; mark exactly at `now` is not charged; completion exactly at a mark avoids that mark (D9)
    - 10 days away with 3 ghosts charged in one call; energy 3 with one mark gives 0; energy 0 stays 0
    - `newGhosts` filed under `localDate(dueAt)`; a `dueAt` written with `Z` filed under its UTC date, also when the `+08:00` reading would be the next day (D2)
    - Invalid `now` and `now <= energyUpdatedAt` return the same reference
    - Run `npx vitest run src/domain/settlement` and show the real output
    - _Requirements: 2.3, 8.1, 8.2, 8.3, 8.4, 11.1, 11.2, 13.2_
    - _Properties: none_

- [x] 8. Streak and initial state
  - [x] 8.1 Implement `src/domain/streak.ts`
    - Export `computeStreak(history, today)`; imports `./types.ts`, `./calendar.ts`, `./history.ts`
    - Follow the design's algorithm: invalid `today` gives 0; today with `newGhosts > 0` gives 0; a good today starts at today; otherwise start at yesterday; walk back with `previousLocalDate` while each date has a Good_Day record (D8)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/streak --passWithNoTests` and show the real output
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_
    - _Properties: P7_

  - [x] 8.2 Implement `src/domain/state.ts`
    - Export `createInitialState(now)` returning `{ schemaVersion: SCHEMA_VERSION, tasks: [], history: [], soulEnergy: INITIAL_SOUL_ENERGY, energyUpdatedAt: now }`; throws `RangeError('createInitialState: now is not a valid instant')` for an invalid `now` (D12)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/state --passWithNoTests` and show the real output
    - _Requirements: 1.2, 2.5_
    - _Properties: none directly (start of every scenario in P1, P6, P8, P15)_

  - [x] 8.3 Add `arbHistory` and `arbTodayFor` to `src/domain/test-arbitraries.ts`
    - `arbHistory`: a start day number and segments `{ gapDays: 1..3, length: 0..10 }`; each date gets `onTime 0..2`, `late 0..2`, `newGhosts` 0 with probability 0.7 else 1..2; dates formatted with `formatLocalDate`
    - `arbTodayFor(history)`: a date in the history, the day after the last date, a random valid date, or one of `2025-02-30`, `2025-13-01`, `20251031`, `''`
    - Run `npx tsc -p tsconfig.app.json` and show the real output
    - _Requirements: 10.5, 10.6, 13.1_
    - _Properties: P7 (generators)_

  - [x] 8.4 Write unit tests in `src/domain/streak.test.ts`
    - Good today counts today (10.2); no record today starts at yesterday (10.4); today with `onTime = 0, newGhosts = 0` starts at yesterday; today with `newGhosts > 0` gives 0 (10.3)
    - A gap in dates stops the count; a non-good day stops the count; a run across a month end and a year end is counted; invalid `today` gives 0 (10.5)
    - Run `npx vitest run src/domain/streak` and show the real output
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 13.2_
    - _Properties: none_

  - [x] 8.5 Write unit tests in `src/domain/state.test.ts`
    - `createInitialState` returns the exact object for a `+08:00` and a `Z` instant (1.2); throws `RangeError` for an invalid `now` (D12)
    - Run `npx vitest run src/domain/state` and show the real output
    - _Requirements: 1.2, 2.5, 13.2_
    - _Properties: none_

  - [x] 8.6 Property 7: the streak is bounded by the history length
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/streak.property.test.ts`, preceded by `// Feature: domain-core, Property 7: The streak is bounded by the history length`
    - Generator: `arbHistory.chain((h) => fc.tuple(fc.constant(h), arbTodayFor(h)))`
    - Checks the result is an integer with `0 <= result <= history.length`
    - Run `npx vitest run src/domain/streak` and show the real output
    - _Requirements: 10.5, 10.6, 13.1_
    - _Properties: P7_

- [x] 9. Checkpoint: history, settlement and streak
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 10. Task operations
  - [x] 10.1 Implement `src/domain/tasks.ts`
    - Export `addTask`, `updateTask`, `deleteTask`, `completeTask` with the design's signatures; imports `./types.ts`, `./constants.ts`, `./instant.ts`, `./energy.ts`, `./history.ts`, `./validation.ts`, `./status.ts`, `./settlement.ts`, `./streak.ts`
    - Each operation checks every input first and returns the same reference on any rejection, and only then settles with `settleEnergy(state, now)` (DD4, D1, D4)
    - `addTask`: invalid `now`, validation errors, empty or duplicate id are rejected; appends the task with trimmed title and subject, the caller's `dueAt`, `createdAt = now`, `completedAt = null`; ids come only from the caller (12.3)
    - `updateTask`: reads only `title`, `subject`, `dueAt` present by `Object.hasOwn`; rejects no recognised key, unknown id, completed task (D6), haunted task with a `dueAt` key of any value (D13), and invalid patched fields including `due-in-past` (D5)
    - `deleteTask`: unknown id returns the same reference without settling; otherwise settles and removes the task
    - `completeTask`: follows the design's 8 steps, including the "before" counts read after settlement, `+10` / `+4`, the day record for `localDate(now)`, the History_Limit, and the separately clamped `+5` bonus only when today has just become a Good_Day and the streak is a positive multiple of 3 (D7)
    - Arguments are never mutated; all results are new objects
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain/tasks --passWithNoTests` and show the real output
    - _Requirements: 2.3, 3.1, 3.8, 3.9, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1, 5.2, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 11.1, 11.2, 12.1, 12.3_
    - _Properties: P1, P3, P6, P8, P10, P11, P12, P15_

  - [x] 10.2 Write unit tests in `src/domain/tasks.test.ts`
    - Every invalid-input case of Requirements 2 to 6 returns the same reference: invalid `now` for each operation; each `TaskInputError` for `addTask`; empty and duplicate id; unknown id for update, delete and complete; editing a completed task (D6); empty patch and a patch with only foreign keys; completing an already completed task
    - D13: a haunted task with patch `{ dueAt: <future> }`, `{ dueAt: <past> }`, `{ dueAt: 'nonsense' }`, `{ dueAt: undefined }` and `{ title: 'x', dueAt: <future> }` returns the same reference, while `{ title: 'x' }` on the same haunted task is accepted
    - Energy: at 100 an on-time completion stays 100, also with the bonus; at 0 a late completion gives 4; completion exactly at `dueAt` is on time (+10)
    - Every-third-day bonus: on-time completions on 3 consecutive good days give +5 on day 3 only, again on day 6, not on days 4 and 5, not when today already has `newGhosts > 0`, and not twice on the same day
    - A `now` written with `Z` files the completion under its UTC date; `completeTask` with 365 records and a new date keeps 365; `deleteTask` equals `settleEnergy(state, now)` without the task
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 2.3, 3.8, 3.9, 4.3, 4.4, 4.5, 4.6, 4.7, 5.1, 5.2, 6.1, 6.2, 6.4, 6.5, 6.6, 6.7, 9.3, 11.1, 13.2_
    - _Properties: none_

  - [x] 10.3 Add scenario generators and helpers to `src/domain/test-arbitraries.ts`
    - Export `Operation`, `Scenario`, `ScenarioStep`, `arbScenario`, `runScenario`, `arbReachable`, `appStateViolations`, `deepFreeze` as described in the design's "Operation sequences" and "Reachable states" bullets
    - `arbScenario`: 0 to 40 operations; `advance` deltas of 0, 1 ms to 2 h, multiples of 24 h, multiples of 24 h plus or minus 1 ms, up to 10 days, and rarely -1 h to -1 ms; `idSlot` 0..7 maps to `t0`..`t7` and 8 to `''`; `due` in [-2 days, +6 days] with extra weight on 0 and plus or minus 1 ms, or an invalid string; `target` by index modulo task count or an unknown id; `PatchChoice` mixing title / subject / dueAt keys, extra keys and invalid values; `invalidNow` for each operation
    - `runScenario` starts from `createInitialState(formatInstant(startMs, offsetMinutes))`, keeps a clock and returns every `{ op, before, after, now }`
    - `appStateViolations` returns `[]` for a Valid_AppState and one message per broken rule otherwise (exact keys, task fields, trimmed lengths, unique non-empty ids, valid instants, sorted unique history of at most 365 records with non-negative integer counts, integer energy 0..100)
    - Run `npx tsc -p tsconfig.app.json` and show the real output
    - _Requirements: 13.1_
    - _Properties: P1, P3, P4, P5, P6, P8, P9, P10, P11, P12, P15 (generators)_

  - [x] 10.4 Property 1: Soul Energy stays an integer from 0 to 100
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }` to `src/domain/tasks.property.test.ts`, preceded by `// Feature: domain-core, Property 1: Soul Energy stays an integer from 0 to 100`
    - Generator: `arbScenario`; asserts after every step of `runScenario`
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 11.1, 11.2, 13.1_
    - _Properties: P1_

  - [x] 10.5 Property 6: every returned state survives a JSON round trip
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }` to `src/domain/tasks.property.test.ts`, preceded by `// Feature: domain-core, Property 6: Every returned state survives a JSON round trip`
    - Generator: `arbScenario`; after every step, `expect(JSON.parse(JSON.stringify(after))).toStrictEqual(after)`
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 1.3, 13.1_
    - _Properties: P6_

  - [x] 10.6 Property 8: every returned state is a Valid_AppState
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }` to `src/domain/tasks.property.test.ts`, preceded by `// Feature: domain-core, Property 8: Every returned state is a Valid_AppState`
    - Generator: `arbScenario`; `appStateViolations(after)` is `[]` after every step
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 1.4, 9.1, 9.2, 9.3_
    - _Properties: P8_

  - [x] 10.7 Property 10: completion applies the reward, the day record and the bonus
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/tasks.property.test.ts`, preceded by `// Feature: domain-core, Property 10: Completion applies the reward, the day record and the bonus`
    - Generator: `arbReachable` with at least one open task, and a delta from the clock that is on time, exactly at `dueAt`, late, or across midnight in the scenario offset
    - Compares `completeTask` with the model built from `settleEnergy(state, now)` as described in the design
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 6.3, 6.4, 6.5, 6.6, 6.7, 11.2_
    - _Properties: P10_

  - [x] 10.8 Property 11: rejected calls return the same reference
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/tasks.property.test.ts`, preceded by `// Feature: domain-core, Property 11: Rejected calls return the same reference`
    - Generator: `arbReachable` and a rejection case from `fc.oneof` over every case listed in the design's Property 11, including a haunted task with any `dueAt` key (D13); also checks `deriveGhosts(tasks, invalidNow)` returns `[]`
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 2.3, 2.4, 3.8, 3.9, 4.3, 4.4, 4.5, 4.6, 4.7, 5.2, 6.1, 6.2_
    - _Properties: P11_

  - [x] 10.9 Property 12: accepted edits match settle-then-change
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/tasks.property.test.ts`, preceded by `// Feature: domain-core, Property 12: Accepted edits match settle-then-change`
    - Generator: `arbReachable` and one of: a valid `NewTaskInput` with a fresh non-empty id and whitespace-padded title and subject; an accepted patch on a not completed task, possibly with extra keys `id`, `createdAt`, `completedAt`; an existing id for `deleteTask`
    - Compares each result with `settleEnergy(state, now)` plus the expected change
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 3.1, 4.1, 4.2, 5.1, 12.3_
    - _Properties: P12_

  - [x] 10.10 Property 15: domain functions never modify their arguments
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }` to `src/domain/tasks.property.test.ts`, preceded by `// Feature: domain-core, Property 15: Domain functions never modify their arguments`
    - Generator: `arbScenario`; each step runs on `deepFreeze`d arguments, must not throw, and leaves the arguments deep-equal to a `structuredClone` taken before the call
    - Run `npx vitest run src/domain/tasks` and show the real output
    - _Requirements: 12.1_
    - _Properties: P15_

- [x] 11. Reachable-state properties for status and settlement
  - [x] 11.1 Property 3: a completed task never haunts again
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/status.property.test.ts`, preceded by `// Feature: domain-core, Property 3: A completed task never haunts again`
    - Generator: `arbReachable`, an open-task index, a completion delta >= 0 from the clock, and a later delta >= 0 up to 30 days
    - Run `npx vitest run src/domain/status` and show the real output
    - _Requirements: 6.3, 7.5, 13.1_
    - _Properties: P3_

  - [x] 11.2 Property 4: settlement is idempotent
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/settlement.property.test.ts`, preceded by `// Feature: domain-core, Property 4: Settlement is idempotent`
    - Generator: `arbReachable` and a `now` that is earlier than, equal to (different spelling) or later than `energyUpdatedAt`, or invalid
    - Run `npx vitest run src/domain/settlement` and show the real output
    - _Requirements: 8.1, 8.5, 13.1_
    - _Properties: P4_

  - [x] 11.3 Property 5: settlement is splittable
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/settlement.property.test.ts`, preceded by `// Feature: domain-core, Property 5: Settlement is splittable`
    - Generator: `arbReachable` and durations `a`, `b` including 0, exact multiples of 24 h, 1 ms either side of a 24-Hour_Mark and spans of many days; `t1` and `t2` written with `formatInstant` and the scenario offset
    - Compares `schemaVersion`, `tasks`, `history` and `soulEnergy` deep-equal, and `energyUpdatedAt` as moments with `parseInstant`
    - Run `npx vitest run src/domain/settlement` and show the real output
    - _Requirements: 8.2, 8.3, 8.4, 8.6, 9.3, 11.2, 13.1_
    - _Properties: P5_

  - [x] 11.4 Property 9: closed-form settlement matches a naive model
    - Add one `it(...)` with one `fc.assert` and `{ numRuns: NUM_RUNS }` to `src/domain/settlement.property.test.ts`, preceded by `// Feature: domain-core, Property 9: Closed-form settlement matches a naive model`
    - Generator: `arbReachable` plus up to 10 extra `arbTask`s with unique ids and `dueAt` near `energyUpdatedAt`, and a `now` up to 30 days later or an earlier one
    - The model loops over each task's 24-Hour_Marks one by one, clamps after each -5, counts `newGhosts` per `localDate(dueAt)`, applies the 365-record limit and sets `energyUpdatedAt = now`; an invalid or not-later `now` must return the same reference
    - Run `npx vitest run src/domain/settlement` and show the real output
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 11.2_
    - _Properties: P9_

- [x] 12. Checkpoint: all domain tests
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 13. Public barrel and Source_Scan_Test
  - [x] 13.1 Create `src/domain/index.ts` and switch `test-arbitraries.ts` to it
    - Write the barrel exactly as in the design's "Public barrel `index.ts`" section
    - Change the domain imports in `test-arbitraries.ts` to `./index.ts`, keeping `./calendar.ts` only for `formatLocalDate` and `parseLocalDate` (as in the design's module table)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain` and show the real output
    - _Requirements: 1.1, 12.4_
    - _Properties: none (all property tests rerun through the barrel)_

  - [x] 13.2 Write the Source_Scan_Test in `src/domain/source-scan.test.ts`
    - Load sources with `import.meta.glob<string>(['./*.ts', '!./*.test.ts'], { query: '?raw', import: 'default', eager: true })` (DD8); no `node:fs` and no file-system paths
    - Assert the key set equals exactly `./calendar.ts`, `./constants.ts`, `./energy.ts`, `./history.ts`, `./index.ts`, `./instant.ts`, `./settlement.ts`, `./state.ts`, `./status.ts`, `./streak.ts`, `./tasks.ts`, `./test-arbitraries.ts`, `./types.ts`, `./validation.ts`
    - For every scanned file, fail on `Date.now(`, `/\bnew\s+Date\b(?!\s*\(\s*[^\s)])/`, `localStorage`, `window`, `document`, `Math.random` (case-sensitive) (12.2, D14)
    - For every production module, every import or re-export specifier starts with `./` and contains no `..`; `./test-arbitraries.ts` may also import `fast-check` (12.4, DD9)
    - Every scanned file matches `/^[\t\n\r\x20-\x7E]*$/` (12.5 proxy)
    - Failure messages name the module id and the matched pattern
    - Run `npx vitest run src/domain/source-scan` and show the real output
    - _Requirements: 12.2, 12.4, 12.5, 13.3_
    - _Properties: none_

- [x] 14. Final verification and commit
  - [x] 14.1 Run the full verification commands
    - Run `npm test`, `npm run build` and `npm run lint` and show the real output of all three
    - If any command fails, fix the cause inside `src/domain/` and rerun all three; report done only when all three pass
    - `npm run dev` starts a long-running server and is not run here; the user can start it manually
    - _Requirements: 13.4_
    - _Properties: P1 to P15 (full suite)_

  - [x] 14.2 Make the single local commit
    - Run `git status` and show the output; confirm `.kiro/steering/tech.md` has the uncommitted steering change and report it if not
    - Stage by name only (no `git add -A`, no `git add .`): every `src/domain/*.ts` file created in this plan (14 modules including `index.ts` and `test-arbitraries.ts`, plus the 16 test files listed in the design), `.kiro/specs/domain-core/.config.kiro`, `.kiro/specs/domain-core/requirements.md`, `.kiro/specs/domain-core/design.md`, `.kiro/specs/domain-core/tasks.md` and `.kiro/steering/tech.md`
    - Run `git commit -m "GT-03: add domain core with property tests"`, then `git log -1 --stat` and `git status`, and show the real output
    - Do not push
    - _Requirements: 13.5_
    - _Properties: none_

## Notes

- No task in this plan is optional. Every property test (P1 to P15) and every
  unit test file in the design's "Unit test files" table is a required task.
- `test-arbitraries.ts` grows across tasks 2.2, 3.3, 4.2, 8.3 and 10.3. It
  imports from individual domain modules until task 13.1 creates the barrel,
  so no task depends on a file that does not exist yet.
- `floorDiv` and `ceilDiv` live only in `calendar.ts` (task 1.2) and are
  tested in `calendar.test.ts` (task 1.3). `instant.ts` and `settlement.ts`
  import them from there; there are no private copies.
- Property 14 is split over two files: the parsing checks in
  `instant.property.test.ts` (task 2.4) and the `taskStatus` spelling check in
  `status.property.test.ts` (task 4.4), because `status.ts` is built later.
- Property tests that need reachable states (P1, P3, P4, P5, P6, P8 to P12,
  P15) come after `tasks.ts`, because `arbReachable` runs real operation
  sequences.
- Parallel tasks in the same wave may see each other's half-finished files
  in `npx tsc`; rerun the type check after the wave if it fails for that
  reason.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2"] },
    { "id": 1, "tasks": ["1.3", "2.1", "3.1", "6.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "4.1", "6.2", "7.1", "8.1", "8.2"] },
    { "id": 3, "tasks": ["2.4", "3.3", "3.4", "4.3", "7.2", "8.4", "8.5", "10.1"] },
    { "id": 4, "tasks": ["3.5", "4.2", "10.2"] },
    { "id": 5, "tasks": ["4.4", "8.3"] },
    { "id": 6, "tasks": ["8.6", "10.3"] },
    { "id": 7, "tasks": ["10.4", "11.1", "11.2"] },
    { "id": 8, "tasks": ["10.5", "11.3"] },
    { "id": 9, "tasks": ["10.6", "11.4"] },
    { "id": 10, "tasks": ["10.7"] },
    { "id": 11, "tasks": ["10.8"] },
    { "id": 12, "tasks": ["10.9"] },
    { "id": 13, "tasks": ["10.10"] },
    { "id": 14, "tasks": ["13.1"] },
    { "id": 15, "tasks": ["13.2"] },
    { "id": 16, "tasks": ["14.1"] },
    { "id": 17, "tasks": ["14.2"] }
  ]
}
```
