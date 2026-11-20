# Implementation Plan: Soul Energy Display (GT-08)

## Overview

Build the pure helpers first, then the Status_Row components, then wire brightness and the row into the Task_Screen, then the Preview_Page views and the Edge check, and end with one local commit. All code is TypeScript in `src/ui/`, `src/App.tsx`, `src/index.css` and `src/preview.tsx`. No file in `src/domain/`, `src/storage/` or `src/state/` changes, and no dependency is added (Requirement 6.7).

## Tasks

- [x] 1. Pure helpers and Status_Row components
  - [x] 1.1 Create `src/ui/energy-display.ts`
    - `FEEDBACK_MS`, `FILL_MS`, `BRIGHTNESS_MS`; `sceneBrightness`, `energyValueText`, `streakText`, `feedbackText`, `announcementText` as in the design
    - `EnergyFeedback` type with `initialFeedback`, `stepFeedback`, `expireFeedback` and `feedbackDelta`, following state-machine rules 1 to 7 in Data Models; compare load keys with `Object.is`
    - Clamp with `MIN_SOUL_ENERGY` and `MAX_SOUL_ENERGY` imported from `../domain/index.ts`, the only import
    - _Requirements: 2.2, 3.1, 3.2, 4.1, 5.1, 5.2, 5.3, 5.4, 5.5, 6.1_
  - [x] 1.2 Create `src/ui/StatusRow.tsx` and the feedback keyframes
    - `StatusRowView` (props only) with the markup, classes, `role="meter"` on the track, 4ch feedback slot, badge and `sr-only` `role="status"` live region from the design (D14, D15, D18, D19)
    - `StatusRow` reads `state.soulEnergy`, `streak`, `ghosts` and `loadResult` from `useAppState()`; motion is `'calm'` when `useReducedMotion()` is true or `ghosts.length > NORMAL_SLOTS`, else `'full'`; private `useEnergyFeedback` steps the state during render and runs one `FEEDBACK_MS` timeout per token with cleanup
    - In `src/index.css`, add `gt-energy-rise` and `gt-energy-fade` (1600 ms, `forwards`) and the `prefers-reduced-motion` fallback that maps rise to fade
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 3.1, 3.2, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_
  - [x] 1.3 Register the new modules in the UI scan
    - In `src/ui/ui-scan.test.ts`, add `'./energy-display.ts'` to `PURE_MODULES`, and add `'./energy-display.ts'` and `'./StatusRow.tsx'` to `KNOWN_PRODUCTION_MODULES` (same `./` relative format as the existing entries)
    - Run `npx vitest run src/ui/ui-scan.test.ts` and show that the scan passes, so it enforces the import and purity rule for the helpers
    - _Requirements: 6.1_
  - [x] 1.4 Write property test for Scene_Brightness
    - **Property 1: Scene_Brightness stays in range and never falls**
    - **Validates: Requirements 4.1, 6.2**
    - In `src/ui/energy-display.property.test.ts`, at least 100 runs, tagged `Feature: soul-energy-display, Property 1: Scene_Brightness stays in range and never falls`
  - [x] 1.5 Write property test for the feedback text
    - **Property 2: Feedback text carries the sign and the size of the change**
    - **Validates: Requirements 5.1, 6.2**
    - Same file, at least 100 runs, tagged with Property 2
  - [x] 1.6 Write property test for the net change
    - **Property 3: The shown number is the net change since the feedback appeared**
    - **Validates: Requirements 5.1, 5.2, 5.3, 6.2**
    - Same file, at least 100 runs, tagged with Property 3; steps are new values in 0..100 under one load key or the expiry of the current token, checked against the simple model after every step
  - [x] 1.7 Write example tests in `src/ui/energy-display.test.ts`
    - The examples listed in the design's Testing Strategy: brightness at 0, 50 and 100; value texts; `streakText` for 0, 1, 12 and 999; "+5" and "-15"; both announcement texts; a new load key hides a shown feedback; a stale token's expiry is ignored; the token grows on show and on update
    - _Requirements: 2.2, 3.1, 3.2, 4.1, 5.1, 5.4, 5.5_

- [x] 2. Wire brightness and the Status_Row into the Task_Screen
  - [x] 2.1 Add Backdrop brightness and mount the Status_Row
    - `SceneBackdrop`: optional `brightness` (default 1); last child of the root SVG is `<rect data-part="backdrop-dim">` with black fill, inline `opacity: 1 - brightness` and `transition: opacity 600ms ease-out` in every mode (D12)
    - `GraveyardScene`: optional `soulEnergy` prop (default 100); computes `sceneBrightness(soulEnergy)` from `./energy-display.ts` and passes the result to `SceneBackdrop` as `brightness`, nothing else changes (D20)
    - `App.tsx`: pass `soulEnergy={state.soulEnergy}` to `GraveyardScene` and render `<StatusRow />` in the status-row slot in place of the empty slot div; App does not import `./ui/energy-display.ts` and does not compute brightness, because `isAllowedAppSpecifier` in `src/ui/ui-scan.test.ts` allows only `./ui/classes.ts` and `./ui/<Component>.tsx`; do not loosen that rule (D20)
    - The Status_Row root keeps `data-slot="status-row"` and sits directly after the scene, so `src/ui/GraveyardScene.test.ts:189` keeps passing
    - _Requirements: 1.1, 4.1, 4.2, 4.3_
  - [x] 2.2 Write component tests in `src/ui/StatusRow.test.ts`
    - Use `StateProvider` with `memoryStorage` and a fixed clock from `src/state/test-support.ts`, as `DemoTimeControl.test.ts` does
    - Cover: meter role, name, min, max and value; badge text for streaks 0, 1 and 5; "+10" after completing an on-time task from a saved Soul_Energy of 90 or less with no streak bonus; exactly one feedback and one live message with the net change after "+3 days" settles more than one day; no feedback on first render, including a seed whose start settlement changes Soul_Energy; no feedback after Back to real time; Reduced_Motion stub gives `gt-energy-fade` and no fill transition; 13 overdue tasks give the same calm motion
    - _Requirements: 2.1, 3.1, 3.2, 5.1, 5.2, 5.4, 5.5, 5.7, 5.8, 6.3_
  - [x] 2.3 Add Status_Row and brightness assertions to `src/App.test.ts`
    - Add new assertions only: the Status_Row fills the status-row slot and has no `aria-hidden` ancestor or descendant
    - At Soul_Energy 0, the `backdrop-dim` rect sits inside the backdrop SVG with opacity 0.5 and the 600 ms transition, under Reduced_Motion too; the scene root, ghosts, Status_Row and Task_List carry no filter or dim style
    - _Requirements: 1.1, 4.1, 4.2, 4.3, 6.3_

- [x] 3. Checkpoint - Ensure all tests pass
  - Run `npm test` and `npm run lint` and show the output. Ensure all tests pass, ask the user if questions arise.

- [x] 4. Preview views and visual check
  - [x] 4.1 Add the Status_Row views to `src/preview.tsx`
    - `status-100`, `status-50`, `status-0` (streaks 12, 1, 0): a one-row-high `SceneBackdrop` at that energy's brightness directly above `StatusRowView`
    - `status-feedback`: energy 80, streak 3, a "+10" feedback with motion `'still'`, so it never animates or times out
    - `status-worst`: energy 100, streak 999, "+100", for measurement only
    - `main`: add the Status_Row at energy 70, streak 2, with the matching Backdrop brightness (D16)
    - _Requirements: 1.2, 6.4_
  - [x] 4.2 Run the headless Edge visual check
    - Follow the GT-07 "Visual check procedure" (`.kiro/specs/graveyard-ghosts/tasks.md`, steps 1 to 9) with `gt08-` temp names and no reference compare; viewport 360 px wide, `deviceScaleFactor` 2, every URL with `&t=1700`
    - First, on `status-worst`, show the real `Runtime.evaluate` result of `document.documentElement.scrollWidth <= 360` and of `scrollWidth <= clientWidth` for every element in `[data-slot="status-row"]` with a non-zero `clientWidth`, skipping `.sr-only` elements (the live region is 1 px wide on purpose; D21); both must be true
    - Then take only these five shots: `status-100`, `status-50`, `status-0`, `status-feedback`, `main`, and report their paths
    - Check them against this spec and ui-style.md: mint-to-lavender fill on the #43377F track, "N / 100" and badge text unclipped, the Backdrop visibly darker from 100 to 50 to 0 while the Status_Row and ghosts keep their colours, "+10" in mint with its sign, no white text on orange
    - Allow at most two rounds of fixes; if a shot still fails, stop before the commit and ask the developer, naming the failing shot
    - _Requirements: 1.2, 1.3, 4.1, 4.2, 6.4, 6.5, 6.6_

- [-] 5. Final checkpoint and commit
  - Run `npm test`, `npm run build` and `npm run lint` and show each output with exit code 0; start `npm run dev` with `control_pwsh_process`, show `Invoke-WebRequest -UseBasicParsing` on the `Local:` URL returning `StatusCode` 200, then stop the process
  - Show that `git status --porcelain -- src/domain src/storage src/state package.json package-lock.json` prints nothing, so no layer outside `src/ui/` changed and no dependency was added
  - Only when task 4.2 and every check above passed: stage by name `src/ui/energy-display.ts`, `src/ui/energy-display.test.ts`, `src/ui/energy-display.property.test.ts`, `src/ui/StatusRow.tsx`, `src/ui/StatusRow.test.ts`, `src/ui/ui-scan.test.ts`, `src/ui/SceneBackdrop.tsx`, `src/ui/GraveyardScene.tsx`, `src/App.tsx`, `src/App.test.ts`, `src/index.css`, `src/preview.tsx`, and `.kiro/specs/soul-energy-display/` `requirements.md`, `design.md`, `tasks.md`, `.config.kiro`; commit "GT-08: add Soul Energy meter, streak badge and scene brightness"; never push
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 6.7, 6.8_

## Notes

- Test sub-tasks are not marked optional, because Requirements 6.2 and 6.3 and tech.md require the property and component tests.
- Each property test is its own sub-task and sits next to the helper it checks; all three share `src/ui/energy-display.property.test.ts`, so they run in separate waves.
- Task 1.3 runs after 1.2 because `KNOWN_PRODUCTION_MODULES` fails until `StatusRow.tsx` exists.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.4"] },
    { "id": 2, "tasks": ["1.3", "1.5", "2.1"] },
    { "id": 3, "tasks": ["1.6", "1.7", "2.2", "2.3", "4.1"] },
    { "id": 4, "tasks": ["4.2"] }
  ]
}
```
