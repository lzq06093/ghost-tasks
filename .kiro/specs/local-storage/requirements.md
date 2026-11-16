# Requirements Document

## Introduction

This spec (backlog item GT-04) covers the storage layer of Ghost Tasks in
`src/storage/`: reading the AppState from localStorage, validating it,
backing up stored data that cannot be used, and writing the AppState back.
It also covers one documentation fix in `.kiro/steering/structure.md`
(Requirement 1), which was already committed separately in `dfc0671`.

In scope:

- `src/storage/` with its public entry point `src/storage/index.ts`.
- The import-rule fix in `.kiro/steering/structure.md` (already committed in
  `dfc0671`; checked, not changed, by this item).
- New exports of existing helpers in `src/domain/index.ts` (Requirement 10).

Out of scope: UI, the state layer (reducer, Context, clock), settling energy
after a load (done by the state layer in GT-05), any change to the behavior of
files in `src/domain/`, and new dependencies.

The domain layer built in GT-03 (spec `.kiro/specs/domain-core/`, commit
`6695c00`) is used through `src/domain/index.ts` only.

Process constraints for the later phases (from the brief): every checkpoint
in the task list runs in dependency order before the commit, and the task list
has no optional tasks.

## Glossary

- **Storage_Module**: the set of TypeScript files under `src/storage/`.
- **Storage_Index**: `src/storage/index.ts`, the only entry point of the
  Storage_Module for other layers.
- **Domain_Barrel**: `src/domain/index.ts`, the only entry point of the domain
  layer for the Storage_Module.
- **AppState**, **Task**, **DayRecord**: the domain types exported by the
  Domain_Barrel.
- **Valid_Instant**: as defined in the domain-core spec; checked with
  `isValidInstant` from the Domain_Barrel.
- **Valid_Date**: a string accepted by `isValidLocalDate` from the
  Domain_Barrel (a real `YYYY-MM-DD` calendar date).
- **Code_Point_Length**: the number of Unicode code points in a string, as
  returned by `codePointLength` (Requirement 10).
- **now**: the Instant passed to `load` by the caller.
- **Initial_State**: the value of `createInitialState(now)` from the
  Domain_Barrel.
- **StorageLike**: the interface
  `{ getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }`.
- **Storage**: the StorageLike value that `load` or `save` works with: the
  argument when one is given, otherwise the result of `browserStorage()`.
- **Fake_Storage**: an in-memory StorageLike used by tests, which can be told
  to throw on chosen calls.
- **STORAGE_KEY**: the constant `'ghost-tasks:v1'`.
- **BACKUP_KEY_PREFIX**: the constant `'ghost-tasks:corrupt:'`.
- **Stored_Text**: the string returned by `getItem(STORAGE_KEY)` during a call
  to `load`.
- **Base_Backup_Key**: `BACKUP_KEY_PREFIX + now`, with `now` exactly as written
  (D8).
- **Backup_Candidates**: the keys Base_Backup_Key, Base_Backup_Key + `#2`,
  Base_Backup_Key + `#3`, up to Base_Backup_Key + `#100`, in that order (D1).
- **Free_Key**: a key for which `getItem` returns `null`.
- **Backup_Key**: the first Backup_Candidate that is a Free_Key.
- **Plain_Object**: a value with `typeof value === 'object'`, not `null`, not an
  array, and whose prototype is exactly `Object.prototype` (D11).
- **Exact_Keys**: a Plain_Object has Exact_Keys K when the set of its own
  enumerable string keys (`Object.keys`) equals K. An own key `"__proto__"`
  counts as an unknown key (D11).
- **Validator**: the exported pure function
  `validateStoredState(value: unknown): StoredStateCheck`, with
  `type StoredStateCheck = { ok: true; state: AppState } | { ok: false; problems: string[] }` (D6).
- **Accepted_Value**: a value for which the Validator returns `ok: true`.
- **Unsupported_Version_Value**: a Plain_Object with an own property
  `schemaVersion` whose type is `number` and whose value is not `1` (D3).
- **Quota_Error**: a thrown value that is an object whose `name` is
  `'QuotaExceededError'` or `'NS_ERROR_DOM_QUOTA_REACHED'`, or whose `code` is
  `22` or `1014` (D5).
- **Storage_Scan_Test**: a Vitest test that reads the files under
  `src/storage/` as text and checks their imports and forbidden names (D13).
- **appStateViolations**: the existing test helper in
  `src/domain/test-arbitraries.ts`. It returns `[]` for a Valid_AppState and one
  message per broken rule otherwise.
- **arbReachable**, **arbScenario**: the existing fast-check arbitraries in
  `src/domain/test-arbitraries.ts` that produce AppStates reachable through
  domain operations.
- **Test_Suite**: all Vitest tests of the repository, run with `npm test`.
- **Delivery**: the local commit that adds the Storage_Module.

## Decisions (confirmed 2026-11-16)

D1 to D13 were proposed as Q1 to Q13 and confirmed by the user on 2026-11-16.
D9 records a known, accepted difference between the Validator and
appStateViolations. Each criterion that depends on a decision is marked with
its ID.

| ID | Decision | Reason | Affects |
|----|----------|--------|---------|
| D1 | The search for a free backup key tries at most 100 Backup_Candidates (the base key, then `#2` to `#100`). A key is taken when `getItem` returns anything other than `null`. If a probing `getItem` throws, or all 100 candidates are taken, `load` treats it like a failed backup write: no `setItem`, STORAGE_KEY untouched, `backupKey: null`, `safeToSave: false`. | The brief does not bound the `#n` search. A Fake_Storage that reports every key as taken would loop forever. A collision needs two loads with the same `now` spelling, so 100 is far beyond normal use. A failed probe gives no safe key to write to, so the only copy must be kept. | Req 6.2, 6.6 |
| D2 | If `removeItem(STORAGE_KEY)` throws after the backup write succeeded, `load` returns `'recovered'` with the written `backupKey`, Initial_State and `safeToSave: true`. | The text now exists under the Backup_Key, so saving over STORAGE_KEY loses nothing. If the caller never saves, the next load backs up the same text again under a new key: a duplicate, not a loss. | Req 6.7 |
| D3 | `'unsupported-version'` applies exactly to an Unsupported_Version_Value: any JSON number other than 1, including `0`, `-1`, `1.5` and `1e400` (which parses to `Infinity`). Other fields are not inspected. A string such as `"2"`, a missing `schemaVersion`, and a `schemaVersion: 1` value with any broken field are `'corrupt'`. `1.0` parses to `1` and is version 1. | Restates brief rules 5 and 6 for the edge cases, so the tests have one reading. | Req 5.6, 5.7 |
| D4 | `browserStorage()` reads `window.localStorage` inside a `try` on every call. It returns `null` when `window` is not defined, when reading `window.localStorage` throws (for example a `SecurityError`), or when the value is `null` or `undefined`. It does not make a test write and keeps no state between calls. A storage argument that is explicitly `undefined` is treated the same as an omitted one. | A test write can itself fail on quota and is not needed: `load` and `save` already turn every throwing call into a result. No cached state keeps calls independent and testable. JavaScript default parameters treat `undefined` and an omitted argument the same. | Req 2.4, 3 |
| D5 | A Quota_Error is recognised by duck typing on the thrown value's `name` (`'QuotaExceededError'`, legacy Firefox `'NS_ERROR_DOM_QUOTA_REACHED'`) or `code` (`22`, legacy Firefox `1014`). The check does not reference `window` or `DOMException`. If reading `name` or `code` throws, or the thrown value is not an object (for example a string or `null`), the result is `'write-failed'`. | Browsers report a full storage with different names and codes. Duck typing lets tests use plain fake errors and keeps `window` inside `browserStorage` only. | Req 7.4, 7.5 |
| D6 | The Validator is `validateStoredState(value: unknown): StoredStateCheck`, where `StoredStateCheck = { ok: true; state: AppState } \| { ok: false; problems: string[] }`. On rejection, `problems` has at least one English message naming the path of each broken rule found (for example `tasks[2].dueAt`). Messages contain no stored title or subject text. On acceptance, `state` is the input value itself. | A result object gives the caller the typed state without a cast, and the messages help debugging and tests. Leaving user text out of messages keeps it out of any log. | Req 2.3, 4 |
| D7 | The Validator returns a result for every input. It reads only the fixed paths of the AppState shape and never recurses into values of unknown depth. Any exception raised while reading the input (for example from a Proxy or a throwing getter) counts as a broken rule. Any exception from `JSON.parse`, including a `RangeError` on very deep input, makes the Stored_Text `'corrupt'`. | The brief requires no throws for deeply nested values. A fixed-depth walk cannot overflow the stack. Proxies and getters cannot come from `JSON.parse`, but `save` receives any AppState and must never throw. | Req 4.11, 4.12, 5.7 |
| D8 | The Base_Backup_Key uses `now` exactly as written. Two spellings of the same moment (for example `Z` and `+00:00`) give different keys. | Matches brief rule 7 (`BACKUP_KEY_PREFIX + now`). No normalisation is needed, because D1 handles collisions. | Req 6.1 |
| D9 | **Known disagreement for S2.** The brief requires DayRecord counts to be non-negative *safe* integers. appStateViolations, and the domain-core Valid_AppState (Requirement 9.2), require only non-negative integers. Both sides disagree on every count above `Number.MAX_SAFE_INTEGER`, for example `9007199254740993` (which `JSON.parse` reads as 2^53) or `1e300`: the Validator rejects these and appStateViolations accepts them. Decision: keep both sides as they are. S2 asserts agreement on every input outside this class, and one unit test records the difference (Validator rejects, appStateViolations accepts). Alternatives offered and not chosen: drop "safe" from the Validator, or allow an edit to appStateViolations. | The brief forbids weakening either side to make them agree, and asks for any difference to be reported. Unsafe counts cannot be reached through domain operations, so the stricter storage rule rejects nothing a user can create. | Req 4.8, 12.2, 11.12 |
| D10 | Neither the Validator nor appStateViolations checks cross-field time order (`createdAt ≤ dueAt`, `completedAt ≥ createdAt`, `energyUpdatedAt` against task times) or a limit on the number of tasks. Decision: the Validator does not add these rules. | arbScenario moves the clock backwards by up to 1 h, so reachable states can have `dueAt < createdAt` (an edit after the clock moved back) or `completedAt < createdAt`. Adding the rules would reject reachable states and break S1. The domain-core Valid_AppState does not define them either. | Req 4 |
| D11 | Plain_Object means prototype exactly `Object.prototype`, so `Object.create(null)` objects and class instances are rejected. Keys are compared with `Object.keys`. An own `"__proto__"` key, which `JSON.parse` creates, counts as an unknown key. History order is checked by comparing the date strings, which equals calendar order for Valid_Dates. | Matches appStateViolations (`isPlainObject`, `Object.keys`, string `<`), so S2 does not disagree on these points. | Req 4.3, 4.5, 4.8 |
| D12 | If `getItem(STORAGE_KEY)` returns a value that is neither a string nor `null`, `load` returns `'unavailable'` and writes nothing. | Only a broken StorageLike can do this. Treating the value as Stored_Text would back up a non-string. | Req 5.3 |
| D13 | A Storage_Scan_Test, built like the domain Source_Scan_Test (`import.meta.glob` with `?raw`, so no file-system path), enforces the import rules of Requirement 9. It also checks that only the file that defines `browserStorage` contains `localStorage` or `window`, and that no non-test storage file contains `document`, `Date.now(`, `new Date` without an argument, or `Math.random`. | Requirement 9 needs a check that fails when the rule is broken. `load` gets `now` as a parameter, so storage code has no reason to read the clock. | Req 9.3 to 9.5 |
| D14 | (Decided by Kiro during design, 2026-11-16; developer reviews at the end.) After the first Validator check, `save` computes the text `JSON.stringify(state)`, parses that text with `JSON.parse` and runs the Validator on the parsed value. If `JSON.stringify` throws or returns a value that is not a string, `JSON.parse` throws, or the Validator rejects the parsed value, `save` writes nothing and returns `{ ok: false, reason: 'invalid-state' }`. Otherwise `save` writes exactly that text. | The brief says `save` must never write data that `load` would reject. Values that exist only in memory (an own `toJSON`, getters that return different values on each read, Proxies) can pass the first check and still serialise to text that `load` rejects. Checking the parsed text checks what `load` will actually read. | Req 7.3, 7.5, 7.9, 8.1 |

Notes, no decision needed:

- appStateViolations throws a `TypeError` when a history element at index 1 or
  later follows a `null` element (for example `"history": [null, {...}]`). S2
  counts the throw as a rejection, as the brief allows. The Validator also
  rejects these inputs, so the throw causes no disagreement.
- The only helper the Validator needs that the Domain_Barrel does not export
  yet is `codePointLength` (in `src/domain/validation.ts`). The constants,
  `isValidInstant`, `isValidLocalDate` and `createInitialState` are already
  exported.
- The steering rule "src/ui/ may import src/state/" keeps your wording. It
  names the directory, not `src/state/index.ts`.

## Requirements

### Requirement 1: Import rules in the architecture steering

**User Story:** As a developer, I want the layer import rules written out explicitly, so that no reading of the steering lets the domain import storage.

#### Acceptance Criteria

1. THE file `.kiro/steering/structure.md` SHALL contain, under the heading `## Four layers`, these import rules:
   - src/domain/ imports nothing outside src/domain/.
   - src/storage/ imports the domain only through src/domain/index.ts.
   - src/state/ may import src/domain/index.ts and src/storage/index.ts.
   - src/ui/ may import src/state/ and src/domain/index.ts.
   - Test files may also import src/domain/test-arbitraries.ts.
2. THE file `.kiro/steering/structure.md` SHALL contain the import rules of criterion 1 in place of the sentence "Layer may only import from layers below it.", which no longer appears in the file.
3. THE file `.kiro/steering/structure.md` SHALL keep every line outside the replaced sentence unchanged.

Note: this change was committed separately in `dfc0671` ("Add roadmap steering
and explicit import rules"). The criteria above still hold and are checked
against the current file, but the Delivery commit does not include
`.kiro/steering/structure.md`.

### Requirement 2: Public API

**User Story:** As a developer of the state layer, I want one small, typed storage entry point, so that I can load and save the AppState without knowing how storage works.

#### Acceptance Criteria

1. THE Storage_Index SHALL export `STORAGE_KEY` with the value `'ghost-tasks:v1'` and `BACKUP_KEY_PREFIX` with the value `'ghost-tasks:corrupt:'`.
2. THE Storage_Index SHALL export the types `StorageLike`, `LoadResult` and `SaveResult` exactly as given in the brief:
   - `LoadResult` = `{ kind: 'loaded'; state: AppState; safeToSave: true }` | `{ kind: 'empty'; state: AppState; safeToSave: true }` | `{ kind: 'recovered'; reason: 'corrupt' | 'unsupported-version'; backupKey: string | null; state: AppState; safeToSave: boolean }` | `{ kind: 'unavailable'; state: AppState; safeToSave: false }`.
   - `SaveResult` = `{ ok: true }` | `{ ok: false; reason: 'unavailable' | 'quota-exceeded' | 'invalid-state' | 'write-failed' }`.
3. THE Storage_Index SHALL export the functions `load(now: string, storage?: StorageLike | null): LoadResult`, `save(state: AppState, storage?: StorageLike | null): SaveResult`, `browserStorage(): StorageLike | null` and the Validator `validateStoredState`, together with the type `StoredStateCheck` (D6).
4. WHEN the storage argument of `load` or `save` is omitted or `undefined`, THE called function SHALL use the result of `browserStorage()` as Storage (D4).
5. WHEN the storage argument of `load` or `save` is `null`, THE called function SHALL treat storage as unavailable.

### Requirement 3: Browser storage access

**User Story:** As a developer, I want exactly one place that touches the browser's localStorage, so that all other storage code can be tested with a Fake_Storage.

#### Acceptance Criteria

1. WHEN `window.localStorage` can be read and is neither `null` nor `undefined`, THE browserStorage function SHALL return that object.
2. IF `window` is not defined, reading `window.localStorage` throws, or `window.localStorage` is `null` or `undefined`, THEN THE browserStorage function SHALL return `null` without throwing (D4).
3. THE browserStorage function SHALL read `window.localStorage` on every call and keep no value between calls (D4).
4. THE browserStorage function SHALL return its result without calling `getItem`, `setItem` or `removeItem` (D4).

### Requirement 4: Validator for stored data

**User Story:** As a student, I want the app to accept only stored data that follows every data rule, so that a damaged save can never break the app.

#### Acceptance Criteria

1. WHEN `value` satisfies every rule in criteria 3 to 10, THE Validator SHALL return `{ ok: true, state: value }`, where `state` is the input value itself (D6).
2. IF `value` breaks any rule in criteria 3 to 10, THEN THE Validator SHALL return `{ ok: false, problems }`, where `problems` holds at least one English message, one message per broken rule found, each naming the path of the broken rule and containing no stored title or subject text (D6).
3. THE Validator SHALL require `value` to be a Plain_Object with the Exact_Keys `schemaVersion`, `tasks`, `history`, `soulEnergy` and `energyUpdatedAt` (D11).
4. THE Validator SHALL require `schemaVersion` to be strictly equal to `1` (`SCHEMA_VERSION`).
5. THE Validator SHALL require `tasks` to be an array in which every element is a Plain_Object with the Exact_Keys `id`, `title`, `subject`, `dueAt`, `createdAt` and `completedAt`, every `id` is a non-empty string, and no two elements have the same `id` (D11).
6. THE Validator SHALL require every task `title` to be a string equal to its own `trim()` result with a Code_Point_Length from 1 to `TITLE_MAX_LENGTH`, and every task `subject` to be a string equal to its own `trim()` result with a Code_Point_Length from 0 to `SUBJECT_MAX_LENGTH`.
7. THE Validator SHALL require every task `dueAt` and `createdAt` to be a Valid_Instant, and every task `completedAt` to be `null` or a Valid_Instant.
8. THE Validator SHALL require `history` to be an array of at most `HISTORY_LIMIT` elements in which every element is a Plain_Object with the Exact_Keys `date`, `onTime`, `late` and `newGhosts`, every `date` is a Valid_Date that compares greater, as a string, than the `date` of the element before it, and every `onTime`, `late` and `newGhosts` is a number for which `Number.isSafeInteger` is true and which is at least 0 (D9, D11).
9. THE Validator SHALL require `soulEnergy` to be an integer from `MIN_SOUL_ENERGY` (0) to `MAX_SOUL_ENERGY` (100).
10. THE Validator SHALL require `energyUpdatedAt` to be a Valid_Instant.
11. THE Validator SHALL return a StoredStateCheck without throwing for every input, including `null`, `undefined`, numbers, strings, arrays, objects with an own `"__proto__"` key, deeply nested values, Proxies and objects whose getters throw, and SHALL count any exception raised while reading the input as a broken rule (D7).
12. THE Validator SHALL read only the fixed property paths of the AppState shape (top-level fields, `tasks[i]` and its fields, `history[j]` and its fields) and SHALL leave values below those paths unread (D7).
13. THE Validator SHALL take `SCHEMA_VERSION`, `TITLE_MAX_LENGTH`, `SUBJECT_MAX_LENGTH`, `HISTORY_LIMIT`, `MIN_SOUL_ENERGY`, `MAX_SOUL_ENERGY`, `isValidInstant`, `isValidLocalDate` and `codePointLength` from the Domain_Barrel, so that the Storage_Module holds no second copy of their rules.
14. THE Validator SHALL leave its input unmodified.

### Requirement 5: Load and classify stored data

**User Story:** As a student, I want my saved tasks to come back when I reopen the app, so that I do not lose my study plan.

#### Acceptance Criteria

1. IF `now` is not a Valid_Instant, THEN THE load function SHALL throw a `RangeError` before calling any Storage method.
2. IF Storage is `null`, or `getItem(STORAGE_KEY)` throws, THEN THE load function SHALL return `{ kind: 'unavailable', state: Initial_State, safeToSave: false }` without calling `setItem` or `removeItem`.
3. IF `getItem(STORAGE_KEY)` returns a value that is neither a string nor `null`, THEN THE load function SHALL return `{ kind: 'unavailable', state: Initial_State, safeToSave: false }` without calling `setItem` or `removeItem` (D12).
4. WHEN `getItem(STORAGE_KEY)` returns `null`, THE load function SHALL return `{ kind: 'empty', state: Initial_State, safeToSave: true }` without calling `setItem` or `removeItem`.
5. WHEN the Stored_Text parses with `JSON.parse` to an Accepted_Value, THE load function SHALL return `{ kind: 'loaded', state, safeToSave: true }` with the parsed value as `state`, unchanged and with energy not settled, without calling `setItem` or `removeItem`.
6. WHEN the Stored_Text parses with `JSON.parse` to an Unsupported_Version_Value, THE load function SHALL recover the Stored_Text under Requirement 6 with reason `'unsupported-version'` (D3).
7. WHEN the Stored_Text is neither handled by criterion 5 nor by criterion 6, including when `JSON.parse` throws any exception and when `schemaVersion` is `1` but another rule of Requirement 4 is broken, THE load function SHALL recover the Stored_Text under Requirement 6 with reason `'corrupt'` (D3, D7).
8. THE load function SHALL return a LoadResult without throwing for every Stored_Text and every Storage behavior, including Storage methods that throw any value, except in the case of criterion 1.

### Requirement 6: Back up data that cannot be loaded

**User Story:** As a student, I want unreadable save data kept in a backup instead of erased, so that nothing I typed is silently lost.

#### Acceptance Criteria

1. WHEN the load function recovers a Stored_Text, THE load function SHALL use `BACKUP_KEY_PREFIX + now`, with `now` exactly as passed in, as the Base_Backup_Key (D8).
2. WHEN the load function recovers a Stored_Text, THE load function SHALL call `getItem` on the Backup_Candidates in order and stop at the first Free_Key, which becomes the Backup_Key (D1).
3. WHEN a Backup_Key is found, THE load function SHALL call `setItem(Backup_Key, Stored_Text)` with the Stored_Text unchanged.
4. WHEN `setItem(Backup_Key, Stored_Text)` returns without throwing, THE load function SHALL call `removeItem(STORAGE_KEY)` and return `{ kind: 'recovered', reason, backupKey: Backup_Key, state: Initial_State, safeToSave: true }`.
5. IF `setItem(Backup_Key, Stored_Text)` throws, THEN THE load function SHALL leave STORAGE_KEY untouched by calling no `removeItem`, and return `{ kind: 'recovered', reason, backupKey: null, state: Initial_State, safeToSave: false }`.
6. IF a `getItem` call on a Backup_Candidate throws, or none of the 100 Backup_Candidates is a Free_Key, THEN THE load function SHALL call neither `setItem` nor `removeItem`, and return `{ kind: 'recovered', reason, backupKey: null, state: Initial_State, safeToSave: false }` (D1).
7. IF `removeItem(STORAGE_KEY)` throws after `setItem(Backup_Key, Stored_Text)` returned without throwing, THEN THE load function SHALL return `{ kind: 'recovered', reason, backupKey: Backup_Key, state: Initial_State, safeToSave: true }` (D2).
8. THE load function SHALL call `setItem` only with the Backup_Key and `removeItem` only with STORAGE_KEY.

### Requirement 7: Save the AppState

**User Story:** As a student, I want every change saved in my browser, so that my tasks survive a reload.

#### Acceptance Criteria

1. IF the Validator rejects `state`, THEN THE save function SHALL return `{ ok: false, reason: 'invalid-state' }` without calling any Storage method, so that the stored text stays unchanged.
2. WHEN the Validator accepts `state` and Storage is `null`, THE save function SHALL return `{ ok: false, reason: 'unavailable' }`.
3. WHEN the Validator accepts `state` and Storage is not `null`, THE save function SHALL compute the text `JSON.stringify(state)`, run the Validator on `JSON.parse` of that text, and, when the Validator accepts the parsed value, call `setItem(STORAGE_KEY, text)` with that same text and return `{ ok: true }` when `setItem` returns without throwing (D14).
4. IF `setItem` throws a Quota_Error, THEN THE save function SHALL return `{ ok: false, reason: 'quota-exceeded' }` (D5).
5. IF `setItem` throws a value that is not a Quota_Error, including a non-object value or an object whose `name` or `code` property throws when read, THEN THE save function SHALL return `{ ok: false, reason: 'write-failed' }` (D5).
6. THE save function SHALL call no Storage method other than `setItem`, and SHALL call `setItem` only with STORAGE_KEY.
7. THE save function SHALL return a SaveResult without throwing for every `state` value and every Storage behavior.
8. THE Quota_Error check SHALL read only the `name` and `code` properties of the thrown value and SHALL reference neither `window` nor `DOMException` (D5).
9. IF the Validator accepts `state`, Storage is not `null`, and `JSON.stringify(state)` throws, `JSON.stringify(state)` returns a value that is not a string, `JSON.parse` throws on the produced text, or the Validator rejects the parsed value, THEN THE save function SHALL return `{ ok: false, reason: 'invalid-state' }` without calling any Storage method (D14).

### Requirement 8: Agreement between save and load

**User Story:** As a student, I want anything the app saves to load back exactly, so that a save never turns into a "corrupt" backup.

#### Acceptance Criteria

1. FOR ALL AppStates accepted by the Validator for which `save(state, storage)` returns `{ ok: true }`, a following `load(now, storage)` with the same Storage and any Valid_Instant `now` SHALL return `kind: 'loaded'` with a state deep-equal to `JSON.parse(JSON.stringify(state))`. For states made of plain data, such as every state from arbReachable, arbScenario or `JSON.parse`, and a Storage whose methods do not throw, `save` returns `{ ok: true }` and that value is deep-equal to `state` (round trip, D14).
2. WHEN `save` returns `{ ok: true }`, THE text written under STORAGE_KEY SHALL parse with `JSON.parse` to an Accepted_Value.

### Requirement 9: Layering and confinement in the Storage_Module

**User Story:** As a developer, I want the storage layer to follow the steering import rules, so that the layers stay independent and testable.

#### Acceptance Criteria

1. THE Storage_Module SHALL import, in every file whose name does not end in `.test.ts`, only from other files under `src/storage/` and from `../domain/index.ts`.
2. THE Storage_Module SHALL import, in every file whose name ends in `.test.ts`, only from files under `src/storage/`, `../domain/index.ts`, `../domain/test-arbitraries.ts`, `vitest` and `fast-check`.
3. THE Storage_Module SHALL contain the names `localStorage` and `window` only in the source file that defines `browserStorage`, counting only files whose names do not end in `.test.ts` (D13).
4. THE Storage_Module SHALL contain none of `document`, `Date.now(`, `new Date` without an argument and `Math.random` in any file whose name does not end in `.test.ts` (D13).
5. IF any rule in criteria 1 to 4 is broken, THEN THE Storage_Scan_Test SHALL fail (D13).
6. THE Storage_Module SHALL make no network request and SHALL contain code, comments and messages in English only.

### Requirement 10: Domain barrel changes

**User Story:** As a developer, I want the storage layer to reuse the domain's rules through the barrel, so that each rule exists once and the domain stays unchanged.

#### Acceptance Criteria

1. THE Domain_Barrel SHALL export `codePointLength` from `src/domain/validation.ts`, in addition to its current exports.
2. THE Delivery SHALL keep the behavior of every file in `src/domain/` unchanged, with all domain tests from GT-03 still passing.
3. THE design document SHALL list every change made to `src/domain/index.ts`.
4. THE Delivery SHALL update the comment above the `codePointLength` import in `src/domain/test-arbitraries.ts`, which reads "Not in the barrel by design: code point counting for Property 8 checks.", so that the comment matches the new barrel export of criterion 1, and SHALL change no code or behavior in that file.

### Requirement 11: Unit tests

**User Story:** As a developer, I want the storage rules backed by concrete tests, so that each case in the brief is checked once by example.

#### Acceptance Criteria

1. THE Test_Suite SHALL contain a unit test in which a saved valid AppState loads back as `'loaded'` with a deep-equal state (normal data).
2. THE Test_Suite SHALL contain a unit test in which an empty Fake_Storage gives `'empty'` with Initial_State (no data).
3. THE Test_Suite SHALL contain unit tests in which a Stored_Text that is not JSON, JSON of the wrong shape, and an otherwise valid AppState with one broken field each give `'recovered'` with reason `'corrupt'` and a Backup_Key that holds the Stored_Text (corrupt data).
4. THE Test_Suite SHALL contain unit tests in which a `schemaVersion` of `2` gives reason `'unsupported-version'`, and a `schemaVersion` of `"2"` gives reason `'corrupt'` (wrong schema version, D3).
5. THE Test_Suite SHALL contain unit tests in which a `null` Storage gives `'unavailable'` from `load` and from `save`.
6. THE Test_Suite SHALL contain a unit test in which `getItem` throws and `load` returns `'unavailable'` without writing.
7. THE Test_Suite SHALL contain a unit test in which `setItem` throws a Quota_Error during `save` and `save` returns `'quota-exceeded'`, and a unit test in which `setItem` throws another error and `save` returns `'write-failed'`.
8. THE Test_Suite SHALL contain a unit test in which `setItem` throws during the backup write and `load` returns `backupKey: null` and `safeToSave: false` with STORAGE_KEY still holding the Stored_Text.
9. THE Test_Suite SHALL contain a unit test in which the Base_Backup_Key is taken and the Backup_Key is Base_Backup_Key + `#2`, plus unit tests for a throwing probe and for 100 taken candidates (D1).
10. THE Test_Suite SHALL contain a unit test in which `save` rejects an invalid state with `'invalid-state'` and the text under STORAGE_KEY stays unchanged.
11. THE Test_Suite SHALL contain one unit test that calls `load` and `save` without a storage argument, so that they go through `browserStorage()` and the real jsdom localStorage.
12. THE Test_Suite SHALL contain a unit test that records the D9 difference: a history count of `9007199254740993` is rejected by the Validator and accepted by appStateViolations (D9).
13. THE Test_Suite SHALL contain a unit test in which `removeItem(STORAGE_KEY)` throws after a successful backup and `load` returns the Backup_Key with `safeToSave: true` (D2).

### Requirement 12: Property tests

**User Story:** As a developer, I want the storage invariants checked against many generated inputs, so that edge cases the examples miss are found.

#### Acceptance Criteria

1. THE Test_Suite SHALL contain a fast-check property test, with at least 100 runs, for **S1 Round trip**: for every state from arbReachable or arbScenario, `save` then `load` on one Fake_Storage returns `'loaded'` with a state deep-equal to the saved state.
2. THE Test_Suite SHALL contain a fast-check property test, with at least 100 runs, for **S2 Agreement with GT-03**: for reachable states with one field changed to a wrong type or an out-of-range value, and for arbitrary JSON objects, the Validator returns `ok: true` exactly when appStateViolations returns `[]`, where a throw from appStateViolations counts as a rejection, and inputs in the D9 class are excluded from the agreement check (D9).
3. THE Test_Suite SHALL contain a fast-check property test, with at least 100 runs, for **S3 No silent loss**: for every Stored_Text that `load` does not return as `'loaded'`, after `load` either a Backup_Candidate key holds exactly that Stored_Text or STORAGE_KEY still holds it, including runs where the Fake_Storage throws on chosen calls.
4. THE Test_Suite SHALL contain a fast-check property test, with at least 100 runs, for **S4 No throws**: `load` with a Valid_Instant `now`, and `save`, return a result without throwing for arbitrary Stored_Text and for a Fake_Storage that throws arbitrary values on randomly chosen calls.
5. WHEN S2 finds an input outside the D9 class on which the Validator and appStateViolations disagree, THE Delivery SHALL report that input to the user and change neither side.

### Requirement 13: Delivery

**User Story:** As a developer, I want the storage layer delivered as one verified commit, so that the history stays clean and the next layer can build on it.

#### Acceptance Criteria

1. WHEN the Delivery is reported done, THE Delivery SHALL have passed `npm test`, `npm run build` and `npm run lint`, with the real command output shown.
2. WHEN the Delivery is reported done, THE Delivery report SHALL confirm that `npm run dev` was started, that the page loaded, and that the dev server was stopped afterwards.
3. THE Delivery SHALL be one local commit with the message `GT-04: add local storage with validation and backups`, created with files staged by name, not pushed and not amended.
4. THE Delivery commit SHALL stage exactly these files: the files under `src/storage/`, `src/domain/index.ts`, `src/domain/test-arbitraries.ts` (comment change of Requirement 10.4), the four local-storage spec files (`.kiro/specs/local-storage/.config.kiro`, `requirements.md`, `design.md` and `tasks.md`), `.kiro/specs/local-storage/tasks.meta.json` (created by the task tracker while the tasks run), and the GT-03 tracking files `.kiro/specs/domain-core/tasks.md` and `.kiro/specs/domain-core/tasks.meta.json`.
5. THE Delivery commit SHALL leave `.kiro/steering/structure.md` out of the staged files, because that file was committed in `dfc0671`.
6. WHEN the commit is made, THE Delivery report SHALL show the output of `git status` run after the commit and SHALL list the tracker changes made after the commit.
7. THE Delivery SHALL add no new dependency.
