# Requirements Document

## Introduction

This spec (backlog item GT-05) covers the state layer of Ghost Tasks in `src/state/`: one reducer plus a React Context that owns the AppState, a clock that ticks once a minute and accepts fake time, settling energy once on start, saving after every change, and local-offset instants. It also covers the minimum wiring: the provider around `<App/>` in `src/main.tsx`, one hidden Demo_Time_Control in `src/ui/`, and a short README section.

Out of scope: task list and forms (GT-06), graveyard and ghosts (GT-07), energy and streak display (GT-08), any change to `src/domain/` or `src/storage/`, and new dependencies.

Delivery (for the task phase): `npm test`, `npm run build`, `npm run lint` and `npm run dev` (start, HTTP 200, stop) are run and their output shown; one local commit "GT-05: add state reducer, clock and demo time control" with files staged by name, including the uncommitted tracker files `.kiro/specs/local-storage/tasks.md`, `.kiro/specs/local-storage/tasks.meta.json` and this spec's tracker files; no push.

## Glossary

- **State_Layer**: the TypeScript files under `src/state/`. Imports only `src/domain/index.ts` (Domain_Barrel) and `src/storage/index.ts` (Storage_Index).
- **App_Reducer**: the pure reducer function of the State_Layer; its state is an AppState.
- **State_Provider**: the React component of the State_Layer that holds the App_Reducer, the clock and the save logic, and publishes the State_Context.
- **State_Context**: the React Context value published by the State_Provider.
- **Clock_Source**: an object that returns the current time in epoch milliseconds; the default reads the system time, tests pass a fake.
- **useClock**: the hook of the State_Layer that emits the current time as a Local_Instant.
- **Local_Instant**: an instant string written by `formatInstant(ms, offset)` where offset is the user's local UTC offset at `ms` in minutes (for example `+09:00`); never the `Z` form.
- **Real_Now**: the Clock_Source time as a Local_Instant.
- **Demo_Offset**: a non-negative number of milliseconds added to the Clock_Source time; 0 means real time.
- **App_Now**: the Clock_Source time plus the Demo_Offset, as a Local_Instant. Every `now` the State_Layer passes to the domain or to storage is App_Now, except the reload in Requirement 7.6.
- **Datetime_Local_Value**: a string `YYYY-MM-DDTHH:MM` as produced by an HTML `datetime-local` input.
- **Load_Result**, **Save_Result**: the `LoadResult` and `SaveResult` types of the Storage_Index.
- **Demo_Time_Control**: the hidden React component in `src/ui/` that changes the Demo_Offset.

## Requirements

### Requirement 1: Local instants

**User Story:** As a student, I want every stored time written with my own UTC offset, so that "today" in the domain is my local day.

#### Acceptance Criteria

1. WHEN given an integer epoch millisecond value, THE State_Layer SHALL return the Local_Instant for that value, with the offset equal to `-new Date(ms).getTimezoneOffset()` minutes.
2. WHEN given a valid Datetime_Local_Value that names an existing local wall time, THE State_Layer SHALL return the Local_Instant of that wall time.
3. IF a string is not a valid Datetime_Local_Value, or names a local wall time that does not exist (for example inside a daylight-saving gap), THEN THE State_Layer SHALL return null without throwing.
4. IF a `dueAt` passed to the add or update action function ends in `Z`, THEN THE State_Layer SHALL reject the action (D3).

### Requirement 2: Clock

**User Story:** As a student, I want ghosts and energy to follow the real time while the page is open, so that I see a ghost appear without reloading.

#### Acceptance Criteria

1. WHEN useClock mounts, THE useClock hook SHALL emit the current Local_Instant of its Clock_Source.
2. WHEN the Clock_Source time passes a minute boundary, THE useClock hook SHALL emit a new Local_Instant within 1000 ms of that boundary.
3. WHEN the document `visibilitychange` event fires and the document is visible, THE useClock hook SHALL emit a new Local_Instant at once (D5).
4. WHEN useClock unmounts, THE useClock hook SHALL stop all of its timers and event listeners.
5. WHERE a fake Clock_Source is given to the State_Provider, THE State_Provider SHALL read the time only from that Clock_Source.

### Requirement 3: Reducer

**User Story:** As a developer, I want one pure reducer whose actions carry their own time, so that state changes are testable without a clock.

#### Acceptance Criteria

1. THE App_Reducer SHALL support exactly these actions: `loaded` (a Load_Result and a `now`), `tick` (a `now`), `addTask` (a NewTaskInput with a caller-made id, and a `now`), `updateTask` (an id, a TaskPatch, a `now`), `deleteTask` (an id, a `now`) and `completeTask` (an id, a `now`).
2. WHEN the App_Reducer receives `loaded`, THE App_Reducer SHALL return `settleEnergy(loadResult.state, now)`.
3. WHEN the App_Reducer receives `tick`, THE App_Reducer SHALL return `settleEnergy(state, now)`.
4. WHEN the App_Reducer receives `addTask`, `updateTask`, `deleteTask` or `completeTask`, THE App_Reducer SHALL return the result of the domain function of the same name called with the action's arguments.
5. IF the domain function rejects an action and returns its input state, THEN THE App_Reducer SHALL return the same state reference.
6. THE App_Reducer SHALL read no clock, storage, window or document, and generate no ids.

### Requirement 4: Start

**User Story:** As a student, I want my saved tasks loaded and my energy brought up to date when I open the app, so that the meter is right at once.

#### Acceptance Criteria

1. WHEN the page starts, THE State_Provider SHALL call `load(App_Now)` exactly once, including under React StrictMode in development (D4).
2. WHEN the load returns, THE State_Provider SHALL dispatch `loaded` with that Load_Result and the same App_Now, so energy is settled exactly once on start.
3. THE State_Provider SHALL keep the latest Load_Result and expose it in the State_Context.

### Requirement 5: Saving

**User Story:** As a student, I want every change saved at once, so that closing the tab loses nothing.

#### Acceptance Criteria

1. WHEN the AppState held by the State_Provider changes to a new reference, THE State_Provider SHALL call `save(state)` once with that AppState.
2. IF the latest Load_Result has `safeToSave` false, THEN THE State_Provider SHALL not call `save` until a later Load_Result has `safeToSave` true.
3. WHILE the Demo_Offset is greater than 0, THE State_Provider SHALL not call `save` (D2).
4. WHEN `save` returns, THE State_Provider SHALL expose that Save_Result in the State_Context as the latest Save_Result.

### Requirement 6: Context API

**User Story:** As a GT-06 to GT-08 UI developer, I want one hook that gives me state, time and actions, so that components hold no business rules.

#### Acceptance Criteria

1. THE State_Context SHALL provide the AppState, App_Now, `deriveGhosts` of the AppState at App_Now, `computeStreak` of the history with today `localDate(App_Now)`, the latest Load_Result, the latest Save_Result, and whether saving is paused for demo time.
2. THE State_Context SHALL provide the action functions add, update, delete and complete, each of which dispatches its App_Reducer action with App_Now.
3. WHEN the add action function is called, THE State_Layer SHALL create the task id with `crypto.randomUUID()`.
4. WHEN an action function is called, THE State_Layer SHALL return true if the domain accepted the action and false if the domain rejected it.
5. WHEN a component reads the State_Context outside a State_Provider, THE State_Layer SHALL throw an Error that names the missing provider.

### Requirement 7: Demo time control

**User Story:** As a demo presenter, I want a hidden control that moves time forward, so that I can show ghosts appear and grow in a 3-minute video.

#### Acceptance Criteria

1. WHEN the page URL has the query parameter `debug=1`, or the user presses Alt+Shift+T, THE Demo_Time_Control SHALL open (D6).
2. WHILE open, THE Demo_Time_Control SHALL show App_Now and the buttons "+1 hour", "+1 day", "+3 days" and "Back to real time", all reachable and usable with the keyboard with visible focus.
3. WHEN a forward button is pressed, THE State_Provider SHALL add that amount to the Demo_Offset and dispatch `tick` with the new App_Now at once.
4. WHILE the Demo_Offset is greater than 0, THE Demo_Time_Control SHALL show a visible "Demo time" badge, also when the control is closed.
5. WHILE the Demo_Offset is 0, THE Demo_Time_Control SHALL render nothing when closed.
6. WHEN "Back to real time" is pressed, THE State_Provider SHALL set the Demo_Offset to 0, call `load(Real_Now)` and dispatch `loaded` with the result, discarding changes made during demo time (D2).
7. THE README SHALL contain a section that explains how to open the Demo_Time_Control and that demo time is never saved.

### Requirement 8: Wiring and tests

**User Story:** As a developer, I want the provider wired in and the required tests present, so that GT-06 can start on a checked base.

#### Acceptance Criteria

1. THE `src/main.tsx` module SHALL render `<App/>` and the Demo_Time_Control inside the State_Provider.
2. THE State_Layer tests SHALL include one unit test per App_Reducer action, unit tests of Requirement 1, clock tests with Vitest fake timers, and provider tests for Requirements 4.1, 4.2, 5.1, 5.2, 5.3 and 7.6.
3. THE UI tests SHALL include one component test of the Demo_Time_Control (opens with `debug=1`, "+1 day" moves App_Now, the badge shows).
4. FOR ALL action sequences with non-decreasing `now`, applying them to `createInitialState` with the App_Reducer SHALL give a state that `validateStoredState` accepts (property test).
5. THE provider and component tests SHALL use `createRoot` from `react-dom/client` and `act` from `react` in jsdom, with no new dependency (D7).

## Decisions

| ID | Decision (decided by Kiro) | Reason |
|----|----------------------------|--------|
| D1 | Local_Instant = `formatInstant(ms, -new Date(ms).getTimezoneOffset())`, built in the State_Layer. | The brief forbids `Z`; Date may be used outside `src/domain/`, and formatInstant already writes offsets. |
| D2 | While Demo_Offset > 0 saving is paused and a "Demo time" badge shows; "Back to real time" reloads with `load(Real_Now)`, dropping demo-time changes. | Saving future `energyUpdatedAt` and history into real data would stop decay until real time caught up and file counts under future days. |
| D3 | Add and update reject a `dueAt` that ends in `Z` (action function returns false). | Enforces the brief's "every dueAt carries the local offset" at the single entry point; `+00:00` stays valid for UTC users. |
| D4 | `load` runs once per page start, outside a StrictMode double-invoked initializer. | `load` writes backups and removes the key; a second call would report `empty` and hide the recovery notice. |
| D5 | useClock aligns to minute boundaries and also emits on `visibilitychange` to visible. | A laptop waking from sleep or a background tab settles at once instead of up to a minute late. |
| D6 | Demo_Time_Control opens with `?debug=1` (no routing) or Alt+Shift+T; forward only. | Works on phones (URL) and keyboards; Alt+Shift+T does not collide with text typing; the brief asks only for forward. |
| D7 | Provider tests use `react-dom/client` + `act`, not @testing-library. | Adding a dependency needs developer approval; React 19 supports this directly. |
| D8 | Action functions return a boolean accepted flag; the UI shows `validateTaskInput` messages itself. | Keeps validation text in the UI and business rules in the domain. |
| D9 | A `tick` that changes `energyUpdatedAt` counts as a change and is saved (about one write per minute). | "Save after every change" with no special case; the stored text is small. |

## Notes for review

- D2: edits made during demo time are discarded on "Back to real time". Check this is acceptable for the demo video.
- Conflict for GT-06: the domain `addTask` rejects a past `dueAt` (`due-in-past` in `validateTaskInput`), but the GT-06 brief allows past due times for demos. GT-05 does not change the domain; demo time gives a workaround (add a task, then "+1 day"). GT-06 needs a developer decision.
- D3 and D6 (the `Z` guard and the Alt+Shift+T shortcut) are judgement calls.
- D9: about one localStorage write per minute while the page is open.
