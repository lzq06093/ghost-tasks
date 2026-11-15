# Requirements Document

## Introduction

This spec covers the domain layer of Ghost Tasks in `src/domain/`: the data
model, task operations, derived task status, ghost derivation, Soul Energy
settlement, day history and the streak. Every function is pure. The current
time is always passed in as a parameter named `now`.

Out of scope: UI, the state layer (reducer, Context, clock), storage, and new
dependencies.

Assumption: every `AppState` passed into a domain function is a Valid_AppState.
Checking data read from localStorage is the job of the storage layer and is
not part of this spec.

## Glossary

- **Domain**: the set of TypeScript modules under `src/domain/`.
- **Instant**: an ISO 8601 string with date, time and UTC offset, for example
  `2025-10-31T18:00:00+08:00` or `2025-10-31T10:00:00.000Z`.
- **Valid_Instant**: an Instant that matches
  `YYYY-MM-DDTHH:MM[:SS[.fraction]]` followed by `Z` or `±HH:MM` and names a
  real calendar date and time.
- **now**: the Instant passed in by the caller as the current time.
- **Local_Date**: the `YYYY-MM-DD` date part of an Instant string, exactly as
  written (see D2).
- **Task**, **DayRecord**, **AppState**, **Ghost**, **GhostKind**,
  **TaskStatus**, **TaskId**: the types defined in Requirement 1.
- **Valid_AppState**: an AppState that satisfies Requirements 9, 11 and the
  task field rules of Requirement 3.
- **Ghost**: a Task with `completedAt === null` and `dueAt` before `now`.
- **24-Hour_Mark**: the Instant `dueAt + k × 24 h` for an integer `k ≥ 1`.
  When a ghost passes a mark, the ghost has existed for `k` full 24 hours.
- **Settlement_Window**: the half-open interval `[energyUpdatedAt, now)`.
- **Good_Day**: a DayRecord with `onTime ≥ 1` and `newGhosts = 0`.
- **History_Limit**: the rule in Requirement 9.3 that keeps at most 365
  DayRecords.
- **Code_Point_Length**: the number of Unicode code points in a string.
- **createInitialState**, **addTask**, **updateTask**, **deleteTask**,
  **completeTask**, **taskStatus**, **deriveGhosts**, **ghostKind**,
  **settleEnergy**, **computeStreak**, **validateTaskInput**: the exported
  Domain functions named in the requirements below. The task operations
  `addTask`, `updateTask`, `deleteTask` and `completeTask` all take `now` as
  their last parameter (D4).
- **Source_Scan_Test**: a Vitest test that reads every source file under
  `src/domain/`, except files whose names end in `.test.ts`, and checks it for
  forbidden names (D14).
- **Test_Suite**: all Vitest tests of the Domain, run with `npm test`.
- **Delivery**: the commit that adds the Domain to the repository.

## Decisions (confirmed 2026-11-15)

> **Status:** All decisions D1 to D14 were confirmed in review on 2026-11-15.
>
> Changes made in review:
>
> - **D12 confirmed as proposed.**
> - **D13 added:** a haunted task's `dueAt` cannot be changed. The former
>   Requirement 4.3 (the "same moment skips the due-in-past check" exception)
>   was removed and Requirement 4 was renumbered.
> - **D4 amended:** `deleteTask` now takes `now` and settles energy before
>   removing the task, like the other task operations.
> - **D14 added:** the Source_Scan_Test skips files whose names end in
>   `.test.ts`.
> - **D2 kept:** the state layer is named as responsible for passing instants
>   with the user's local UTC offset, and a unit test for `Z` instants was
>   added to Requirement 13.2.

| ID | Decision | Reason | Affects |
|----|----------|--------|---------|
| D1 | Invalid input to a state-changing function returns the **input state object unchanged** (same reference), with no error thrown. A separate pure function `validateTaskInput` returns a list of error codes for the form to display. | Keeps the given signatures (`→ AppState`). A no-op is safe in a reducer. "Unchanged" is easy to test with `===`. | Req 2, 3, 4, 5, 6 |
| D2 | The Local_Date of an Instant is the date part of its string. The caller must write `now` and `dueAt` with the user's local UTC offset (not `Z`). The state layer (a later spec) is responsible for passing instants written with the user's local UTC offset. | `completeTask` and settlement must file counts under a local date, but the Domain must not work out local dates itself. Reading the date the caller wrote is the only pure option that needs no time zone data. | Req 6, 8, 13 |
| D3 | `DayRecord` gets one extra field: `newGhosts: number` (ghosts that appeared that day). | `computeStreak(history, today)` sees only the history. With only `onTime` and `late` it cannot tell whether a ghost appeared that day, so the Good_Day rule could not be evaluated. | Req 1, 8, 9, 10 |
| D4 | `addTask`, `updateTask`, `completeTask` and `deleteTask` all first settle energy up to `now`, then apply their change. *(Amended in review: `deleteTask` now takes `now`.)* | Without this, an edit to `dueAt`, a completion or a deletion would change decay that was already earned but not yet settled. | Req 2, 3, 4, 5, 6 |
| D5 | `dueAt` must not be earlier than `now` when a task is added, or when an edit changes `dueAt`. | A task created already overdue would skip its ghost-appearance record and its earlier decay. | Req 3, 4 |
| D6 | Completed tasks cannot be edited. There is no "un-complete". | Editing `dueAt` after completion would flip a task between done and exorcised after its energy was already paid out. | Req 4 |
| D7 | The streak bonus is checked inside `completeTask`, at the moment today first becomes a Good_Day. A ghost appearing later that day does not take the bonus back. | A day can only become good through an on-time completion, so this is the only moment the streak can reach a new multiple of 3. Since `newGhosts` only goes up, the moment happens at most once per day, so no extra "bonus given" field is needed. | Req 6 |
| D8 | When counting the streak, today counts if it is a Good_Day. If a ghost appeared today, the streak is 0. Otherwise (no record, or a record that is not yet good) counting starts from yesterday. | The brief says having no record today must not reset the streak. A late completion in the morning should not reset it either, because the day is not over. | Req 10 |
| D9 | A 24-Hour_Mark is charged only if the task was still not completed at that instant. Completing a ghost exactly at a mark avoids that mark's charge. The Settlement_Window is half-open, `[energyUpdatedAt, now)`. | Half-open windows split a period without overlap or gaps, which makes settlement splittable (invariant 5). | Req 8 |
| D10 | Title and subject are stored trimmed. Subject is at most 40 characters after trimming. Length is the Code_Point_Length. | The brief gives no subject limit. Unbounded user input breaks the card layout at 360 px. Code points count an emoji as 1. | Req 3, 4 |
| D11 | History keeps the 365 most recent dates. When a record is added beyond 365, the oldest dates are dropped. | "Keep at most 365 days" is read as at most 365 records. | Req 9 |
| D12 | `createInitialState` and `taskStatus` throw a `RangeError` when `now` is not a Valid_Instant. | These two functions have no input state to hand back and no neutral result. An invalid `now` here is a programming error, since the clock in the state layer only produces valid instants. | Req 2 |
| D13 | `updateTask` on a haunted task (`taskStatus(task, now) === 'haunted'`) may change `title` and `subject` only. A patch that contains the key `dueAt` on a haunted task returns the input state unchanged (same reference), regardless of the `dueAt` value. Active tasks can still be rescheduled under D5. *(Added in review.)* | Otherwise a user could move a ghost's `dueAt` into the future and complete it "on time" for +10 instead of +4, bypassing the exorcism reward and the streak rule. | Req 4 |
| D14 | The Source_Scan_Test skips files whose names end in `.test.ts`, which also covers `*.property.test.ts`. *(Added in review.)* | Tests sit next to the code they test (structure steering), and the scanning test itself contains the forbidden names. | Req 12, 13 |

## Requirements

### Requirement 1: Data model and initial state

**User Story:** As a developer, I want one typed data model for the whole app, so that every layer agrees on the shape of the state.

#### Acceptance Criteria

1. THE Domain SHALL export the types `TaskId`, `Task`, `DayRecord`, `AppState`, `GhostKind`, `Ghost` and `TaskStatus` with the fields given in the brief, plus the field `DayRecord.newGhosts: number` (D3).
2. WHEN `createInitialState(now)` is called with a Valid_Instant, THE createInitialState function SHALL return `{ schemaVersion: 1, tasks: [], history: [], soulEnergy: 70, energyUpdatedAt: now }`.
3. THE Domain SHALL build every AppState only from strings, finite numbers, `null`, arrays and plain objects.
4. THE Domain SHALL store in an AppState only the fields `schemaVersion`, `tasks`, `history`, `soulEnergy` and `energyUpdatedAt`, and in a Task only the fields `id`, `title`, `subject`, `dueAt`, `createdAt` and `completedAt`, so that ghosts and task status exist only as derived values.

### Requirement 2: Instants and "now"

**User Story:** As a developer, I want time values to have one strict format, so that comparisons and day filing are predictable.

#### Acceptance Criteria

1. THE Domain SHALL treat a string as an Instant only when the string is a Valid_Instant.
2. WHEN the Domain compares two Instants, THE Domain SHALL compare the moments the Instants denote, independent of how the strings are written.
3. IF `addTask`, `updateTask`, `deleteTask`, `completeTask` or `settleEnergy` receives a `now` that is not a Valid_Instant, THEN THE called function SHALL return the input state unchanged (same reference) (D1).
4. IF `deriveGhosts` receives a `now` that is not a Valid_Instant, THEN THE deriveGhosts function SHALL return an empty array.
5. IF `createInitialState` or `taskStatus` receives a `now` that is not a Valid_Instant, THEN THE called function SHALL throw a `RangeError` (D12).

### Requirement 3: Add a task

**User Story:** As a student, I want to add a study task with a title, an optional subject and a due time, so that I can track it.

#### Acceptance Criteria

1. WHEN `addTask(state, input, now)` receives valid input, THE addTask function SHALL settle energy up to `now` (D4) and then append a Task with the given `id`, the trimmed `title`, the trimmed `subject`, the given `dueAt`, `createdAt = now` and `completedAt = null`.
2. WHEN the trimmed title has a Code_Point_Length of 0, THE validateTaskInput function SHALL include `'title-empty'` in its result.
3. WHEN the trimmed title has a Code_Point_Length greater than 80, THE validateTaskInput function SHALL include `'title-too-long'` in its result.
4. WHEN the trimmed subject has a Code_Point_Length greater than 40, THE validateTaskInput function SHALL include `'subject-too-long'` in its result (D10).
5. WHEN `dueAt` is not a Valid_Instant, THE validateTaskInput function SHALL include `'due-invalid'` in its result.
6. WHEN `dueAt` is a Valid_Instant earlier than `now`, THE validateTaskInput function SHALL include `'due-in-past'` in its result (D5).
7. WHEN title, subject and `dueAt` satisfy criteria 2 to 6, THE validateTaskInput function SHALL return an empty array.
8. IF `validateTaskInput(input, now)` returns a non-empty array, THEN THE addTask function SHALL return the input state unchanged (D1).
9. IF `input.id` is an empty string or equals the id of an existing Task, THEN THE addTask function SHALL return the input state unchanged (D1).

### Requirement 4: Edit a task

**User Story:** As a student, I want to change a task's title, subject or due time, so that I can fix mistakes or reschedule.

#### Acceptance Criteria

1. THE updateTask function SHALL read only the keys `title`, `subject` and `dueAt` from the patch and ignore every other key.
2. WHEN `updateTask(state, id, patch, now)` targets an existing, not completed Task, the patch is not rejected by criterion 5, and every patched field is valid under Requirement 3, criteria 2 to 6, THE updateTask function SHALL settle energy up to `now` (D4) and then store the trimmed patched values in that Task.
3. IF the id matches no Task, THEN THE updateTask function SHALL return the input state unchanged (D1).
4. IF the targeted Task has a non-null `completedAt`, THEN THE updateTask function SHALL return the input state unchanged (D6).
5. IF `taskStatus(task, now)` of the targeted Task is `'haunted'` and the patch contains the key `dueAt`, THEN THE updateTask function SHALL return the input state unchanged (same reference), regardless of the `dueAt` value (D13).
6. IF any patched field is invalid, THEN THE updateTask function SHALL return the input state unchanged (D1).
7. IF the patch contains none of the keys `title`, `subject` and `dueAt`, THEN THE updateTask function SHALL return the input state unchanged.

### Requirement 5: Delete a task

**User Story:** As a student, I want to delete a task I no longer need, so that my list only shows work I still care about.

#### Acceptance Criteria

1. WHEN `deleteTask(state, id, now)` receives the id of an existing Task, THE deleteTask function SHALL settle energy up to `now` (D4) and return `settleEnergy(state, now)` with that Task removed, so that `soulEnergy`, `energyUpdatedAt` and `history` equal the values in `settleEnergy(state, now)`.
2. IF the id matches no Task, THEN THE deleteTask function SHALL return the input state unchanged (same reference) without settling energy (D1).

### Requirement 6: Complete a task

**User Story:** As a student, I want to mark a task complete, so that I gain Soul Energy and any ghost for that task disappears.

#### Acceptance Criteria

1. IF the id matches no Task, THEN THE completeTask function SHALL return the input state unchanged (D1).
2. IF the targeted Task already has a non-null `completedAt`, THEN THE completeTask function SHALL return the input state unchanged (D1).
3. WHEN `completeTask(state, id, now)` targets an existing, not completed Task, THE completeTask function SHALL settle energy up to `now` (D4) and then set that Task's `completedAt` to `now`.
4. WHEN `now` is not later than the Task's `dueAt`, THE completeTask function SHALL add 10 Soul Energy and add 1 to `onTime` in the DayRecord for the Local_Date of `now`.
5. WHEN `now` is later than the Task's `dueAt`, THE completeTask function SHALL add 4 Soul Energy and add 1 to `late` in the DayRecord for the Local_Date of `now`.
6. WHEN an on-time completion raises today's `onTime` from 0 to 1 while today's `newGhosts` is 0, and `computeStreak(history, today)` on the updated history is a positive multiple of 3, THE completeTask function SHALL add 5 more Soul Energy, where `today` is the Local_Date of `now` (D7).
7. WHEN no DayRecord exists for the Local_Date of `now`, THE completeTask function SHALL create one with `onTime: 0, late: 0, newGhosts: 0` before updating the counts, and then apply the History_Limit.

### Requirement 7: Derived task status and ghosts

**User Story:** As a student, I want overdue tasks to show up as ghosts whose tier matches how late they are, so that I can see at a glance what I have neglected.

#### Acceptance Criteria

1. WHEN a Task has `completedAt === null` and `dueAt` is not before `now`, THE taskStatus function SHALL return `'active'`.
2. WHEN a Task has `completedAt === null` and `dueAt` is before `now`, THE taskStatus function SHALL return `'haunted'`.
3. WHEN a Task has a non-null `completedAt` that is not later than `dueAt`, THE taskStatus function SHALL return `'done'`.
4. WHEN a Task has a non-null `completedAt` that is later than `dueAt`, THE taskStatus function SHALL return `'exorcised'`.
5. WHEN `deriveGhosts(tasks, now)` is called, THE deriveGhosts function SHALL return exactly one Ghost for each Task whose status is `'haunted'`, in the order of `tasks`, with `overdueMs = now − dueAt` in milliseconds.
6. WHEN `overdueMs` is less than 24 h, THE ghostKind function SHALL return `'wisp'`.
7. WHEN `overdueMs` is at least 24 h and less than 72 h, THE ghostKind function SHALL return `'phantom'`.
8. WHEN `overdueMs` is at least 72 h, THE ghostKind function SHALL return `'wraith'`.
9. WHEN `now` equals a Task's `dueAt` exactly, THE taskStatus function SHALL return `'active'` and THE deriveGhosts function SHALL return no Ghost for that Task.

### Requirement 8: Soul Energy settlement

**User Story:** As a student, I want ghosts I leave around to drain Soul Energy steadily, whether the app was open or closed, so that ignoring overdue work has a visible cost.

#### Acceptance Criteria

1. IF `now` is not later than `energyUpdatedAt`, THEN THE settleEnergy function SHALL return the input state unchanged.
2. WHEN `now` is later than `energyUpdatedAt`, THE settleEnergy function SHALL subtract 5 Soul Energy for every Task and every 24-Hour_Mark `m` of that Task where `m` lies in the Settlement_Window and the Task's `completedAt` is `null` or later than `m` (D9).
3. WHEN `now` is later than `energyUpdatedAt`, THE settleEnergy function SHALL add 1 to `newGhosts` in the DayRecord for the Local_Date of `dueAt` for every Task whose `dueAt` lies in the Settlement_Window and whose `completedAt` is `null` or later than `dueAt`, creating the DayRecord when it does not exist.
4. WHEN `now` is later than `energyUpdatedAt`, THE settleEnergy function SHALL set `energyUpdatedAt` to `now` and apply the History_Limit after criteria 2 and 3.
5. WHEN `settleEnergy` is applied twice with the same `now`, THE settleEnergy function SHALL produce a state deep-equal to applying it once.
6. WHEN `settleEnergy` is applied to `t1` and then to `t2`, with `energyUpdatedAt ≤ t1 ≤ t2` compared as moments (Requirement 2.2), THE settleEnergy function SHALL produce a state whose `schemaVersion`, `tasks`, `history` and `soulEnergy` are deep-equal to those of applying it once to `t2`, and whose `energyUpdatedAt` denotes the same moment as the `energyUpdatedAt` of applying it once to `t2`, compared as moments and not as strings.

### Requirement 9: Day history

**User Story:** As a developer, I want a compact, bounded history, so that streaks can be computed and storage stays small.

#### Acceptance Criteria

1. THE Domain SHALL keep `history` sorted by `date` ascending with at most one DayRecord per date.
2. THE Domain SHALL keep `onTime`, `late` and `newGhosts` in every DayRecord as non-negative integers.
3. WHEN an operation would leave more than 365 DayRecords, THE Domain SHALL keep only the 365 DayRecords with the most recent dates (D11).

### Requirement 10: Streak

**User Story:** As a student, I want to see how many good days I have had in a row, so that I keep going.

#### Acceptance Criteria

1. WHEN `computeStreak(history, today)` is called, THE computeStreak function SHALL count consecutive Good_Days going back one calendar day at a time from the starting day, stopping at the first date that has no DayRecord or is not a Good_Day.
2. WHEN today's DayRecord is a Good_Day, THE computeStreak function SHALL use today as the starting day (D8).
3. WHEN today's DayRecord has `newGhosts > 0`, THE computeStreak function SHALL return 0 (D8).
4. WHEN today has no DayRecord, or today's DayRecord has `onTime = 0` and `newGhosts = 0`, THE computeStreak function SHALL use yesterday as the starting day (D8).
5. IF `today` is not a valid `YYYY-MM-DD` calendar date, THEN THE computeStreak function SHALL return 0.
6. THE computeStreak function SHALL return an integer from 0 to `history.length`.

### Requirement 11: Soul Energy bounds

**User Story:** As a student, I want Soul Energy to stay on a fixed 0 to 100 scale, so that the meter and scene brightness always show a meaningful value.

#### Acceptance Criteria

1. THE Domain SHALL keep `soulEnergy` as an integer from 0 to 100 in every AppState it returns.
2. WHEN the Domain applies a single energy change, THE Domain SHALL clamp `soulEnergy` to the range 0 to 100 before applying the next change.

### Requirement 12: Purity and code safety

**User Story:** As a developer, I want the domain layer to be pure and self-contained, so that its rules can be tested with property-based tests and run against a fake clock.

#### Acceptance Criteria

1. THE Domain SHALL return new objects for every change and leave every argument object and array unmodified.
2. IF any file under `src/domain/` whose name does not end in `.test.ts` contains `Date.now(`, `new Date()` with no argument, `localStorage`, `window`, `document` or `Math.random`, THEN THE Source_Scan_Test SHALL fail (D14).
3. THE Domain SHALL take every TaskId from the caller and generate no ids itself.
4. THE Domain SHALL import only from other files under `src/domain/`.
5. THE Domain SHALL contain code, comments and messages written in English only.

### Requirement 13: Tests and delivery

**User Story:** As a developer, I want every domain rule backed by real, passing tests, so that later layers can build on the domain with confidence.

#### Acceptance Criteria

1. THE Test_Suite SHALL contain at least one fast-check property test for each invariant:
   - **P1** After any sequence of operations, `soulEnergy` is an integer from 0 to 100.
   - **P2** The number of ghosts equals the number of Tasks that are not completed and already due.
   - **P3** After a Task is completed, that Task does not appear in the ghost list for any later `now`.
   - **P4** Settlement is idempotent (Requirement 8.5).
   - **P5** Settlement is splittable (Requirement 8.6).
   - **P6** For every AppState returned by the Domain, `JSON.parse(JSON.stringify(state))` deep-equals the state (round trip).
   - **P7** The streak is at most the number of DayRecords in `history`.
2. THE Test_Suite SHALL contain unit tests for: `now` exactly at `dueAt`; exactly 24 h and exactly 72 h overdue; energy at 0 and at 100; the 365-record History_Limit; the bonus on every third Good_Day; an Instant written with `Z` being filed under its UTC date, which is the date part of the string as written (D2); and each invalid-input case in Requirements 2 to 6.
3. THE Test_Suite SHALL include the Source_Scan_Test, which skips files whose names end in `.test.ts` (D14).
4. WHEN the Delivery is reported done, THE Delivery SHALL have passed `npm test`, `npm run build` and `npm run lint`, with the real command output shown.
5. THE Delivery SHALL be one local commit with the message `GT-03: add domain core with property tests`, not pushed.
