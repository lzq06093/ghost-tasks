# Implementation Plan: Mobile and Accessibility (GT-09)

## Overview

Build the two pure helpers and their tests first, then the StorageNotice and OverdueAnnouncer components, the DemoPill header row and the App wiring, then run the commands, then the headless Edge checks, and end with one local commit. All code is TypeScript in `src/ui/` and `src/App.tsx`. No file in `src/domain/`, `src/storage/` or `src/state/` changes, and no dependency is added (Requirement 4.8).

## Tasks

- [x] 1. Pure helpers and their tests
  - [x] 1.1 Create `src/ui/storage-notice.ts` and `src/ui/overdue-announcement.ts`
    - `storage-notice.ts`: `NoticeLoadKind`, the four text constants, `recoveredText(backupKey)` and `storageNoticeText(loadKind, backupKey, saveFailed)` with the priority order from the design (D2); no imports at all
    - `overdue-announcement.ts`: `overdueAnnouncementText(previous, current)` with `previous` a `ReadonlySet<TaskId>` and `current` a `ReadonlyMap<TaskId, string>` (D17); the only import is `type TaskId` from `../domain/index.ts`
    - Both pure: no clock, storage, window or document access
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.8, 2.1, 2.3, 4.1_
  - [x] 1.2 Write property test for silence when nothing is new
    - **Property 1: Silence exactly when nothing is new**
    - **Validates: Requirements 2.3, 4.1**
    - In `src/ui/overdue-announcement.property.test.ts`, `{ numRuns: 100 }`, tagged `Feature: mobile-accessibility, Property 1: Silence exactly when nothing is new`; ids from `fc.uniqueArray`
  - [x] 1.3 Write property test for one new id
    - **Property 2: One new id names its task**
    - **Validates: Requirements 2.1, 4.1**
    - Same file, `{ numRuns: 100 }`, tagged with Property 2; titles from `fc.string()` plus fixed samples with `<b>` and quotes
  - [x] 1.4 Write property test for two or more new ids
    - **Property 3: Two or more new ids give the count**
    - **Validates: Requirements 2.1, 4.1**
    - Same file, `{ numRuns: 100 }`, tagged with Property 3; previous sets also contain ids removed from current
  - [x] 1.5 Write property test for the notice priority
    - **Property 4: The highest-priority notice, with the full key**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.6, 1.8**
    - In `src/ui/storage-notice.property.test.ts`, `{ numRuns: 100 }`, tagged with Property 4; compare with a priority table written in the test; keys include null, long strings, quotes and markup
  - [x] 1.6 Write example tests in `src/ui/storage-notice.test.ts` and `src/ui/overdue-announcement.test.ts`
    - Storage notice: one example per criterion 1.1 to 1.4 and 1.8, the priority pairs of 1.6, and the key `ghost-tasks:corrupt:2026-10-31T12:00:00.000+09:00` shown in full
    - Overdue announcement: one new id, three new ids, only removals, an unchanged set
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.8, 2.1, 2.3, 4.1_

- [x] 2. Components, header row and wiring
  - [x] 2.1 Create the components and move the Demo_Pill
    - `src/ui/StorageNotice.tsx`: reads `loadResult` and `saveResult` from `useAppState()`, maps them to plain values, renders the always-present `role="status"` wrapper (`data-slot="storage-notice"`, no padding or margin) and the `<p>` with the `NOTICE` classes only when the text is not empty; no button, no timer (D4, D15, D16)
    - `src/ui/OverdueAnnouncer.tsx`: reads `ghosts`, `state.tasks` and `loadResult`; ref with previous ids and load key compared with `Object.is`; baseline on first render and on a new Load_Result; text in a `<span>` keyed by a growing token inside an `sr-only` `role="status"` `<p>` (`data-slot="overdue-announcer"`) (D11)
    - `src/ui/DemoTimeControl.tsx`: export `DemoPill` (the "Demo time" span while `demoOffsetMs > 0`, same classes); `DemoTimeControl` renders only the panel and returns null while it is closed; the open panel keeps `fixed top-2 right-2 z-50` (D9)
    - `src/App.tsx`: `<header>` flex row with the `h1` and `<DemoPill />`, the `DemoPill` line marked with a `DEMO-ONLY (GT-06 D1)` comment; `<StorageNotice />` and `<OverdueAnnouncer />` directly below the header, above `GraveyardScene`; Add_Button and `<main>` padding unchanged (D10, D18)
    - `src/ui/DemoTimeControl.test.ts`: `renderControl` also renders `DemoPill`, so the existing badge tests still find the pill
    - _Requirements: 1.5, 1.7, 2.1, 2.2, 2.4, 2.5, 3.1, 3.2, 3.3_
  - [x] 2.2 Register the new modules in `src/ui/ui-scan.test.ts`
    - Add `'./storage-notice.ts'` and `'./overdue-announcement.ts'` to `PURE_MODULES`; add those two plus `'./StorageNotice.tsx'` and `'./OverdueAnnouncer.tsx'` to `KNOWN_PRODUCTION_MODULES`; add `'../App.tsx'` to `demoSources` (the `import.meta.glob` list) and to `DEMO_MODULES` (D18)
    - Run `npx vitest run src/ui/ui-scan.test.ts` and show that it passes, including "carries the demo-only marker" for `App.tsx`
    - _Requirements: 4.1_
  - [x] 2.3 Write component tests in `src/App.test.ts`
    - New describe blocks for every row of the design's "Component tests" table: recovered with key (document order h1, notice, scene; inside `role="status"`; no button), recovered with null key, unavailable, save failed then recovered, priority, demo pause, normal, announce after "+3 days" (MutationObserver sees exactly one added text node), Back to real time (no further mutation), first render with overdue tasks already saved (region empty), literal `<b>x</b>` title
    - Use `StateProvider`, a fake clock and a storage object, with `DemoTimeControl` where demo time is needed, as `renderWithDemoControl` does
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 2.1, 2.2, 2.4, 2.5, 4.2_

- [x] 3. Checkpoint - commands and changed files
  - Run `npm test`, `npm run build` and `npm run lint` and show each output with exit code 0
  - Start `npm run dev` with `control_pwsh_process`, show `Invoke-WebRequest -UseBasicParsing` on the `Local:` URL returning `StatusCode` 200, then stop the process
  - Show `git status --porcelain -- src/domain src/storage src/state package.json package-lock.json` printing nothing
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 4.8_

- [x] 4. Headless Edge checks at 360 px
  - [x] 4.1 Write `%TEMP%\gt09-check.ps1`
    - Outside the repository; drives the installed `msedge.exe` over the DevTools protocol with `System.Net.WebSockets.ClientWebSocket`, following steps 1 to 3, 8 and 9 of the GT-07 "Visual check procedure" (`.kiro/specs/graveyard-ghosts/tasks.md`) with `gt09-` temp names (D13)
    - Seed through the app form in Demo_Mode as in the design (D14): Wisp, Phantom and Wraith tasks due now − 2 h, − 30 h and − 100 h, plus three tasks due in 1, 2 and 3 days; then reload without `?debug=1`
    - Modes `tab`, `motion` (with a `-Full` switch for no reduced motion), `boxes` and `shots`, each with a fresh user-data-dir, width 360, `mobile` true, the steps, printed findings and exit-code rule from the design's "Browser checks" table; "focusable" as defined there
    - _Requirements: 4.3, 4.4, 4.5, 4.6_
  - [x] 4.2 Run the checks and fix
    - With the dev server running, run and show the full output of `tab`, `motion`, `motion -Full`, `boxes` and `shots`, each with its exit code; report the four PNG paths in `%TEMP%\gt09-shots` and the two `scrollWidth <= clientWidth` results
    - Check the screenshots against this spec and ui-style.md: notice text complete and unclipped with the lavender border, pill on the heading row, Add_Button clear of card controls, no white text on orange
    - At most two fix rounds (one round is one set of edits followed by a re-run of all modes); if a script still exits non-zero or a screenshot still contradicts a rule, stop before the commit, list each contradiction and ask the developer
    - Stop the dev server afterwards
    - _Requirements: 1.7, 3.1, 3.2, 3.3, 4.3, 4.4, 4.5, 4.6, 4.7_

- [-] 5. Final checkpoint and commit
  - If task 4.2 changed any file, re-run `npm test`, `npm run build` and `npm run lint` and the `git status --porcelain` check from task 3, and show the output
  - Only when task 4.2 and every command passed: stage by name `src/ui/storage-notice.ts`, `src/ui/storage-notice.test.ts`, `src/ui/storage-notice.property.test.ts`, `src/ui/overdue-announcement.ts`, `src/ui/overdue-announcement.test.ts`, `src/ui/overdue-announcement.property.test.ts`, `src/ui/StorageNotice.tsx`, `src/ui/OverdueAnnouncer.tsx`, `src/ui/DemoTimeControl.tsx`, `src/ui/DemoTimeControl.test.ts`, `src/ui/ui-scan.test.ts`, `src/App.tsx`, `src/App.test.ts`, any other file a fix round changed, and `.kiro/specs/mobile-accessibility/` `.config.kiro`, `requirements.md`, `design.md`, `tasks.md`, `tasks.meta.json`; no `git add .` or `git add -A`
  - Commit "GT-09: add storage notices, overdue announcements and 360 px layout fixes"; show `git show --stat HEAD`; never push
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 4.8, 4.9_

## Notes

- Test sub-tasks are not marked optional, because tech.md requires a property test for every invariant and Requirements 4.1 and 4.2 require the unit and component tests.
- Each property test is its own sub-task. Properties 1 to 3 share `src/ui/overdue-announcement.property.test.ts`, so they run in separate waves.
- Task 2.2 runs after 2.1 because `KNOWN_PRODUCTION_MODULES` and the demo-only marker check fail until the new files and the `App.tsx` marker exist.
- The Edge script, its seed and its screenshots stay in `%TEMP%` and are never committed.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.5", "1.6", "2.1"] },
    { "id": 2, "tasks": ["1.3", "2.2", "2.3"] },
    { "id": 3, "tasks": ["1.4", "4.1"] },
    { "id": 4, "tasks": ["4.2"] }
  ]
}
```
