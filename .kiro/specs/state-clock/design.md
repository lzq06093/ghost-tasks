# Design Document

## Overview

GT-05 adds the state layer in `src/state/`: a pure reducer, a provider that loads once, ticks a minute clock, saves after every change and holds a demo time offset, and one hook that UI components read. It also adds a hidden demo time control in `src/ui/`, wires the provider in `src/main.tsx` and adds a README section. `src/domain/` and `src/storage/` do not change, and no dependency is added.

Decisions D1 to D9 are in requirements.md. New decisions start at D10.

## Architecture

```mermaid
flowchart LR
  Clock[useClockMs\nClockSource] -->|clockMs| Provider
  Provider -->|appNow = clockMs + demoOffsetMs| Reducer[appReducer\npure]
  Reducer -->|domain calls| Domain[src/domain/index.ts]
  Provider -->|load / save| Storage[src/storage/index.ts]
  Provider -->|StateContextValue| UI[src/ui/ via useAppState]
```

Import rules (structure.md): `src/state/*` imports only `../domain/index.ts`, `../storage/index.ts`, React and other `src/state/` files. `src/ui/*` imports only `../state/index.ts` and `../domain/index.ts`. Test files may also import `../domain/test-arbitraries.ts`, `vitest`, `fast-check` and `src/state/test-support.ts`.

## Components and Interfaces

### File layout

| File | Exports | Imports |
|------|---------|---------|
| `src/state/local-instant.ts` | `toLocalInstant`, `localInputToInstant` | domain barrel (`formatInstant`) |
| `src/state/clock.ts` | `ClockSource`, `systemClock`, `useClockMs`, `useClock` | react, `local-instant.ts`, domain barrel (`MINUTE_MS`) |
| `src/state/reducer.ts` | `AppAction`, `appReducer` | domain barrel, storage barrel (type `LoadResult`) |
| `src/state/context.ts` | `StateContext`, `StateContextValue`, `useAppState`, `DEMO_STEPS` | react, domain and storage barrels (types) |
| `src/state/provider.tsx` | `StateProvider`, `StateProviderProps` | react, all files above, both barrels |
| `src/state/index.ts` | barrel: every export above (types with `export type`) | the files above |
| `src/state/test-support.ts` | `mount`, `memoryStorage`; sets `IS_REACT_ACT_ENVIRONMENT` | react, react-dom/client, storage barrel (type) |
| `src/ui/DemoTimeControl.tsx` | `DemoTimeControl` | react, `../state/index.ts`, domain barrel (`HOUR_MS`, `DAY_MS`) |
| `src/main.tsx` | renders `<StateProvider><App /><DemoTimeControl /></StateProvider>` inside `StrictMode` | |
| `README.md` | new section "Demo time control" | |

`test-support.ts` is test support only (D10). The barrel does not export it, so it is never bundled.

### Local instants (`local-instant.ts`)

```ts
/** formatInstant(ms, -new Date(ms).getTimezoneOffset()). RangeError if ms is not a safe integer. */
export function toLocalInstant(ms: number): string
/** 'YYYY-MM-DDTHH:MM' local wall time -> Local_Instant, or null. Never throws. */
export function localInputToInstant(value: string): string | null
```

`localInputToInstant` matches `/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/`, builds `new Date(y, m - 1, d, h, min)`, and returns null unless `getFullYear()`, `getMonth() + 1`, `getDate()`, `getHours()` and `getMinutes()` equal the parsed parts. This one check rejects 30 February, hour 24, minute 60, a wall time inside a DST gap (the Date moves it forward an hour), and years 0..99 (the Date constructor maps them to 19xx) (D11). A repeated wall time at the end of DST resolves to whichever moment the engine picks; both are valid instants (D12).

### Clock (`clock.ts`)

```ts
export interface ClockSource { now(): number }            // epoch ms, integer
export const systemClock: ClockSource = { now: () => Date.now() }
/** [clockMs, refresh]; refresh() reads the source, stores and returns the new ms. */
export function useClockMs(source: ClockSource): readonly [number, () => number]
/** toLocalInstant of useClockMs(source)[0] (Requirement 2). */
export function useClock(source: ClockSource): string
```

`useClockMs` behaviour:

1. Initial state: `source.now()` (lazy `useState` initializer; reading a clock twice under StrictMode is harmless).
2. Effect on `[source]`: `schedule()` sets one `setTimeout` with delay `MINUTE_MS - (source.now() % MINUTE_MS) + 20`. When it fires it calls `refresh()` and `schedule()` again. The 20 ms margin keeps a timer that fires a little early from landing before the boundary, and stays inside the 1000 ms limit of 2.2 (D13).
3. The same effect adds a `visibilitychange` listener on `document`. When `document.visibilityState === 'visible'` it calls `refresh()`, clears the pending timeout and calls `schedule()` again, because browsers throttle timers in background tabs (D5).
4. Cleanup clears the timeout and removes the listener (2.4).

### Reducer (`reducer.ts`)

```ts
export type AppAction =
  | { readonly type: 'loaded'; readonly result: LoadResult; readonly now: string }
  | { readonly type: 'tick'; readonly now: string }
  | { readonly type: 'addTask'; readonly input: NewTaskInput; readonly now: string }
  | { readonly type: 'updateTask'; readonly id: TaskId; readonly patch: TaskPatch; readonly now: string }
  | { readonly type: 'deleteTask'; readonly id: TaskId; readonly now: string }
  | { readonly type: 'completeTask'; readonly id: TaskId; readonly now: string }

export function appReducer(state: AppState, action: AppAction): AppState
```

`loaded` returns `settleEnergy(action.result.state, action.now)`, `tick` returns `settleEnergy(state, action.now)`, and the four task actions return the domain function of the same name. A `switch` on `action.type` with a `never` check in `default`. The domain already returns the input reference on rejection (3.5), so the reducer adds nothing.

### Context (`context.ts`)

```ts
export const DEMO_STEPS = [
  { label: '+1 hour', ms: HOUR_MS }, { label: '+1 day', ms: DAY_MS }, { label: '+3 days', ms: 3 * DAY_MS },
] as const

export interface StateContextValue {
  readonly state: AppState
  readonly now: string                       // App_Now
  readonly ghosts: readonly Ghost[]          // deriveGhosts(state.tasks, now)
  readonly streak: number                    // computeStreak(state.history, localDate(now))
  readonly loadResult: LoadResult            // latest; never null, see D14
  readonly saveResult: SaveResult | null     // null until the first save call
  readonly savingPausedForDemo: boolean      // demoOffsetMs > 0
  readonly demoOffsetMs: number
  addTask(input: Omit<NewTaskInput, 'id'>): boolean
  updateTask(id: TaskId, patch: TaskPatch): boolean
  deleteTask(id: TaskId): boolean
  completeTask(id: TaskId): boolean
  advanceDemoTime(ms: number): void
  backToRealTime(): void
}

export const StateContext: React.Context<StateContextValue | null>
/** Throws Error('useAppState must be used inside <StateProvider>') outside a provider (6.5). */
export function useAppState(): StateContextValue
```

`DEMO_STEPS` lives in the state layer so the UI holds no time amounts of its own. One hook is enough for GT-06 to GT-08; `ghosts` and `streak` are computed with `useMemo` on `[state, now]`.

### Provider (`provider.tsx`)

```ts
export interface StateProviderProps {
  readonly children?: React.ReactNode
  readonly clock?: ClockSource            // default systemClock (2.5)
  readonly storage?: StorageLike | null   // passed to load and save; undefined = browser storage
}
export function StateProvider(props: StateProviderProps): React.JSX.Element | null
```

Internal state: `useReducer(appReducer, null, () => createInitialState(toLocalInstant(clock.now())))` as a placeholder that is never shown or saved; `loadResult: LoadResult | null` (state); `saveResult` (state); `demoOffsetMs` (state, 0); refs `started`, `stateRef` and `lastSaved`.

`appNow = toLocalInstant(clockMs + demoOffsetMs)`, memoized on both numbers.

`apply(action): boolean` (D15): computes `next = appReducer(stateRef.current, action)`, sets `stateRef.current = next`, calls `dispatch(action)` and returns `next !== before`. Every dispatch goes through `apply`, so `stateRef` always equals the state React will render, also when two actions run in one event. The reducer is pure, so running it here and again inside React gives the same result.

## Data Models

No new stored data. `AppState`, `LoadResult` and `SaveResult` come from the barrels. Demo offset, load result and save result live only in React state.

### Behaviour step by step

**Start (4.1, 4.2, D4, D14).** `useLayoutEffect(() => { if (started.current) return; started.current = true; const now = toLocalInstant(refresh()); const result = load(now, storage); setLoadResult(result); apply({ type: 'loaded', result, now }) }, [])`. StrictMode runs effect setup, cleanup and setup again on the same fiber, and refs survive that cycle, so `load` runs once. A ref guard is chosen over a module-level flag because tests mount many providers in one module, and a module flag would need a reset hook (D16). The layout effect runs before the first paint; until `loadResult` is set the provider renders `null`, so children never see the placeholder and `loadResult` is never null in the context (D14). `now` for `load` is App_Now at that moment (the offset is 0 at start), and `refresh` makes `clockMs` match it, so the following tick is a no-op.

**Tick (2.2, 2.3, 3.3).** `useEffect(() => { if (loadResult !== null) apply({ type: 'tick', now: appNow }) }, [appNow, loadResult])`. A new `appNow` comes from a clock refresh or a demo offset change. A tick whose `now` is not later than `energyUpdatedAt` returns the same reference, so the extra run after `loaded` costs nothing.

**Actions (6.2 to 6.4, D3, D8).** Each action function reads `appNow` from a ref updated on every render, so the callbacks are stable (`useCallback` with `[]`).
- `addTask(input)`: return false if `input.dueAt.endsWith('Z')`; else `apply({ type: 'addTask', input: { ...input, id: crypto.randomUUID() }, now })`.
- `updateTask(id, patch)`: return false if `typeof patch.dueAt === 'string' && patch.dueAt.endsWith('Z')`; else `apply` the action.
- `deleteTask`, `completeTask`: `apply` the action.

**Save (5.1 to 5.4, D2, D9).** `useEffect` on `[state, loadResult, demoOffsetMs]`: return if `loadResult === null`, `!loadResult.safeToSave`, `demoOffsetMs > 0`, or `state === lastSaved.current`. Otherwise `lastSaved.current = state; setSaveResult(save(state, storage))`. The `lastSaved` ref makes the StrictMode re-run and unrelated dependency changes call `save` at most once per state reference. A state that changed while saving was blocked is saved as soon as the block ends.

**Demo time (7.3, 7.6, D2).**
- `advanceDemoTime(ms)`: `refresh()` the clock, then `setDemoOffsetMs(o => o + ms)`. The new `appNow` triggers the tick effect in the same commit.
- `backToRealTime()`: `const ms = refresh(); setDemoOffsetMs(0); const result = load(toLocalInstant(ms), storage); setLoadResult(result); apply({ type: 'loaded', result, now: toLocalInstant(ms) })`. The stored text is the last real-time save, so demo-time edits are dropped. Calling `refresh` first keeps App_Now from lagging behind the loaded `energyUpdatedAt`.

**visibilitychange (2.3).** Handled inside `useClockMs` (see Clock). A refresh changes `appNow`, which ticks.

### Demo time control (`src/ui/DemoTimeControl.tsx`)

- **Open (7.1, D6):** `open` state starts as `new URLSearchParams(window.location.search).get('debug') === '1'`. A `keydown` listener on `window` toggles `open` when `event.altKey && event.shiftKey && event.code === 'KeyT'` and calls `preventDefault`. `event.code` is used because Alt+Shift changes `event.key` on macOS (D17). Escape closes the panel. When the shortcut opens it, focus moves to the first button.
- **Panel (7.2):** a `<section aria-label="Demo time control">` fixed to the top right, rounded, background `#2B2257`, text `#EDE7FF`, border `#43377F`. It shows "App time: " plus `now.slice(0, 16).replace('T', ' ')` and the offset `now.slice(-6)`, then one `<button type="button">` per `DEMO_STEPS` entry, "Back to real time" and "Close". Buttons are pills with background `#FF8A2B` and text `#3A2028` (never white on orange), and `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9B6FF]` for visible focus. Native buttons give Tab, Enter and Space for free.
- **Badge (7.4, 7.5):** while `demoOffsetMs > 0` a pill "Demo time" with background `#C9B6FF` and text `#171230` shows at the top right, also when the panel is closed. When the offset is 0 and the panel is closed the component renders `null`.

### README section (7.7)

"Demo time control": open with `?debug=1` or Alt+Shift+T; the buttons move the app clock forward by 1 hour, 1 day or 3 days; while demo time is on, a "Demo time" badge shows and nothing is saved; "Back to real time" reloads the last saved data and drops changes made during demo time.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The domain already has property tests for every domain invariant (GT-03) and the storage round trip (GT-04). The rest of this layer is React wiring and host-zone conversion, which example tests cover better. One property remains.

### Property 1: Reducer keeps every state storable

*For any* sequence of App_Reducer actions that starts with `loaded` and whose `now` values are valid and non-decreasing, every state produced by folding the sequence over `createInitialState` with `appReducer` is accepted by `validateStoredState`.

**Validates: Requirements 8.4, 3.2, 3.3, 3.4**

Generator (D18): `arbScenario` from `test-arbitraries.ts`. `runScenario(scenario)` gives steps whose `call` holds the exact domain arguments. Each call becomes one action: `settleEnergy` becomes `tick`, and the four task calls become the action of the same name with the call's `input`, `id`, `patch` and `now`. Calls whose `now` fails `parseInstant`, or is earlier than the last kept `now`, are dropped, so `now` never decreases. The fold starts with `{ type: 'loaded', result: { kind: 'empty', state: createInitialState(start), safeToSave: true }, now: start }`, where `start = formatInstant(scenario.startMs, scenario.offsetMinutes)`. The reducer state is folded on its own, independent of the scenario's states, so actions the domain rejects are part of the test.

## Error Handling

- **Save failures** (`unavailable`, `quota-exceeded`, `invalid-state`, `write-failed`): `save` never throws. The provider stores the `SaveResult` in `saveResult`, and GT-06 or GT-10 decides how to show it. The next state change tries again.
- **Storage unavailable or unsafe:** `load` returns `unavailable` or `recovered` with `safeToSave: false`. The app runs in memory with the initial state and never calls `save`, so it cannot overwrite the only copy of the data. `loadResult` tells the UI which notice to show.
- **Clock values:** `toLocalInstant` throws `RangeError` for a non-integer ms. `Date.now()` is always an integer, and test clocks must return integers. `load` throws only for an invalid `now`, which `toLocalInstant` never produces.
- **Rejected actions:** action functions return false and change nothing. The UI shows `validateTaskInput` messages itself (D8).
- **`crypto.randomUUID`:** requires a secure context. GitHub Pages (HTTPS) and `localhost` both are, and Node's global `crypto` provides it in jsdom tests.
- **Outside a provider:** `useAppState` throws an `Error` naming `<StateProvider>`.

## Testing Strategy

All tests run in jsdom with `npm test`. Component and hook tests use `createRoot` from `react-dom/client` and `act` from `react` (D7). React 19 warns unless `globalThis.IS_REACT_ACT_ENVIRONMENT = true`, which `test-support.ts` sets at import, with a `declare global { var IS_REACT_ACT_ENVIRONMENT: boolean | undefined }`. Test files use `React.createElement` instead of JSX, so they keep the `*.test.ts` pattern (D10).

`test-support.ts` provides `mount(element): { container, rerender, unmount }` (wrapped in `act`, container appended to `document.body`) and `memoryStorage(entries?, { failGet?: boolean })`, a `StorageLike` over a `Map` with `getItem` and `setItem` call counters. State tests cannot import `src/storage/fake-storage.ts` under the import rules.

| File | Cases |
|------|-------|
| `src/state/local-instant.test.ts` | For 2026-01-15T12:00Z and 2026-07-15T12:00Z: the offset written by `toLocalInstant` equals `-new Date(ms).getTimezoneOffset()`, the result never ends in `Z`, and `parseInstant(result) === ms`. A valid `datetime-local` value gives an instant whose Date local parts equal the input. `''`, `2026-02-30T10:00`, `2026-10-31T24:00`, `2026-10-31 10:00`, `2026-10-31T10:00:00` and `0099-01-01T10:00` give null. DST gap: scan 2026 hour by hour for a skipped local hour in the host zone; if one exists, its wall time gives null, else the case is skipped with `it.skipIf` (zone-agnostic, D11). |
| `src/state/clock.test.ts` | Vitest fake timers with `vi.setSystemTime` at `hh:mm:30.000`, a probe component that records `useClock(systemClock)` values. Mount emits the current instant (2.1). After `advanceTimersByTime(30_000 + 999)` a new instant with the next minute was recorded (2.2). Visibility `visible` plus `visibilitychange` emits at once without advancing timers; `hidden` emits nothing (2.3), using `Object.defineProperty(document, 'visibilityState', { configurable: true, get })`. After unmount `vi.getTimerCount()` is 0 and a `visibilitychange` records nothing (2.4). |
| `src/state/reducer.test.ts` | One test per action: `loaded` equals `settleEnergy(result.state, now)`; `tick` equals `settleEnergy(state, now)`; `addTask`, `updateTask`, `deleteTask` and `completeTask` each equal the domain function result (`toStrictEqual`). One rejection (`deleteTask` with an unknown id) returns the same reference (3.5). |
| `src/state/reducer.property.test.ts` | Property 1, `SEQUENCE_NUM_RUNS` (200) runs. |
| `src/state/provider.test.ts` | Fake `ClockSource` at a fixed integer far from system time. 4.1: mounted inside `StrictMode`, `getItem(STORAGE_KEY)` is called once. 4.2: stored state with `energyUpdatedAt` two days earlier and one haunted task gives context `state` equal to `settleEnergy(stored, now)`. 2.5: context `now` equals `toLocalInstant(fake.now())`. 5.1: an accepted `addTask` causes one `setItem` whose text parses to the context state. 5.2: storage with `failGet` (load gives `unavailable`), then `addTask`: no `setItem`. 5.3: `advanceDemoTime(DAY_MS)`, then `addTask`: no `setItem`, `savingPausedForDemo` true. 7.6: after a demo-time `addTask`, `backToRealTime()` restores the stored task list and offset 0. 1.4 and 6.4: `addTask` with a `Z` dueAt returns false, a valid one returns true. 6.5: `useAppState` outside a provider throws an Error mentioning `StateProvider`. |
| `src/ui/DemoTimeControl.test.ts` | `history.replaceState(null, '', '/?debug=1')`, mount provider (fake clock, memory storage) with `DemoTimeControl`. The panel is shown; clicking "+1 day" moves the shown App time by one day; the "Demo time" badge appears. Reset the URL afterwards. |

Property tests use fast-check with at least 100 runs and a tag comment: `// Feature: state-clock, Property 1: Reducer keeps every state storable`. Each property is one `fc.assert(fc.property(...))`.

## Delivery

Run in order and show the real output of each:

1. `npm test`
2. `npm run build`
3. `npm run lint`
4. `npm run dev` check: start `npm run dev -- --port 5173 --strictPort` as a background process, wait for "ready", run `Invoke-WebRequest http://localhost:5173/ -UseBasicParsing` and check `StatusCode` 200 and that the content contains `<div id="root">`, then stop the process.

Then one local commit, files staged by name, no push:

```
git add src/state/index.ts src/state/local-instant.ts src/state/local-instant.test.ts src/state/clock.ts src/state/clock.test.ts src/state/reducer.ts src/state/reducer.test.ts src/state/reducer.property.test.ts src/state/context.ts src/state/provider.tsx src/state/provider.test.ts src/state/test-support.ts src/ui/DemoTimeControl.tsx src/ui/DemoTimeControl.test.ts src/main.tsx README.md .kiro/specs/local-storage/tasks.md .kiro/specs/local-storage/tasks.meta.json .kiro/specs/state-clock/.config.kiro .kiro/specs/state-clock/requirements.md .kiro/specs/state-clock/design.md .kiro/specs/state-clock/tasks.md .kiro/specs/state-clock/tasks.meta.json
git commit -m "GT-05: add state reducer, clock and demo time control"
```

## Decisions

| ID | Decision (decided by Kiro) | Reason |
|----|----------------------------|--------|
| D10 | Tests use `React.createElement`, not JSX, and share `src/state/test-support.ts` (not in the barrel). | Keeps the `*.test.ts` pattern from structure.md and avoids repeating act and storage setup. |
| D11 | `localInputToInstant` validates by building a local Date and comparing its parts; the DST gap test runs only if the host zone has a gap. | One check covers invalid dates, gaps and two-digit years; CI zones vary and changing `TZ` is out of scope. |
| D12 | A repeated wall time at the end of DST resolves to the engine's choice. | Both moments are valid instants and the difference is one hour once a year. |
| D13 | The minute timer fires 20 ms after the boundary. | An early timer would emit the old minute; 20 ms is well inside 1000 ms. |
| D14 | The provider renders `null` until the first load, and loads in `useLayoutEffect`. | No flash of an empty state, and `loadResult` is never null for consumers. |
| D15 | Action functions run the reducer on a ref to learn acceptance, then dispatch the same action. | Gives the boolean of 6.4 synchronously with the action set fixed by 3.1; the reducer is pure, so the double run is safe. |
| D16 | The load-once guard is a ref, not a module-level flag. | Refs survive StrictMode's effect re-run; a module flag would leak between test mounts. |
| D17 | Alt+Shift+T is matched by `event.code === 'KeyT'`. | `event.key` differs on macOS with Alt held. |
| D18 | Property 1 reuses `arbScenario` and `runScenario` and drops calls with invalid or decreasing `now`. | Reuses tested generators that already reach boundaries, ghosts and streak bonuses. |

## Notes for review

- D14: until the first load nothing inside the provider renders. Load is synchronous and runs before paint, so this should be invisible.
- D15: the reducer runs twice per user action (once in the action function, once in React). Cost is small at this data size.
- D9 and D13 together: about one localStorage write per minute while the page is open.
- `DEMO_STEPS` sits in `src/state/context.ts` so the UI holds no time amounts. Check that this placement is acceptable.
- The GT-06 conflict from requirements.md still stands: the domain rejects a past `dueAt`; demo time is the workaround until a developer decision.
