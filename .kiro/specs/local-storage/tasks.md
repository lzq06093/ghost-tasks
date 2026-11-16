# Implementation Plan: local-storage (GT-04)

## Overview

This plan builds the storage layer in `src/storage/` in TypeScript, following
the file layout, signatures, algorithms and test strategy of `design.md`.
Work goes bottom-up: the domain barrel export and the `test-arbitraries.ts`
comment first, then types and keys, the JSON and Plain_Object helpers, the
Validator, the Fake_Storage, quota detection, the backup-key search, browser
access, `load`, `save` and the public barrel, each with its unit tests. The
eleven property tests in `storage.property.test.ts` come next, then the
Storage_Scan_Test, the final verification and the single local commit.
Checkpoints sit between these groups and are part of the dependency graph, so
they all run before the commit.

Rules that apply to every task:

- Scope: the files under `src/storage/` listed in the design, one export line
  in `src/domain/index.ts`, and one comment in `src/domain/test-arbitraries.ts`.
  No other file under `src/domain/` changes, and no domain behavior changes.
  `requirements.md`, `design.md`, `.config.kiro` and the steering files are
  not edited. `.kiro/steering/structure.md` is checked, not changed.
- No new dependencies. `package.json` and `package-lock.json` stay unchanged.
- Strict TypeScript. No `any`. The only cast in production code is the one
  `as AppState` in the Validator, with the justifying comment from the
  design. Test files may cast unknown input to `AppState` for
  `appStateViolations`, with a comment saying it checks unknown input.
- Relative imports with the `.ts` extension, `import type` for type-only
  imports, no `enum` or `namespace`.
- Non-test files under `src/storage/` import only other files under
  `src/storage/` and `../domain/index.ts`. Test files may also import
  `../domain/test-arbitraries.ts`, `vitest` and `fast-check`.
- Only `src/storage/browser-storage.ts` contains the names `localStorage` and
  `window`, also in comments. No non-test storage file contains `document`
  (this also rules out "documented" and "documentation"), `Date.now(`,
  `new Date` without an argument, or `Math.random`. Every non-test storage
  file is printable ASCII only. Test files write non-ASCII test data as `\u`
  escapes.
- The storage layer makes no network request and never calls `console`.
- Every task runs the commands it names and shows the real command output. A
  test or check is never reported as passing unless it was run.
- If a property test fails, fix the implementation. Do not weaken the
  property. If the failure suggests the spec itself is wrong, stop and ask the
  developer.
- S2 (Property 2): if the Validator and `appStateViolations` disagree on any
  input outside the D9 class, stop and report the shrunk counterexample to the
  developer. Do not weaken either side and do not edit `appStateViolations`
  (Requirement 12.5).
- No commits, except in the last task (17.2). Never push, never amend.

## Tasks

- [x] 1. Domain barrel export and steering check
  - [x] 1.1 Export `codePointLength` from the domain barrel and update the `test-arbitraries.ts` comment
    - In `src/domain/index.ts`, change `export { validateTaskInput, validateTaskPatch } from './validation.ts'` to `export { codePointLength, validateTaskInput, validateTaskPatch } from './validation.ts'`; no other line changes
    - In `src/domain/test-arbitraries.ts`, replace the comment `// Not in the barrel by design: code point counting for Property 8 checks.` with `// Code point counting for Property 8 checks. Also exported by the barrel since GT-04; imported directly like the other helpers above.`; the import line below it and all code stay unchanged
    - Run `git diff -- src/domain` and show it: exactly these two changed lines
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/domain` and show the real output; all GT-03 tests, including the domain Source_Scan_Test, pass
    - _Requirements: 10.1, 10.2, 10.3, 10.4_
    - _Properties: none (domain P1 to P15 rerun unchanged)_

  - [x] 1.2 Check the import rules in `.kiro/steering/structure.md` without editing it
    - Run `Select-String -Path .kiro/steering/structure.md -SimpleMatch -Pattern '## Four layers','src/domain/ imports nothing outside src/domain/.','src/storage/ imports the domain only through src/domain/index.ts.','src/state/ may import src/domain/index.ts and src/storage/index.ts.','src/ui/ may import src/state/ and src/domain/index.ts.','Test files may also import src/domain/test-arbitraries.ts.','Layer may only import'` and show the output: the five import rules from Requirement 1.1 appear right after `## Four layers`, and the sentence "Layer may only import from layers below it." does not appear
    - Run `git diff --stat -- .kiro/steering/structure.md` and show that it is empty (the file is as committed in `dfc0671`)
    - If a check fails, stop and report it; do not edit the file
    - _Requirements: 1.1, 1.2, 1.3_
    - _Properties: none_

- [x] 2. Storage foundations
  - [x] 2.1 Create `src/storage/types.ts` and `src/storage/keys.ts`
    - `types.ts`: `StorageLike`, `LoadResult`, `SaveResult` and `StoredStateCheck` exactly as in the design's "Types" section; imports only the type `AppState` from `../domain/index.ts`
    - `keys.ts`: `STORAGE_KEY = 'ghost-tasks:v1'` and `BACKUP_KEY_PREFIX = 'ghost-tasks:corrupt:'` as `const` without type annotations (literal types), `MAX_BACKUP_CANDIDATES = 100`, and `backupCandidateKey(now, n)` (n = 1 gives `BACKUP_KEY_PREFIX + now`, n >= 2 gives `BACKUP_KEY_PREFIX + now + '#' + n`, `now` used exactly as written); imports nothing
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage --passWithNoTests` and show the real output
    - _Requirements: 2.1, 2.2, 6.1, 6.2_
    - _Properties: none directly (keys checked by P8, P9)_

  - [x] 2.2 Create `src/storage/json.ts` and start `src/storage/validate.ts` with `isPlainObject`
    - `json.ts`: `JsonParseResult` and `parseJson(text)`, which wraps `JSON.parse` in a `try` and returns `{ ok: false }` for any thrown value, including a `RangeError` on very deep input (D7); imports nothing
    - `validate.ts`: export `isPlainObject(value)` only for now: `typeof value === 'object'`, not `null`, not an array, `Object.getPrototypeOf(value) === Object.prototype` (D11); callers run it inside a `try`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage --passWithNoTests` and show the real output
    - _Requirements: 4.3, 4.11, 5.7_
    - _Properties: none directly (checked by P2, P5, P7)_

- [x] 3. Validator
  - [x] 3.1 Implement `validateStoredState` in `src/storage/validate.ts`
    - Follow the design's "Algorithm: `validateStoredState(value)`": module constants `APP_STATE_KEYS`, `TASK_KEYS`, `DAY_RECORD_KEYS`, `DAY_COUNT_KEYS`; internal helpers `checkExactKeys`, `checkTrimmedText`, `checkTask`, `checkDayRecord`
    - Read each fixed path once into a local (D19); root walk, each task walk and each history record walk run inside their own `try`, and a caught exception adds `<path> could not be read`; read only the fixed paths, never recurse (D7)
    - Messages name a path and a rule only, with the exact texts from the design (for example `tasks[2].dueAt is not a valid instant`, `state has 1 unknown keys`, `tasks[3].id repeats tasks[1].id`); missing expected keys are named, unknown keys are counted, no field value or stored text appears (D6, D19, D21)
    - History order compares dates as strings only when both are Valid_Dates (D20); counts use `Number.isSafeInteger(x) && x >= 0` (D9); `soulEnergy` uses `Number.isInteger` and the range 0 to 100, so `-0` is accepted (D27)
    - Take `SCHEMA_VERSION`, `TITLE_MAX_LENGTH`, `SUBJECT_MAX_LENGTH`, `HISTORY_LIMIT`, `MIN_SOUL_ENERGY`, `MAX_SOUL_ENERGY`, `isValidInstant`, `isValidLocalDate` and `codePointLength` from `../domain/index.ts`; no copies of their rules
    - Return `{ ok: true, state: value as AppState }` (same reference, with the justifying comment) or `{ ok: false, problems }`; never write to the input
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage --passWithNoTests` and show the real output
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.14_
    - _Properties: P2, P5, P6_

  - [x] 3.2 Write unit tests in `src/storage/validate.test.ts`
    - Cover the `validate.test.ts` row of the design's "Unit test files" table: acceptance of `createInitialState(now)` and the Data Models example with `state` being the same reference; one rejection per rule 4.3 to 4.10 with its expected path message; non-object roots; own `"__proto__"` key from `JSON.parse` gives `state has 1 unknown keys`; `Object.create(null)` and class-instance roots rejected
    - Totality and fixed paths: a root Proxy with throwing traps, a revoked Proxy and a throwing `tasks` getter give `could not be read` without throwing; a Proxy with throwing traps as a `title` value gives `tasks[0].title is not a string` and no trap fires; a title nested 100 000 arrays deep is rejected without throwing
    - `schemaVersion` written `1.0` in JSON is accepted (D3); a deep-frozen state is accepted (4.14); a rejected state with title `qxSecretzq` has no message containing it (D6)
    - `isPlainObject` on `{}`, `JSON.parse('{}')`, `[]`, `null`, `Object.create(null)` and a class instance
    - D9 difference (11.12): the history count in `JSON.parse` of a text with `9007199254740993` is rejected with `history[0].onTime is not a non-negative safe integer`, and `appStateViolations` (from `../domain/test-arbitraries.ts`) returns `[]` for the same value
    - `codePointLength` imported from `../domain/index.ts` counts `'\u{1F47B}'` as 1 (10.1)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/validate` and show the real output
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.14, 10.1, 11.12_
    - _Properties: none_

- [x] 4. Fake storage
  - [x] 4.1 Create `src/storage/fake-storage.ts`
    - Export `StorageMethod`, `StorageCall`, `Fault`, `FaultPlan`, `NO_FAULTS`, `FakeStorage` and `createFakeStorage(entries?, plan?)` as in the design's "Test support" section; imports only `./types.ts`
    - Entries live in a `Map<string, string>`; a non-faulted call behaves like the Web Storage API (`setItem` stores `String(value)`); every call is logged with its 0-based index; a faulted call is logged, changes nothing, then throws `fault.error` or, for `getItem` only, returns `fault.value`; a `return` fault on another method counts as no fault (D17)
    - `peek(key)` and `snapshot()` read without logging a call
    - Not imported by `index.ts` or any production module; no `fast-check` import; comments avoid the forbidden names
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage` and show the real output
    - _Requirements: 11.6, 11.8, 11.9, 11.13, 12.3, 12.4_
    - _Properties: none directly (used by P1, P3, P4, P7 to P11)_

- [x] 5. Checkpoint: Validator and Fake_Storage
  - Run `npx tsc -p tsconfig.app.json`, `npx vitest run src/domain` and `npx vitest run src/storage` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 6. Quota detection
  - [x] 6.1 Create `src/storage/save.ts` with `isQuotaError`
    - `isQuotaError(error)`: `false` unless `typeof error === 'object'` and not `null` (a function is not an object here); inside one `try`, read `name` and then `code` through a `Record<string, unknown>` view, both before comparing; `true` for `name` `'QuotaExceededError'` or `'NS_ERROR_DOM_QUOTA_REACHED'`, or `code` `22` or `1014`; a caught exception gives `false` (D5, D23)
    - No reference to `window` or `DOMException`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage --passWithNoTests` and show the real output
    - _Requirements: 7.4, 7.5, 7.8_
    - _Properties: P11_

  - [x] 6.2 Write `isQuotaError` unit tests in `src/storage/save.test.ts`
    - `true` for `new DOMException('full', 'QuotaExceededError')`, `{ name: 'NS_ERROR_DOM_QUOTA_REACHED' }`, `{ code: 22 }`, `{ code: 1014 }`
    - `false` for `new Error('disk')`, `'boom'`, `null`, `undefined`, an object with a throwing `name` getter, `{ name: 'QuotaExceededError' }` with a throwing `code` getter (D23), and a function named `QuotaExceededError`
    - A recording Proxy shows that exactly `name` and then `code` are read (7.8)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/save` and show the real output
    - _Requirements: 7.4, 7.5, 7.8_
    - _Properties: none_

- [x] 7. Backup-key search and version check
  - [x] 7.1 Create `src/storage/load.ts` with `isUnsupportedVersionValue` and `findBackupKey`
    - `isUnsupportedVersionValue(value)`: inside a `try`, `isPlainObject(value) && Object.hasOwn(value, 'schemaVersion') && typeof value.schemaVersion === 'number' && value.schemaVersion !== SCHEMA_VERSION`; `false` on a caught exception; reads no other field (D3, D25)
    - `BackupKeySearch` and `findBackupKey(storage, now)`: for `n` from 1 to `MAX_BACKUP_CANDIDATES`, probe `backupCandidateKey(now, n)` with `getItem` inside a `try`; a throw gives `{ kind: 'probe-failed' }`; `null` gives `{ kind: 'free', key }`; any other value means taken; after 100 taken keys, `{ kind: 'exhausted' }` (D1, D8)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage --passWithNoTests` and show the real output
    - _Requirements: 5.6, 5.7, 6.1, 6.2, 6.6_
    - _Properties: P7, P8_

  - [x] 7.2 Write unit tests for the helpers in `src/storage/load.test.ts`
    - `findBackupKey` with a Fake_Storage: an empty storage gives the base key after one probe; a taken base key gives `...#2`; a `getItem` that returns `undefined` or `42` for the base key counts as taken; a throwing probe gives `probe-failed`; 100 taken candidates give `exhausted` after exactly 100 probes; no `setItem` or `removeItem` is logged in any case
    - `backupCandidateKey` with `now` written with `Z` and with `+00:00` gives two different keys (D8)
    - `isUnsupportedVersionValue`: `true` for `schemaVersion` `0`, `2`, `-1`, `1.5` and `JSON.parse('{"schemaVersion":1e400}')`; `false` for `1`, `JSON.parse('{"schemaVersion":1.0}')`, `"2"`, a missing key, an array, `null` and a revoked Proxy
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/load` and show the real output
    - _Requirements: 5.6, 5.7, 6.1, 6.2, 6.6, 11.9_
    - _Properties: none_

- [x] 8. Browser storage access
  - [x] 8.1 Create `src/storage/browser-storage.ts`
    - `storageFromHost(host)`: `null` for `undefined`; reads `host.localStorage` inside a `try` (a throw gives `null`); `null` or `undefined` gives `null`; otherwise returns the value as `StorageLike`; calls no Storage method and keeps no state (D4, D16)
    - `browserStorage()` returns `storageFromHost(typeof window === 'undefined' ? undefined : window)`
    - `resolveStorage(storage)`: `undefined` gives `browserStorage()`, anything else is returned as given (D24)
    - This is the only storage file that contains `window` or `localStorage`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage --passWithNoTests` and show the real output
    - _Requirements: 2.4, 2.5, 3.1, 3.2, 3.3, 3.4_
    - _Properties: none directly (P4, P9 use `null` storage)_

  - [x] 8.2 Write unit tests in `src/storage/browser-storage.test.ts`
    - `browserStorage()` returns `window.localStorage` (`toBe`, 3.1)
    - `storageFromHost`: `undefined`, a host whose `localStorage` getter throws a `SecurityError` `DOMException`, `{ localStorage: null }`, `{ localStorage: undefined }` and `{}` give `null` without throwing (3.2); a host holding a Fake_Storage returns it with no logged call (3.4); a counting getter is read once per call and a changed value is returned on the next call (3.3)
    - `resolveStorage`: `undefined` gives the result of `browserStorage()`, `null` gives `null`, a Fake_Storage is returned as is
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/browser-storage` and show the real output
    - _Requirements: 2.4, 2.5, 3.1, 3.2, 3.3, 3.4_
    - _Properties: none_

- [x] 9. Load
  - [x] 9.1 Implement `load` and `recover` in `src/storage/load.ts`
    - Follow the design's "Algorithm: `load(now, storage)`" steps 1 to 10: throw `new RangeError('load: now is not a valid instant')` before anything else; then `createInitialState(now)` and `resolveStorage(storage)` in the body, no default parameter (D24); `unavailable` for `null` storage, a throwing `getItem` or a non-string non-null value (D12); `empty` for `null`; `parseJson`; version check before the Validator (D25); `loaded` with the parsed value unchanged and not settled; otherwise `recover` with `'corrupt'`
    - `recover`: `findBackupKey`; no free key gives `backupKey: null`, `safeToSave: false` and no write; a throwing backup `setItem` gives the same result and no `removeItem`; after a successful backup, `removeItem(STORAGE_KEY)` in a `try` whose throw is ignored (D2); return the Backup_Key with `safeToSave: true`
    - `setItem` only with the Backup_Key, `removeItem` only with `STORAGE_KEY`; every Storage call inside a `try`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage` and show the real output
    - _Requirements: 2.4, 2.5, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8_
    - _Properties: P3, P7, P8, P9_

  - [x] 9.2 Add `load` unit tests to `src/storage/load.test.ts`
    - No data (11.2): an empty Fake_Storage gives `empty` with `createInitialState(now)` and no writes
    - Corrupt data (11.3): `'not json {'`, `'{"hello":1}'` and a valid state text with `title: ''` each give `recovered`/`corrupt`, `backupKey` equal to the base key holding the text, `STORAGE_KEY` removed, `safeToSave: true`
    - Wrong schema version (11.4): `schemaVersion: 2` gives `unsupported-version`; `"2"` gives `corrupt`; `0`, `-1`, `1.5`, `1e400` give `unsupported-version`; a missing `schemaVersion` gives `corrupt` (D3)
    - Null storage (11.5): `load(now, null)` gives `unavailable`; `getItem` throws (11.6): `unavailable`, one logged call, entry intact; `getItem` returning `42`, `undefined` or `{}` gives `unavailable` and no writes (D12)
    - Backup write throws (11.8): `backupKey: null`, `safeToSave: false`, `STORAGE_KEY` still holds the text, no `removeItem`
    - Collision through `load` (11.9): base key taken gives `...#2`; a throwing probe gives `backupKey: null` and no `setItem`; 100 taken candidates give `backupKey: null`, exactly 100 probes, no `setItem` (D1)
    - `removeItem` throws (11.13): the Backup_Key is returned with `safeToSave: true` and the backup holds the text (D2)
    - Invalid `now` (`'2026-02-30T00:00Z'`, `''`) throws `RangeError` with zero logged calls (5.1); the same corrupt text loaded with `now` in `Z` and in `+00:00` spelling goes to two different backup keys (D8); the 100 000-deep nested text gives `corrupt` without throwing (D7)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/load` and show the real output
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.6, 5.7, 6.1, 6.3, 6.4, 6.5, 6.6, 6.7, 11.2, 11.3, 11.4, 11.5, 11.6, 11.8, 11.9, 11.13_
    - _Properties: none_

- [x] 10. Save
  - [x] 10.1 Implement `save` and `checkedText` in `src/storage/save.ts`
    - Follow the design's "Algorithm: `save(state, storage)`": first Validator check (`invalid-state`, no Storage call, `browserStorage()` not called); then `resolveStorage(storage)` in the body, `null` gives `unavailable` (D24); then `checkedText(state)`, `null` gives `invalid-state` with no Storage call; then `setItem(STORAGE_KEY, text)` inside a `try`, classified with `isQuotaError` into `quota-exceeded` or `write-failed`
    - `checkedText(state: unknown)`: inside one `try`, `JSON.stringify`, `typeof text === 'string'` check, `parseJson`, `validateStoredState` of the parsed value; returns the text or `null`; never goes through `isQuotaError` (D14, D22)
    - `setItem` receives exactly the checked text; `save` calls no other Storage method and never throws
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage` and show the real output
    - _Requirements: 2.4, 2.5, 7.1, 7.2, 7.3, 7.6, 7.7, 7.9, 8.1, 8.2_
    - _Properties: P1, P10, P11_

  - [x] 10.2 Add `save` unit tests to `src/storage/save.test.ts`
    - A valid state gives `{ ok: true }` and exactly one call, `setItem(STORAGE_KEY, JSON.stringify(state))` (7.3)
    - Null storage (11.5): `save(state, null)` gives `unavailable`; an invalid state with `null` storage gives `invalid-state` (validation first)
    - Quota and other errors through `save` (11.7): each quota-shaped value from task 6.2 thrown by `setItem` gives `quota-exceeded`; each other value gives `write-failed`
    - Invalid state (11.10): `soulEnergy: 101` gives `invalid-state`, no call is logged, and the text under `STORAGE_KEY` is unchanged
    - Output check (D14, 7.9): cases (a) to (e) from the design's `save.test.ts` row each pass the first Validator check, give `invalid-state`, log no call and leave the stored text unchanged; a `tasks` array whose own `toJSON` returns its own elements gives `{ ok: true }` and the written text loads back as `loaded`
    - `checkedText` returns the text for a valid state and `null` for cases (a) to (e)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/save` and show the real output
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.9, 8.2, 11.5, 11.7, 11.10_
    - _Properties: none_

- [x] 11. Public barrel and cross-module unit tests
  - [x] 11.1 Create `src/storage/index.ts`
    - Write the barrel exactly as in the design's "Public barrel" section: the four types, `STORAGE_KEY`, `BACKUP_KEY_PREFIX`, `validateStoredState`, `load`, `save`, `browserStorage`; nothing else (no `fake-storage.ts`, no internal helpers)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage` and show the real output
    - _Requirements: 2.1, 2.2, 2.3_
    - _Properties: none_

  - [x] 11.2 Add barrel, round-trip and `-0` unit tests to `src/storage/load.test.ts`
    - Barrel API (2.1, 2.3): `STORAGE_KEY` and `BACKUP_KEY_PREFIX` imported from `./index.ts` have the required values, and `load`, `save`, `browserStorage` and `validateStoredState` imported from `./index.ts` are functions
    - Normal data (11.1): `save` then `load` on one Fake_Storage gives `loaded` with a deep-equal state, and `load` logs only `getItem(STORAGE_KEY)`
    - D27: a state with `soulEnergy: -0` saves, and loads back with `Object.is(state.soulEnergy, 0)`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/load` and show the real output
    - _Requirements: 2.1, 2.3, 5.5, 8.1, 11.1_
    - _Properties: none_

  - [x] 11.3 Add the jsdom localStorage tests to `src/storage/browser-storage.test.ts`
    - jsdom path (11.11): `save(state)` then `load(now)` with no storage argument, and `load(now, undefined)`, give `loaded` and a deep-equal state; a corrupt text written with `window.localStorage.setItem` gives `recovered`, and `window.localStorage.getItem(backupKey)` equals the text (2.4)
    - Isolation: `beforeEach` and `afterEach` call `window.localStorage.removeItem` for `STORAGE_KEY` and for `backupCandidateKey(TEST_NOW, n)` with `n` from 1 to 3, where `TEST_NOW` is a fixed instant used only by this file
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/browser-storage` and show the real output
    - _Requirements: 2.4, 11.11_
    - _Properties: none_

- [x] 12. Checkpoint: storage modules and unit tests
  - Run `npx tsc -p tsconfig.app.json`, `npx vitest run src/domain` and `npx vitest run src/storage` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 13. Property tests in `src/storage/storage.property.test.ts`
  - [x] 13.1 Property 1 (S1): save then load round trip
    - Create the file with the `describe` blocks of the design ("validateStoredState", "load", "save", "load and save") and the generator `arbState` (arbReachable states and scenario steps from `arbScenario` and `runScenario`)
    - One `it(...)` in "load and save" with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }`, preceded by `// Feature: local-storage, Property 1: S1 Round trip`
    - Checks: `save(state, fake)` on an empty Fake_Storage gives `{ ok: true }` and writes exactly `JSON.stringify(state)`; `load(now, fake)` with `now` from `arbInstant` gives `loaded`, `safeToSave: true` and a state `toStrictEqual` to the saved state; `load` logs exactly one call, `getItem(STORAGE_KEY)`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 5.5, 7.3, 8.1, 12.1_
    - _Properties: P1_

  - [x] 13.2 Property 2 (S2): Validator agrees with appStateViolations
    - Add `arbMutated` with the full mutation catalogue of the design (JSON copy, identity about 15%, no sparse arrays, Proxies or getters), `arbJsonInput`, `arbS2Input` and `isInD9Class`, and a local `S2_NUM_RUNS = 300`
    - One `it(...)` in "validateStoredState" with one `fc.assert` and `{ numRuns: S2_NUM_RUNS }`, preceded by `// Feature: local-storage, Property 2: S2 Agreement with GT-03`, using the body given in the design (D9 inputs assert only `ok: false`; a throw from `appStateViolations` counts as a rejection)
    - If the property fails on an input outside the D9 class, stop and report the shrunk counterexample; change neither side (12.5)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 4.1, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 12.2, 12.5_
    - _Properties: P2_

  - [x] 13.3 Property 5: the Validator is total and does not modify its input
    - One `it(...)` in "validateStoredState" with one `fc.assert` and `{ numRuns: NUM_RUNS }`, preceded by `// Feature: local-storage, Property 5: The Validator is total and does not modify its input`
    - Generators: `fc.anything()` with null-prototype objects, sparse arrays, boxed values, Maps, Sets and typed arrays enabled; `fc.jsonValue()`; deep-frozen reachable states
    - Checks: no throw; a rejection has non-empty `problems`; JSON inputs deep-equal a `structuredClone` taken before the call; a deep-frozen reachable state gives `ok: true` with `state` being the same reference
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 4.1, 4.11, 4.14_
    - _Properties: P5_

  - [x] 13.4 Property 6: problems name paths and never contain stored text
    - One `it(...)` in "validateStoredState" with one `fc.assert` and `{ numRuns: NUM_RUNS }`, preceded by `// Feature: local-storage, Property 6: Problems name paths and never contain stored text`
    - Generator: `arbMutated` values whose task titles and subjects are first replaced by unique markers (`qxTitle<i>zq`, `qxSubj<i>zq`)
    - Checks for every rejection: each message is non-empty printable ASCII, starts with `state`, `schemaVersion`, `tasks`, `history`, `soulEnergy` or `energyUpdatedAt`, and contains no marker
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 4.2_
    - _Properties: P6_

  - [x] 13.5 Property 7: version classification
    - Add the version text generator; one `it(...)` in "load" with one `fc.assert` and `{ numRuns: NUM_RUNS }`, preceded by `// Feature: local-storage, Property 7: Version classification`
    - Checks: a Plain_Object text with an own numeric `schemaVersion` other than 1 (finite doubles, integers, `1e400`, `-1e400`) gives `recovered`/`unsupported-version`; non-JSON text, non-Plain_Object JSON, a missing or non-number `schemaVersion`, and `JSON.stringify` of a mutated state whose parsed value has `schemaVersion: 1`, is rejected by `appStateViolations` and is not in the D9 class, give `recovered`/`corrupt`; the oracle runs on `JSON.parse(text)`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 5.6, 5.7_
    - _Properties: P7_

  - [x] 13.6 Property 8: the backup goes to the first free candidate
    - One `it(...)` in "load" with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }`, preceded by `// Feature: local-storage, Property 8: The backup goes to the first free candidate`
    - Generators: `now` from `arbInstant` (any spelling), a taken set `K` in 1..100 (taken prefix of random length plus random extras, sometimes all 100), a corrupt Stored_Text, no faults
    - Checks: with a free number, the text is written under `backupCandidateKey(now, n)` for the smallest free `n`, the key begins with `BACKUP_KEY_PREFIX + now`, and the probes are `getItem` on candidates 1 to `n` in order; with all 100 taken, `backupKey: null`, `safeToSave: false`, exactly 100 probes, no `setItem` or `removeItem`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 6.1, 6.2, 6.6_
    - _Properties: P8_

  - [x] 13.7 Property 9: load results are consistent and calls are disciplined
    - Add `arbThrownValue` (fresh instances built in `.map`), `arbFaultPlan` (up to 110 optional faults by call index; `return` faults only for `getItem` and never `null` or a string) with a helper that turns it into a `FaultPlan`, and `arbEntries` (other keys plus a taken Backup_Candidate prefix of length 0 to 100)
    - One `it(...)` in "load" with one `fc.assert` and `{ numRuns: NUM_RUNS }`, preceded by `// Feature: local-storage, Property 9: Load results are consistent and calls are disciplined`
    - Checks: an invalid `now` from `arbInvalidInstant` throws `RangeError` with no logged call; otherwise the LoadResult invariants of the design's Data Models hold, the first call is `getItem(STORAGE_KEY)`, `loaded`/`empty`/`unavailable` log no write, at most one `setItem` with a Backup_Candidate key and the Stored_Text, at most one `removeItem` with `STORAGE_KEY` after a non-faulted `setItem`; `null` storage gives `unavailable`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 2.5, 5.1, 5.2, 5.3, 5.4, 6.4, 6.8_
    - _Properties: P9_

  - [x] 13.8 Property 3 (S3): no silent loss of stored text
    - Add `arbStoredText` (arbitrary strings, `fc.json()`, JSON of mutated and valid states, version texts, the 100 000-deep nested text)
    - One `it(...)` in "load" with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }`, preceded by `// Feature: local-storage, Property 3: S3 No silent loss`
    - Checks for every result other than `loaded`: `STORAGE_KEY` still holds `T` or a Backup_Candidate for `now` holds exactly `T`; a non-null `backupKey` holds exactly `T`; `safeToSave: false` means `STORAGE_KEY` still holds `T`; every earlier entry under another key is unchanged and at most one new key exists; runs include fault plans and taken candidates
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 6.3, 6.4, 6.5, 6.6, 6.7, 12.3_
    - _Properties: P3_

  - [x] 13.9 Property 10: save writes valid text or nothing
    - Add `arbExoticState` with the four in-memory-only variants of the design (array `toJSON` returning a drawn value, throwing array `toJSON`, stateful or throwing `title` getter, root Proxy with a special `toJSON`), each built fresh in `.map`
    - One `it(...)` in "save" with one `fc.assert` and `{ numRuns: NUM_RUNS }`, preceded by `// Feature: local-storage, Property 10: save writes valid text or nothing`
    - Inputs: reachable, mutated, arbitrary JSON, `fc.anything()` and `arbExoticState`, with or without a prior text under `STORAGE_KEY`, no faults
    - Checks: the result is `invalid-state` (no logged call, prior text kept) or `{ ok: true }` (exactly one `setItem(STORAGE_KEY, text)`, `validateStoredState(JSON.parse(text)).ok`, and a following `load` gives `loaded` with a state `toStrictEqual` to `JSON.parse(text)`); a rejected `state` gives `invalid-state`; accepted plain data gives `{ ok: true }` with `text === JSON.stringify(state)`; the oracle uses the logged text
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 7.1, 7.3, 7.6, 7.9, 8.1, 8.2_
    - _Properties: P10_

  - [x] 13.10 Property 11: save classifies write failures
    - One `it(...)` in "save" with one `fc.assert` and `{ numRuns: NUM_RUNS }`, preceded by `// Feature: local-storage, Property 11: save classifies write failures`
    - Generators: `arbState` and a tagged thrown value (quota-shaped values tagged `'quota-exceeded'`; strings, numbers, `null`, `undefined`, functions, plain errors with other names or codes, throwing `name` or `code` getters and revoked Proxies tagged `'write-failed'`)
    - Checks: when `setItem` throws the value, `save` returns `{ ok: false, reason }` with the tag's reason, and `STORAGE_KEY` holds what it held before
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 7.4, 7.5, 7.8_
    - _Properties: P11_

  - [x] 13.11 Property 4 (S4): load and save never throw
    - One `it(...)` in "load and save" with one `fc.assert` and `{ numRuns: SEQUENCE_NUM_RUNS }`, preceded by `// Feature: local-storage, Property 4: S4 No throws`
    - Generators: `arbStoredText`, `arbEntries`, `arbFaultPlan` (throws of arbitrary values and non-string `getItem` returns on random calls), `now` from `arbInstant`, and `state` from `arbState`, `arbMutated`, `fc.jsonValue()`, `fc.anything()` and `arbExoticState`; storage is the faulty Fake_Storage or `null`
    - Checks: neither `load(now, s)` nor `save(state, s)` throws, and each returns a known `kind`, or `ok` with a known `reason`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage.property` and show the real output
    - _Requirements: 5.8, 7.7, 12.4_
    - _Properties: P4_

- [x] 14. Checkpoint: property tests
  - Run `npx tsc -p tsconfig.app.json`, `npx vitest run src/domain` and `npx vitest run src/storage` and show the real output. Ensure all tests pass, including all eleven storage properties, ask the user if questions arise.

- [x] 15. Storage scan test
  - [x] 15.1 Write the Storage_Scan_Test in `src/storage/storage-scan.test.ts`
    - Load sources with `import.meta.glob<string>(['./*.ts', '!./storage-scan.test.ts'], { query: '?raw', import: 'default', eager: true })`; no `node:fs` and no file-system paths (D13, D26)
    - Assert the exact key sets: non-test `./browser-storage.ts`, `./fake-storage.ts`, `./index.ts`, `./json.ts`, `./keys.ts`, `./load.ts`, `./save.ts`, `./types.ts`, `./validate.ts`; test `./browser-storage.test.ts`, `./load.test.ts`, `./save.test.ts`, `./storage.property.test.ts`, `./validate.test.ts`
    - Collect import specifiers with the three patterns of the domain scan; non-test files allow only `../domain/index.ts` and `./` specifiers without `..` (9.1); test files also allow `../domain/test-arbitraries.ts`, `vitest` and `fast-check` (9.2)
    - Non-test files: `localStorage` and `window` only in `./browser-storage.ts` (9.3); none of `document`, `Date.now(`, `/\bnew\s+Date\b(?!\s*\(\s*[^\s)])/` or `Math.random` (9.4); printable ASCII only, `/^[\t\n\r\x20-\x7E]*$/` (9.6 proxy)
    - Detector self-checks (9.5): each rule function reports a violation for a breaking sample (for example `import { x } from '../state/index.ts'`, `const s = window.localStorage`, `new Date()`, `Math.random()`, a non-ASCII character built with `String.fromCodePoint`) and none for a following sample (`new Date(ms)`, `import { load } from './load.ts'`)
    - Failure messages name the module id and the matched rule
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/storage/storage-scan` and show the real output
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6_
    - _Properties: none_

- [x] 16. Checkpoint: complete storage layer
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run` and show the real output. Ensure all tests pass, including the domain Source_Scan_Test and the Storage_Scan_Test, ask the user if questions arise.

- [x] 17. Final verification and commit
  - [x] 17.1 Run the full verification commands
    - Run, in this order, `npm test`, `npm run build` and `npm run lint`, and show the real output of each
    - Then check `npm run dev` as the design describes: start it as a background process (`control_pwsh_process` with action `start`), read its output for the `Local:` URL (normally `http://localhost:5173/`), run `Invoke-WebRequest -Uri <url> -UseBasicParsing` and show that `StatusCode` is `200` and the content contains `<div id="root"></div>`, then stop the process and show that it is stopped (for example with `list_processes`)
    - If the dev server cannot be started or checked, say so explicitly in the report, show what was tried, and leave the check for the developer to run with `npm run dev`
    - If any command fails, fix the cause inside the scope of this plan and rerun all four from `npm test`; report done only when all pass
    - Run `git diff --stat -- package.json package-lock.json` and show that it is empty (no new dependency)
    - _Requirements: 13.1, 13.2, 13.7_
    - _Properties: P1 to P11 (full suite)_

  - [x] 17.2 Make the single local commit
    - Run `git status` and show the output
    - Check that every file below exists; if one is missing (for example `tasks.meta.json`), stop and report it instead of committing
    - Stage by name only (no `git add -A`, no `git add .`), exactly these 24 files:
      - `src/storage/index.ts`, `src/storage/types.ts`, `src/storage/keys.ts`, `src/storage/json.ts`, `src/storage/validate.ts`, `src/storage/browser-storage.ts`, `src/storage/load.ts`, `src/storage/save.ts`, `src/storage/fake-storage.ts`
      - `src/storage/validate.test.ts`, `src/storage/load.test.ts`, `src/storage/save.test.ts`, `src/storage/browser-storage.test.ts`, `src/storage/storage.property.test.ts`, `src/storage/storage-scan.test.ts`
      - `src/domain/index.ts`, `src/domain/test-arbitraries.ts` (comment only)
      - `.kiro/specs/local-storage/.config.kiro`, `.kiro/specs/local-storage/requirements.md`, `.kiro/specs/local-storage/design.md`, `.kiro/specs/local-storage/tasks.md`, `.kiro/specs/local-storage/tasks.meta.json`
      - `.kiro/specs/domain-core/tasks.md`, `.kiro/specs/domain-core/tasks.meta.json`
    - Run `git diff --cached --name-only` and show it; if anything else is staged, or a listed file is not staged, stop without committing and report it (`.kiro/steering/structure.md`, `package.json` and `package-lock.json` must not appear)
    - Run `git diff --cached -- src/domain/test-arbitraries.ts` and show that only the comment line changed
    - Run `git commit -m "GT-04: add local storage with validation and backups"`, then `git log -1 --stat` and `git status`, and show the real output
    - Do not push and do not amend. The task tracker may change `tasks.md` or `tasks.meta.json` after the commit; the final report lists those changes from `git status`, and nobody amends the commit
    - _Requirements: 13.3, 13.4, 13.5, 13.6, 13.7_
    - _Properties: none_

## Notes

- No task in this plan is optional. Every unit test file in the design's
  "Unit test files" table and every property (P1 to P11) is a required task.
- Checkpoints 5, 12, 14 and 16 are in the dependency graph, each in its own
  wave, after the tasks they check and before the final verification (17.1)
  and the commit (17.2). Parent task ids that only group sub-tasks (1 to 4,
  6 to 11, 13, 15 and 17) are containers, not runnable steps, and are not in
  the graph.
- Deviation from the requested order, recorded here: browser access (task 8)
  comes before `load` (task 9) and `save` (task 10), not after them, because
  in the design `load.ts` and `save.ts` import `resolveStorage` from
  `browser-storage.ts`. Building it first keeps the bottom-up order of the
  design's module graph.
- `isPlainObject` lives in `validate.ts` as in the design. Task 2.2 creates
  `validate.ts` with only this helper, and task 3.1 adds the Validator to the
  same file in a later wave.
- `json.ts`, `keys.ts` and `fake-storage.ts` get no test files of their own,
  because the Storage_Scan_Test fixes the exact set of test files (D26).
  `parseJson` is covered through `load` (non-JSON and deep texts),
  `backupCandidateKey` in `load.test.ts`, and the Fake_Storage by every test
  that uses it.
- `save.ts`, `load.ts`, `load.test.ts`, `save.test.ts`,
  `browser-storage.test.ts` and `storage.property.test.ts` are each written
  by several tasks. Those tasks are in different waves, and no wave both
  edits a module and runs the tests of that module from another task.
- All property tests live in `storage.property.test.ts` (D18), so tasks
  13.1 to 13.11 run one per wave. Each task adds the generators it needs
  first, so the file always has at least one test (a test file without tests
  fails in Vitest). Run counts follow D28: `SEQUENCE_NUM_RUNS` (200) for P1,
  P3, P4 and P8, `S2_NUM_RUNS = 300` for P2, `NUM_RUNS` (100) for the rest.
- Parallel tasks in the same wave may see each other's half-finished files
  in `npx tsc`; rerun the type check after the wave if it fails for that
  reason.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1"] },
    { "id": 1, "tasks": ["2.2", "4.1"] },
    { "id": 2, "tasks": ["3.1"] },
    { "id": 3, "tasks": ["3.2"] },
    { "id": 4, "tasks": ["5"] },
    { "id": 5, "tasks": ["6.1", "7.1", "8.1"] },
    { "id": 6, "tasks": ["6.2", "7.2", "8.2"] },
    { "id": 7, "tasks": ["9.1", "10.1"] },
    { "id": 8, "tasks": ["9.2", "10.2", "11.1"] },
    { "id": 9, "tasks": ["11.2", "11.3"] },
    { "id": 10, "tasks": ["12"] },
    { "id": 11, "tasks": ["13.1"] },
    { "id": 12, "tasks": ["13.2"] },
    { "id": 13, "tasks": ["13.3"] },
    { "id": 14, "tasks": ["13.4"] },
    { "id": 15, "tasks": ["13.5"] },
    { "id": 16, "tasks": ["13.6"] },
    { "id": 17, "tasks": ["13.7"] },
    { "id": 18, "tasks": ["13.8"] },
    { "id": 19, "tasks": ["13.9"] },
    { "id": 20, "tasks": ["13.10"] },
    { "id": 21, "tasks": ["13.11"] },
    { "id": 22, "tasks": ["14"] },
    { "id": 23, "tasks": ["15.1"] },
    { "id": 24, "tasks": ["16"] },
    { "id": 25, "tasks": ["17.1"] },
    { "id": 26, "tasks": ["17.2"] }
  ]
}
```
