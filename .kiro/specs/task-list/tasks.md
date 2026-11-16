# Implementation Plan: task-list (GT-06)

## Overview

This plan builds the Task_Screen in TypeScript, following the file layout,
signatures, behaviour and test strategy of `design.md`. Work goes bottom-up:
the state-layer additions (local input helpers, Demo_Mode and
`addTaskBackdated`), then the pure UI helpers with their unit and property
tests, then the shared classes, the test-only dialog polyfill and `Modal`,
then the cards, the list, the form and the delete dialog, and last `App.tsx`
with its component tests and the source scan. Each implementation task writes
its own tests. Checkpoints sit between these groups and are part of the
dependency graph, so they all run before the final verification and the
commit.

## Plan-wide rules

- Scope: the files listed in the final commit task (8.2). No file under
  `src/domain/` or `src/storage/` changes. `requirements.md`, `design.md`,
  `.config.kiro` and the steering files are not edited.
- No new dependencies. `package.json` and `package-lock.json` stay unchanged.
  Component tests use `React.createElement` and `mount` from
  `src/state/test-support.ts`.
- Strict TypeScript. No `any`. Relative imports with the `.ts` or `.tsx`
  extension, `import type` for type-only imports.
- Import rules (structure.md): `src/App.tsx` and non-test files under
  `src/ui/` import only `react`, sibling UI files, `src/state/index.ts` and
  `src/domain/index.ts`. Non-test files under `src/state/` keep the GT-05
  rules. Test files may also import `src/state/test-support.ts`,
  `src/ui/test-dom.ts`, `src/domain/test-arbitraries.ts`, `vitest` and
  `fast-check`.
- User text is rendered only as React text. No `dangerouslySetInnerHTML`, no
  network requests.
- All demo-only code (Demo_Mode, `enableDemoMode`, `addTaskBackdated`, the
  demo checkbox and their tests) carries the comment marker
  `DEMO-ONLY (GT-06 D1)`.
- The dialog polyfill in `src/ui/test-dom.ts` is test-only. No production
  file imports it (checked by the scan test in 6.3).
- Every task runs the commands it names and shows the real command output. A
  test or check is never reported as passing unless it was run.
- If a test fails, fix the implementation. Never weaken, skip or delete a test
  to make it pass. If the failure suggests the spec itself is wrong, stop and
  ask the developer.
- No commits, except in the last task (8.2). Never push, never amend.

## Tasks

- [x] 1. State layer additions
  - [x] 1.1 Add local input helpers to `src/state/local-instant.ts`
    - `instantToLocalInput(instant)`: `'YYYY-MM-DDTHH:MM'` of a Valid_Instant in the host zone, or null (D14)
    - `nextFullHourInput(now)`: next full local hour strictly after `now` (`new Date(ms)`, `setMinutes(60, 0, 0)`), or `''` when `now` is invalid (D7)
    - Re-export both from `src/state/index.ts`
    - Extend `src/state/local-instant.test.ts`: `instantToLocalInput` of a known instant; `nextFullHourInput` at 15:20 and at 15:00 both give 16:00; an invalid `now` gives `''`
    - Create `src/state/local-instant.property.test.ts` with one `fc.assert` per property, `{ numRuns: NUM_RUNS }`, each preceded by `// Feature: task-list, Property <n>: <title>`
    - **Property 3: Local input round trip**
    - **Property 4: Next full hour**
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state/local-instant` and show the real output
    - _Requirements: 5.1, 6.1_
    - _Properties: P3, P4_

  - [x] 1.2 Add Demo_Mode and `addTaskBackdated` (all marked `DEMO-ONLY (GT-06 D1)`)
    - `src/state/context.ts`: `StateContextValue` gains `demoMode`, `enableDemoMode()` and `addTaskBackdated(input)` as in the design's "State layer changes"
    - `src/state/provider.tsx`: `demoMode` state with a stable, idempotent `enableDemoMode`; `addTaskBackdated` reads `appNowRef.current`, returns false for a `dueAt` ending in `Z` or unparsable, calls the normal `addTask` when `dueAt` is not earlier than App_Now (9.5), otherwise applies `addTask` with `now: input.dueAt` and, if accepted, `tick` with App_Now, and returns the add result (9.4, D12); the reducer action list does not change
    - `src/ui/DemoTimeControl.tsx`: the effect on `open` calls `enableDemoMode()` when `open` is true (D3)
    - Extend `src/state/provider.test.ts` with a marked `describe` block: a backdated add two days in the past gives one ghost of kind `phantom` and `createdAt === dueAt`; a future `dueAt` behaves as `addTask`; a `Z` `dueAt` returns false and changes nothing; `enableDemoMode` sets `demoMode` to true
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state src/ui/DemoTimeControl` and show the real output
    - _Requirements: 9.4, 9.5, 9.6_
    - _Properties: none_

- [x] 2. Pure UI helpers
  - [x] 2.1 Create `src/ui/order.ts` with `src/ui/order.property.test.ts`
    - `compareTasks` (dueAt ms, then createdAt ms, then id; `?? 0` fallback for an unparsable date) and `groupTasks(tasks, now)` splitting by `taskStatus` into `open` and `completed`, each sorted (D4)
    - **Property 1: Grouping and order**, tagged `// Feature: task-list, Property 1: Grouping and order`, `{ numRuns: NUM_RUNS }`, tasks from `../domain/test-arbitraries.ts`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/order` and show the real output
    - _Requirements: 2.1, 2.2_
    - _Properties: P1_

  - [x] 2.2 Create `src/ui/format.ts` with `src/ui/format.test.ts` and `src/ui/format.property.test.ts`
    - `durationText`, `statusLine(task, now)` and `dueLabel(dueAt, now)` as in the design's "Pure UI helpers" (D6, D15, D18); `dueLabel` adds the year only when it differs from App_Now's local year
    - Unit tests: "Due now", "Due in 1 hour", "4 days overdue" with tone `overdue`, "Done on time", "Done late (exorcised)", singular "1 minute", a `dueLabel` with and without the year
    - **Property 2: Status text model**, tagged and run with `{ numRuns: NUM_RUNS }`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/format` and show the real output
    - _Requirements: 3.1, 3.2, 3.3, 3.4_
    - _Properties: P2_

  - [x] 2.3 Create `src/ui/messages.ts` and `src/ui/form-logic.ts` with `src/ui/form-logic.test.ts` and `src/ui/form-logic.property.test.ts`
    - `messages.ts`: `ERROR_MESSAGES` built from `TITLE_MAX_LENGTH` and `SUBJECT_MAX_LENGTH`, `ERROR_FIELD`, `SAVE_FAILED_MESSAGE`, `HAUNTED_DUE_NOTE`, `fieldMessages` (7.1)
    - `form-logic.ts`: `valuesOf`, `checkNew(values, now, allowPast)` and `checkEdit(task, values, now)` as in the design (D9, D21); uses `localInputToInstant` and `instantToLocalInput` from `../state/index.ts`
    - Unit tests: the five messages with 80 and 40; `fieldMessages` maps each error to its field; `checkEdit` of `valuesOf(task)` gives `{}`
    - **Property 5: New-task check matches domain validation**
    - **Property 6: Edit patch holds exactly the changed fields**
    - Each property in its own `fc.assert`, tagged, `{ numRuns: NUM_RUNS }`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/form-logic` and show the real output
    - _Requirements: 5.2, 6.2, 6.3, 6.4, 7.1, 7.3, 9.3_
    - _Properties: P5, P6_

- [x] 3. Checkpoint: state additions and helpers
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/state src/ui` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Shared UI pieces
  - [x] 4.1 Create `src/ui/classes.ts`, `src/ui/test-dom.ts` and `src/ui/Modal.tsx`
    - `classes.ts`: `FOCUS_RING`, `PILL`, `CARD`, `INPUT`, `ADD_BUTTON` and the dialog class string from the design's "Visual Specification" (D19, D22)
    - `test-dom.ts` (test-only, D20): `installDialogPolyfill()` only when `showModal` is missing; `pressEscape(dialog)`; `typeInto(input, value)`; `buttonNamed(root, name)`
    - `Modal.tsx`: `<dialog aria-labelledby onClose>`; on mount `if (!el.open) el.showModal()` then `initialFocus.current?.focus()` (10.2, StrictMode guard)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 10.1, 10.2_
    - _Properties: none_

- [x] 5. Task components
  - [x] 5.1 Create `src/ui/TaskCard.tsx` and `src/ui/TaskList.tsx`
    - `TaskCard`: `<li>` with title, subject when not empty, `<time dateTime={dueAt}>{dueLabel}</time>`, Status_Text with blush `#FF9EB5` when tone is `overdue`; Complete, Edit and Delete for Open_Tasks, only Delete for Completed_Tasks; accessible names such as "Complete <title>" (3.5 to 3.7)
    - `TaskList`: `<h2 tabIndex={-1}>Tasks</h2>` on `headingRef`; the empty texts of 4.1 and 4.2; `<ul>` of open cards; closed `<details>` with `<summary>Done (n)</summary>` (D5)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 2.1, 2.2, 3.1, 3.5, 3.6, 3.7, 4.1, 4.2, 10.1, 10.6_
    - _Properties: none_

  - [x] 5.2 Create `src/ui/TaskForm.tsx` and `src/ui/DeleteDialog.tsx`
    - `TaskForm` follows the design's "Behaviour" (add form, edit form, demo checkbox, messages): `<form noValidate>` inside `Modal`, labelled Title, Subject and Due (`datetime-local`), no `maxLength` (D10); add defaults from `nextFullHourInput(now)`; errors shown per field with `aria-invalid`, `aria-describedby` and `aria-live="polite"`, focus on the first invalid field (D16); `SAVE_FAILED_MESSAGE` when an action returns false (D8); Due disabled with `HAUNTED_DUE_NOTE` for a haunted task; the checkbox "Allow past due time (demo)" only when `mode.kind === 'add' && demoMode`, marked `DEMO-ONLY (GT-06 D1)`
    - `DeleteDialog`: the text of 8.1 with `\u201C` and `\u201D` escapes (D17), Cancel (initial focus) and Delete; Delete calls `deleteTask` then `onDeleted` before closing
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 7.2, 8.1, 8.2, 8.3, 9.1, 9.2, 9.3, 10.2, 10.4, 10.6_
    - _Properties: none_

- [x] 6. Task_Screen
  - [x] 6.1 Replace `src/App.tsx` and add the first part of `src/App.test.ts`
    - `App.tsx` with the layout of the design: heading, empty `scene` and `status-row` slots (D2, D13), `TaskList`, the fixed Add_Button, and the dialog union; `openerRef`, `focusAfter` and `headingRef` handle focus as in "Opening", "Complete" and "Closing" (8.4, 8.5, 10.3); a vanished edit or delete task closes its dialog and focuses the heading
    - `index.html`: add `viewport-fit=cover` to the viewport meta; nothing else changes
    - `App.test.ts` with `installDialogPolyfill()` in `beforeAll`, a fake `ClockSource`, `memoryStorage` seeded with `JSON.stringify(state)` under `'ghost-tasks:v1'` from domain functions; cases: order of open tasks with a completed task inside a closed Done_Group; both empty texts; add with an empty title shows "Give your task a title." with `aria-invalid`, then a valid add closes the dialog and lists the task; Complete shows "Done on time" and focuses the heading
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/App` and show the real output
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 4.1, 4.2, 5.3, 5.4, 8.4, 8.5, 10.3, 11.1_
    - _Properties: none_

  - [x] 6.2 Add the remaining cases to `src/App.test.ts`
    - Edit of a haunted task: Due disabled, `HAUNTED_DUE_NOTE` shown, a title change is saved and `dueAt` is unchanged
    - Delete: Cancel (and `pressEscape`) keeps the task and returns focus to the opener; Delete removes it and focuses the heading
    - Demo checkbox (marked `DEMO-ONLY (GT-06 D1)`): absent without debug; with `history.replaceState(null, '', '/?debug=1')` and `DemoTimeControl` mounted it is present and unchecked; checking it and adding a task one day in the past creates a ghost and shows "1 day overdue"; reset the URL afterwards
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/App` and show the real output
    - _Requirements: 6.4, 8.1, 8.2, 8.3, 9.1, 9.2, 9.3, 10.3, 11.1_
    - _Properties: none_

  - [x] 6.3 Create `src/ui/ui-scan.test.ts`
    - Reads `src/App.tsx` and `src/ui/*.ts(x)` raw with `import.meta.glob`; every non-test file imports only `react`, sibling UI files, `src/state/index.ts` and `src/domain/index.ts`; no file contains `dangerouslySetInnerHTML`; no non-test file imports `test-dom.ts` or `test-support.ts`
    - Each file holding demo-only code (`src/state/context.ts`, `src/state/provider.tsx`, `src/state/provider.test.ts`, `src/ui/DemoTimeControl.tsx`, `src/ui/TaskForm.tsx`, `src/App.test.ts`) contains `DEMO-ONLY (GT-06 D1)`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/ui-scan` and show the real output
    - _Requirements: 9.6, 10.6_
    - _Properties: none_

- [x] 7. Checkpoint: full suite
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run` and show the real output. Ensure all tests pass, including the domain, storage and state suites and their source scans, ask the user if questions arise.

- [ ] 8. Final verification and commit
  - [x] 8.1 Run the full verification commands
    - Run, in this order, `npm test`, `npm run build` and `npm run lint`, and show the real output of each
    - Dev server: start `npm run dev` with `control_pwsh_process` (action `start`), read its output for the `Local:` URL (normally `http://localhost:5173/`), run `Invoke-WebRequest -Uri <url> -UseBasicParsing` and show that `StatusCode` is `200` and the content contains `<div id="root"></div>`
    - Headless Edge: create a fresh user-data-dir `$env:TEMP\gt06-edge-<random>`; start the installed `msedge.exe` as a background process with `--headless=new --remote-debugging-port=<free port> --user-data-dir=<that dir> --no-first-run --window-size=360,800 about:blank`; get the page's `webSocketDebuggerUrl` from `http://127.0.0.1:<port>/json/list`; drive it over the DevTools protocol with `System.Net.WebSockets.ClientWebSocket` from a helper script kept in `%TEMP%` (never in the repo)
    - Over the protocol: `Emulation.setDeviceMetricsOverride` to width 360, `Page.navigate` to the Local URL, then `Runtime.evaluate` to (a) check the body text contains "No tasks yet. The graveyard is quiet tonight."; (b) click `button[aria-label="Add task"]`, check a `dialog[open]` exists, set the Title with the native value setter and an `input` event, submit with `requestSubmit()`, then check one `li` contains the title and a "Due in" Status_Text; also check `document.documentElement.scrollWidth <= 360` (1.3); (c) `Page.captureScreenshot`, save the PNG to `%TEMP%\gt06-360.png` and report the path. Show the real evaluated values
    - Clean up: stop Edge (only `msedge.exe` processes whose command line contains the temporary user-data-dir, found with `Get-CimInstance Win32_Process`), stop the dev server with `control_pwsh_process` (action `stop`), show with `list_processes` and a repeated `Get-CimInstance` query that both are stopped, then delete only the temporary user-data-dir and the helper script and show they are gone
    - If the dev server or Edge cannot be started or checked, say so explicitly in the report, show what was tried, and leave that check for the developer
    - If any command fails, fix the cause inside the scope of this plan and rerun from `npm test`; report done only when all pass
    - Run `git diff --stat -- package.json package-lock.json src/domain src/storage` and show that it is empty
    - _Requirements: 1.3, 4.1, 5.4, 11.2_
    - _Properties: P1, P2, P3, P4, P5, P6 (full suite)_

  - [-] 8.2 Make the single local commit
    - Run `git status` and show the output
    - Check that every file below exists; if one is missing (for example `tasks.meta.json`), stop and report it instead of committing
    - Stage by name only (no `git add -A`, no `git add .`), exactly these 36 files:
      - `src/state/local-instant.ts`, `src/state/local-instant.test.ts`, `src/state/local-instant.property.test.ts`, `src/state/index.ts`, `src/state/context.ts`, `src/state/provider.tsx`, `src/state/provider.test.ts`
      - `src/ui/DemoTimeControl.tsx`, `src/ui/order.ts`, `src/ui/order.property.test.ts`, `src/ui/format.ts`, `src/ui/format.test.ts`, `src/ui/format.property.test.ts`, `src/ui/messages.ts`, `src/ui/form-logic.ts`, `src/ui/form-logic.test.ts`, `src/ui/form-logic.property.test.ts`, `src/ui/classes.ts`, `src/ui/test-dom.ts`, `src/ui/Modal.tsx`, `src/ui/TaskCard.tsx`, `src/ui/TaskList.tsx`, `src/ui/TaskForm.tsx`, `src/ui/DeleteDialog.tsx`, `src/ui/ui-scan.test.ts`
      - `src/App.tsx`, `src/App.test.ts`, `index.html`
      - `.kiro/specs/state-clock/.config.kiro`, `.kiro/specs/state-clock/tasks.md`, `.kiro/specs/state-clock/tasks.meta.json`
      - `.kiro/specs/task-list/.config.kiro`, `.kiro/specs/task-list/requirements.md`, `.kiro/specs/task-list/design.md`, `.kiro/specs/task-list/tasks.md`, `.kiro/specs/task-list/tasks.meta.json`
    - Run `git diff --cached --name-only` and show it; if anything else is staged, or a listed file is not staged, stop without committing and report it
    - Run `git commit -m "GT-06: add task list, forms and demo past-due option"`, then `git log -1 --stat` and `git status`, and show the real output
    - Do not push and do not amend. The task tracker may change `tasks.md` or `tasks.meta.json` after the commit; the final report lists those changes from `git status`, and nobody amends the commit
    - _Requirements: 11.3_
    - _Properties: none_

## Notes

- No task in this plan is optional. Every test file in the design's Testing
  Strategy table and Properties 1 to 6 are required.
- To keep the plan compact, each property test is written in the task that
  implements the helper it checks; each property still gets its own
  `fc.assert` and tag.
- Checkpoints 3 and 7 are in the dependency graph, each in its own wave,
  before the final verification (8.1) and the commit (8.2). Parent task ids
  that only group sub-tasks (1, 2, 4, 5, 6 and 8) are not in the graph.
- `src/App.test.ts` is written by 6.1 and 6.2 in different waves; 6.2 adds a
  separate `describe` block and reuses the helpers from 6.1.
- `classes.ts`, `test-dom.ts`, `Modal.tsx`, `TaskCard.tsx`, `TaskList.tsx`,
  `TaskForm.tsx` and `DeleteDialog.tsx` have no test file of their own; the
  `App.test.ts` cases in 6.1 and 6.2 cover them, as the design's Testing
  Strategy table plans.
- The Edge check in 8.1 replaces the design's `--dump-dom` idea, which printed
  nothing on this machine; it uses the DevTools protocol as in GT-05 and
  resolves the design's open choice by adding the task through the UI in a
  fresh temporary profile, so no real profile data is touched.
- Parallel tasks in the same wave may see each other's half-finished files in
  `npx tsc`; rerun the type check after the wave if it fails for that reason.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.1", "2.2"] },
    { "id": 1, "tasks": ["2.3"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["5.1", "5.2"] },
    { "id": 5, "tasks": ["6.1"] },
    { "id": 6, "tasks": ["6.2", "6.3"] },
    { "id": 7, "tasks": ["7"] },
    { "id": 8, "tasks": ["8.1"] },
    { "id": 9, "tasks": ["8.2"] }
  ]
}
```
