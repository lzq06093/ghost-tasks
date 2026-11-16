# Implementation Plan: state-clock (GT-05)

## Overview

This plan builds the state layer in `src/state/` in TypeScript, following the
file layout, signatures, behaviour and test strategy of `design.md`. Work goes
bottom-up: test support and local instants, then the clock, the reducer and
its property test, then the context, the provider with the barrel and the
provider tests, then the hidden demo time control, the wiring in
`src/main.tsx` and the README section. Each implementation task writes its own
unit tests. Checkpoints sit between these groups and are part of the
dependency graph, so they all run before the final verification and the
commit.

## Plan-wide rules

- Scope: the files listed in the design's "File layout" table and its
  Delivery section. No file under `src/domain/` or `src/storage/` changes, and
  `src/App.tsx` stays as it is. `requirements.md`, `design.md`, `.config.kiro`
  and the steering files are not edited.
- No new dependencies. `package.json` and `package-lock.json` stay unchanged.
  Tests use `createRoot` from `react-dom/client` and `act` from `react` (D7).
- Strict TypeScript. No `any`. Relative imports with the `.ts` or `.tsx`
  extension, `import type` for type-only imports.
- Import rules (structure.md): non-test files under `src/state/` import only
  React, `react-dom/client` (in `test-support.ts` only), other `src/state/`
  files, `../domain/index.ts` and `../storage/index.ts`. Files under `src/ui/`
  import only React, `../state/index.ts` and `../domain/index.ts`. Test files
  may also import `../domain/test-arbitraries.ts`, `vitest`, `fast-check` and
  `src/state/test-support.ts`. `src/state/index.ts` does not export
  `test-support.ts` (D10).
- `Date`, `Date.now()`, `window`, `document` and `crypto.randomUUID()` are
  allowed in `src/state/` and `src/ui/` where the design uses them, never in
  `src/domain/`. The reducer itself reads no clock, storage, window or
  document and makes no ids (Requirement 3.6).
- User text is rendered as text only; no `dangerouslySetInnerHTML`, no network
  requests.
- Every task runs the commands it names and shows the real command output. A
  test or check is never reported as passing unless it was run.
- If a test fails, fix the implementation. Never weaken, skip or delete a test
  to make it pass. If the failure suggests the spec itself is wrong, stop and
  ask the developer.
- No commits, except in the last task (9.2). Never push, never amend.
- The existing hook `.kiro/hooks/core-tests-on-save.json` runs the domain and
  storage tests after a file in those folders is saved. GT-05 edits neither
  folder, so the hook should not fire; if it does, stop and check which
  domain or storage file was touched.

## Tasks

- [x] 1. Test support and local instants
  - [x] 1.1 Create `src/state/test-support.ts`
    - Set `globalThis.IS_REACT_ACT_ENVIRONMENT = true` at import, with `declare global { var IS_REACT_ACT_ENVIRONMENT: boolean | undefined }`
    - `mount(element)`: appends a container to `document.body`, renders with `createRoot` inside `act`, and returns `{ container, rerender, unmount }`; `unmount` runs inside `act` and removes the container
    - `memoryStorage(entries?, { failGet?: boolean })`: a `StorageLike` (type from `../storage/index.ts`) over a `Map`, with `getItem` and `setItem` call counters and read access to the stored text; `failGet` makes `getItem` throw
    - Not exported from `src/state/index.ts`; no JSX (D10)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state --passWithNoTests` and show the real output
    - _Requirements: 8.5_
    - _Properties: none_

  - [x] 1.2 Create `src/state/local-instant.ts` with `src/state/local-instant.test.ts`
    - `toLocalInstant(ms)`: `formatInstant(ms, -new Date(ms).getTimezoneOffset())`; a non-safe-integer `ms` gives the `RangeError` of `formatInstant` (D1)
    - `localInputToInstant(value)`: regex `/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/`, then `new Date(y, m - 1, d, h, min)`, and null unless the five local parts equal the parsed parts (D11); never throws
    - Tests as in the design's `local-instant.test.ts` row: January and July instants (offset equals `-new Date(ms).getTimezoneOffset()`, never ends in `Z`, `parseInstant(result) === ms`); a valid input round-trips its local parts; `''`, `2026-02-30T10:00`, `2026-10-31T24:00`, `2026-10-31 10:00`, `2026-10-31T10:00:00` and `0099-01-01T10:00` give null; the DST gap case uses `it.skipIf` when the host zone has no gap in 2026
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state/local-instant` and show the real output
    - _Requirements: 1.1, 1.2, 1.3, 8.2_
    - _Properties: none_

- [x] 2. Clock
  - [x] 2.1 Create `src/state/clock.ts` with `src/state/clock.test.ts`
    - `ClockSource`, `systemClock`, `useClockMs(source)` returning `[clockMs, refresh]`, and `useClock(source)` returning `toLocalInstant(clockMs)`, as in the design's "Clock" section
    - `useClockMs`: lazy initial `source.now()`; one effect on `[source]` that schedules a `setTimeout` with delay `MINUTE_MS - (source.now() % MINUTE_MS) + 20` and reschedules after each refresh (D13); a `visibilitychange` listener on `document` that refreshes, clears the pending timeout and reschedules when `document.visibilityState === 'visible'` (D5); cleanup clears the timeout and removes the listener
    - Tests with Vitest fake timers and `vi.setSystemTime` at `hh:mm:30.000`, a probe component built with `React.createElement` that records `useClock(systemClock)` values, mounted with `mount` from `test-support.ts`: mount emits the current instant (2.1); after `advanceTimersByTime(30_000 + 999)` a value with the next minute is recorded (2.2); `visibilitychange` with `visible` emits at once and with `hidden` emits nothing (2.3), using `Object.defineProperty(document, 'visibilityState', { configurable: true, get })`; after unmount `vi.getTimerCount()` is 0 and a `visibilitychange` records nothing (2.4)
    - Restore real timers and the `visibilityState` property after each test
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state/clock` and show the real output
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 8.2, 8.5_
    - _Properties: none_

- [x] 3. Reducer
  - [x] 3.1 Create `src/state/reducer.ts` with `src/state/reducer.test.ts`
    - `AppAction` union and `appReducer(state, action)` as in the design's "Reducer" section: `loaded` gives `settleEnergy(action.result.state, action.now)`, `tick` gives `settleEnergy(state, action.now)`, the four task actions call the domain function of the same name; `switch` with a `never` check in `default`
    - Imports only `../domain/index.ts` and the type `LoadResult` from `../storage/index.ts`; no clock, storage, window, document or id generation (3.6)
    - Tests, one per action: `loaded`, `tick`, `addTask`, `updateTask`, `deleteTask` and `completeTask` each `toStrictEqual` the domain result for the same arguments; `deleteTask` with an unknown id returns the same reference (3.5)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state/reducer.test` and show the real output
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 8.2_
    - _Properties: none_

  - [x] 3.2 Write Property 1 in `src/state/reducer.property.test.ts`
    - **Property 1: Reducer keeps every state storable**
    - Generator as in D18: `arbScenario` and `runScenario` from `../domain/test-arbitraries.ts`; each step's `call` becomes one action (`settleEnergy` becomes `tick`, task calls become the action of the same name with the call's `input`, `id`, `patch` and `now`); calls whose `now` fails `parseInstant` or is earlier than the last kept `now` are dropped
    - The fold starts with `loaded` of `{ kind: 'empty', state: createInitialState(start), safeToSave: true }` at `start = formatInstant(scenario.startMs, scenario.offsetMinutes)`, and folds the reducer state on its own; every intermediate state is accepted by `validateStoredState` from `../storage/index.ts`
    - One `fc.assert(fc.property(...))` with `{ numRuns: SEQUENCE_NUM_RUNS }`, preceded by `// Feature: state-clock, Property 1: Reducer keeps every state storable`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state/reducer.property` and show the real output
    - _Requirements: 8.4, 3.2, 3.3, 3.4_
    - _Properties: P1_

- [x] 4. Checkpoint: local instants, clock and reducer
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 5. Context, provider and barrel
  - [x] 5.1 Create `src/state/context.ts`
    - `DEMO_STEPS` (`+1 hour` `HOUR_MS`, `+1 day` `DAY_MS`, `+3 days` `3 * DAY_MS`, `as const`), `StateContextValue`, `StateContext` (default `null`) and `useAppState()`, exactly as in the design's "Context" section
    - `useAppState` throws `new Error('useAppState must be used inside <StateProvider>')` when the context is `null` (6.5)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state` and show the real output
    - _Requirements: 6.1, 6.2, 6.5_
    - _Properties: none_

  - [x] 5.2 Create `src/state/provider.tsx` and `src/state/index.ts`
    - `StateProvider({ children, clock = systemClock, storage })` following the design's "Provider" and "Behaviour step by step" sections: `useReducer` with the placeholder initial state; `loadResult`, `saveResult` and `demoOffsetMs` state; refs `started`, `stateRef`, `lastSaved` and the latest `appNow`
    - `apply(action)` runs `appReducer` on `stateRef.current`, updates the ref, dispatches and returns `next !== before` (D15)
    - Start: `useLayoutEffect` with the `started` ref guard calls `load(toLocalInstant(refresh()), storage)` once, stores the result and applies `loaded` (D4, D14, D16); render `null` until `loadResult` is set
    - Tick effect on `[appNow, loadResult]`; save effect on `[state, loadResult, demoOffsetMs]` that skips when `loadResult` is null or not `safeToSave`, when `demoOffsetMs > 0`, or when `state === lastSaved.current`, and otherwise stores `save(state, storage)` in `saveResult` (D2, D9)
    - Stable action functions: `addTask` rejects a `dueAt` ending in `Z` and adds `id: crypto.randomUUID()`; `updateTask` rejects a string `patch.dueAt` ending in `Z` (D3); `deleteTask`, `completeTask`; each returns the `apply` result (D8)
    - `advanceDemoTime(ms)` refreshes the clock and adds `ms` to the offset; `backToRealTime()` refreshes, sets the offset to 0, calls `load(toLocalInstant(ms), storage)`, stores the result and applies `loaded`
    - Context value with `ghosts` (`deriveGhosts(state.tasks, now)`) and `streak` (`computeStreak(state.history, localDate(now))`) memoized on `[state, now]`, and `savingPausedForDemo = demoOffsetMs > 0`
    - `index.ts`: the barrel exports every public export of `local-instant.ts`, `clock.ts`, `reducer.ts`, `context.ts` and `provider.tsx` (types with `export type`), and not `test-support.ts`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state` and show the real output
    - _Requirements: 2.5, 3.1, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 5.4, 6.1, 6.2, 6.3, 6.4, 7.3, 7.6, 1.4_
    - _Properties: none_

  - [x] 5.3 Write start, clock, save and action tests in `src/state/provider.test.ts`
    - Use `mount` and `memoryStorage` from `test-support.ts`, a fake `ClockSource` at a fixed integer far from system time, and a probe component (built with `React.createElement`) that captures the latest `useAppState()` value; unmount after each test so no timer or listener stays alive
    - 4.1: mounted inside `StrictMode`, `getItem(STORAGE_KEY)` is called exactly once
    - 4.2: stored state with `energyUpdatedAt` two days before the fake time and one haunted task gives context `state` equal to `settleEnergy(stored, now)`; `loadResult` is the `loaded` result (4.3)
    - 2.5: context `now` equals `toLocalInstant(fake.now())`
    - 5.1 and 5.4: an accepted `addTask` causes exactly one `setItem` whose text parses to the context state, and `saveResult` is `{ ok: true }`
    - 5.2: storage with `failGet` (load gives `unavailable`), then `addTask`: no `setItem`
    - 1.4, 6.3 and 6.4: `addTask` with a `dueAt` ending in `Z` returns false and changes nothing; a valid one returns true and the new task id is a UUID; an `updateTask` with a `Z` `dueAt` returns false
    - 6.5: rendering the probe outside a provider throws an Error whose message mentions `StateProvider`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state/provider` and show the real output
    - _Requirements: 1.4, 2.5, 4.1, 4.2, 4.3, 5.1, 5.2, 5.4, 6.3, 6.4, 6.5, 8.2, 8.5_
    - _Properties: none_

  - [x] 5.4 Add demo time tests to `src/state/provider.test.ts`
    - 7.3: `advanceDemoTime(DAY_MS)` moves context `now` to `toLocalInstant(fake.now() + DAY_MS)`, sets `demoOffsetMs` to `DAY_MS`, and the state equals `settleEnergy` of the previous state at the new `now`
    - 5.3: after `advanceDemoTime(DAY_MS)`, an accepted `addTask` causes no `setItem`, and `savingPausedForDemo` is true
    - 7.6: after a demo-time `addTask`, `backToRealTime()` gives offset 0, `savingPausedForDemo` false, context `now` equal to `toLocalInstant(fake.now())`, and the stored task list without the demo-time task
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state/provider` and show the real output
    - _Requirements: 5.3, 7.3, 7.6, 8.2_
    - _Properties: none_

- [x] 6. Checkpoint: complete state layer
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 7. Demo time control, wiring and README
  - [x] 7.1 Create `src/ui/DemoTimeControl.tsx` with `src/ui/DemoTimeControl.test.ts`
    - Follow the design's "Demo time control" section: `open` starts from `debug=1` in `window.location.search`; a `window` `keydown` listener toggles on Alt+Shift+`KeyT` with `preventDefault` (D6, D17); Escape closes; opening by shortcut moves focus to the first button
    - Panel: `<section aria-label="Demo time control">` with "App time: " plus date, time and offset from `now`, one `<button type="button">` per `DEMO_STEPS` entry calling `advanceDemoTime`, "Back to real time" and "Close"; pill buttons `#FF8A2B` with text `#3A2028` and visible `focus-visible` outline `#C9B6FF`; panel colours `#2B2257`, `#EDE7FF`, `#43377F`
    - Badge "Demo time" (`#C9B6FF` on `#171230`) while `demoOffsetMs > 0`, also when closed; render `null` when closed with offset 0
    - Imports only React, `../state/index.ts` and `../domain/index.ts`
    - Test as in the design's `DemoTimeControl.test.ts` row: `history.replaceState(null, '', '/?debug=1')`, mount `StateProvider` (fake clock, memory storage) with `DemoTimeControl`; the panel shows; clicking "+1 day" moves the shown App time by one day; the "Demo time" badge appears; reset the URL afterwards
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 8.3, 8.5_
    - _Properties: none_

  - [x] 7.2 Wire `src/main.tsx` and add the README section
    - `src/main.tsx` renders `<StrictMode><StateProvider><App /><DemoTimeControl /></StateProvider></StrictMode>`, importing `StateProvider` from `./state/index.ts` and `DemoTimeControl` from `./ui/DemoTimeControl.tsx`; nothing else changes
    - `README.md`: add a "Demo time control" section as in the design: open with `?debug=1` or Alt+Shift+T; the buttons move the app clock forward by 1 hour, 1 day or 3 days; while demo time is on a "Demo time" badge shows and nothing is saved; "Back to real time" reloads the last saved data and drops changes made during demo time; other README content stays unchanged
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state src/ui` and show the real output
    - _Requirements: 7.7, 8.1_
    - _Properties: none_

- [x] 8. Checkpoint: full suite
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run` and show the real output. Ensure all tests pass, including the domain and storage suites and their source scans, ask the user if questions arise.

- [ ] 9. Final verification and commit
  - [x] 9.1 Run the full verification commands
    - Run, in this order, `npm test`, `npm run build` and `npm run lint`, and show the real output of each
    - Then check `npm run dev`: start it as a background process (`control_pwsh_process` with action `start`), read its output for the `Local:` URL (normally `http://localhost:5173/`), run `Invoke-WebRequest -Uri <url> -UseBasicParsing` and show that `StatusCode` is `200` and the content contains `<div id="root"></div>`; also request `<url>?debug=1` and show `StatusCode` `200`; then stop the process and show that it is stopped (for example with `list_processes`)
    - If the dev server cannot be started or checked, say so explicitly in the report, show what was tried, and leave the check for the developer to run with `npm run dev`
    - If any command fails, fix the cause inside the scope of this plan and rerun all four from `npm test`; report done only when all pass
    - Run `git diff --stat -- package.json package-lock.json src/domain src/storage` and show that it is empty
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5_
    - _Properties: P1 (full suite)_

  - [-] 9.2 Make the single local commit
    - Run `git status` and show the output
    - Check that every file below exists; if one is missing (for example `tasks.meta.json`), stop and report it instead of committing
    - Stage by name only (no `git add -A`, no `git add .`), exactly these 23 files from the design's Delivery section:
      - `src/state/index.ts`, `src/state/local-instant.ts`, `src/state/local-instant.test.ts`, `src/state/clock.ts`, `src/state/clock.test.ts`, `src/state/reducer.ts`, `src/state/reducer.test.ts`, `src/state/reducer.property.test.ts`, `src/state/context.ts`, `src/state/provider.tsx`, `src/state/provider.test.ts`, `src/state/test-support.ts`
      - `src/ui/DemoTimeControl.tsx`, `src/ui/DemoTimeControl.test.ts`, `src/main.tsx`, `README.md`
      - `.kiro/specs/local-storage/tasks.md`, `.kiro/specs/local-storage/tasks.meta.json`
      - `.kiro/specs/state-clock/.config.kiro`, `.kiro/specs/state-clock/requirements.md`, `.kiro/specs/state-clock/design.md`, `.kiro/specs/state-clock/tasks.md`, `.kiro/specs/state-clock/tasks.meta.json`
    - Run `git diff --cached --name-only` and show it; if anything else is staged, or a listed file is not staged, stop without committing and report it
    - Run `git commit -m "GT-05: add state reducer, clock and demo time control"`, then `git log -1 --stat` and `git status`, and show the real output
    - Do not push and do not amend. The task tracker may change `tasks.md` or `tasks.meta.json` after the commit; the final report lists those changes from `git status`, and nobody amends the commit
    - _Requirements: 8.1_
    - _Properties: none_

## Notes

- No task in this plan is optional. Every test file in the design's Testing
  Strategy table and Property 1 are required tasks.
- Checkpoints 4, 6 and 8 are in the dependency graph, each in its own wave,
  after the tasks they check and before the final verification (9.1) and the
  commit (9.2). Parent task ids that only group sub-tasks (1, 2, 3, 5, 7 and
  9) are containers and are not in the graph.
- `test-support.ts` (1.1) has no test file of its own; every hook, provider
  and component test uses it.
- `context.ts` (5.1) is checked by the type check and by the provider tests in
  5.3, which cover `useAppState` outside a provider.
- `provider.test.ts` is written by 5.3 and 5.4 in different waves. 5.4 adds a
  separate `describe` block and reuses the helpers from 5.3.
- Requirement 7.3 is implemented in the provider (5.2) and tested there (5.4)
  and through the UI (7.1).
- Parallel tasks in the same wave may see each other's half-finished files in
  `npx tsc`; rerun the type check after the wave if it fails for that reason.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "3.1"] },
    { "id": 1, "tasks": ["2.1", "3.2", "5.1"] },
    { "id": 2, "tasks": ["4"] },
    { "id": 3, "tasks": ["5.2"] },
    { "id": 4, "tasks": ["5.3"] },
    { "id": 5, "tasks": ["5.4"] },
    { "id": 6, "tasks": ["6"] },
    { "id": 7, "tasks": ["7.1"] },
    { "id": 8, "tasks": ["7.2"] },
    { "id": 9, "tasks": ["8"] },
    { "id": 10, "tasks": ["9.1"] },
    { "id": 11, "tasks": ["9.2"] }
  ]
}
```
