# Requirements Document

## Introduction

This spec (backlog item GT-09) makes storage problems visible, announces tasks that turn overdue, and fixes the 360 px layout around the Demo_Pill and the Add_Button. Keyboard order and reduced motion are checked in headless Edge.

The feature is display only, as in GT-08: it reads `loadResult`, `saveResult` and `ghosts` from the State_Context and changes no file in `src/domain/`, `src/storage/` or `src/state/` (D1).

Out of scope: fonts and fog (GT-10), deployment (GT-11), the real-phone test and the Lighthouse run (both done by hand by the developer), and new dependencies.

## Glossary

- **Load_Result**: `loadResult` in the State_Context, with `kind` 'loaded', 'empty', 'recovered' (with `backupKey`, a string or null) or 'unavailable'.
- **Save_Result**: `saveResult` in the State_Context, null or `{ ok: true }` or `{ ok: false, reason }`.
- **Storage_Notice**: the one-sentence line on the Task_Screen that reports a storage problem.
- **Overdue_Set**: the set of task ids in `ghosts` of the State_Context.
- **Overdue_Announcer**: the polite live region that reports tasks newly in the Overdue_Set.
- **Demo_Pill**: the "Demo time" badge that the Demo_Time_Control shows while demo time is on.
- **Add_Button**: the round "+" button fixed at the bottom centre of the Task_Screen.
- **Notice_Helpers**: the pure modules `src/ui/storage-notice.ts` and `src/ui/overdue-announcement.ts`, which take plain values, not State_Context types (D1, D8).
- **Task_Screen**, **Task_Card**, **Task_List**, **State_Context**, **Demo_Time_Control**, **Graveyard_Scene**, **Scene_Ghost**, **Backdrop**, **Reduced_Motion**: as defined in the task-list (GT-06), state-clock (GT-05), graveyard-ghosts (GT-07) and soul-energy-display (GT-08) specs.

## Requirements

### Requirement 1: Storage notices

**User Story:** As a student, I want to be told when my tasks are not being saved, so that I never lose data without knowing.

#### Acceptance Criteria

1. WHILE Load_Result is 'recovered' with a string backupKey, THE Storage_Notice SHALL show `We couldn't read your saved tasks, so we kept a copy under "<backupKey>" and started a fresh list.` with `<backupKey>` replaced by the full backupKey, not truncated.
2. WHILE Load_Result is 'recovered' with a null backupKey, THE Storage_Notice SHALL show `We couldn't read your saved tasks, so nothing will be saved in this session to keep them safe.`
3. WHILE Load_Result is 'unavailable', THE Storage_Notice SHALL show `This browser isn't letting us save, so your changes will be lost when you close the page.`
4. WHILE Save_Result has `ok` false, THE Storage_Notice SHALL show `We couldn't save your latest change. We'll try again with your next one.`
5. WHILE saving is paused in demo time and no Save_Result with `ok` false is held, THE Storage_Notice SHALL show no save-failure notice.
6. WHILE more than one case of criteria 1 to 4 holds, THE Storage_Notice SHALL show only the text of the highest-priority case, in this order from highest to lowest: criterion 3, criterion 2, criterion 4, criterion 1 (D2).
7. THE Task_Screen SHALL place the Storage_Notice in the page flow, not as an overlay, directly below the page heading and above the Graveyard_Scene, inside a polite live region, with no dismiss control, with text contrast of at least 4.5:1 against the notice background and, at 360 px viewport width, no horizontal scrolling and no clipped text (D3, D4).
8. WHILE none of the cases in criteria 1 to 4 holds, THE Task_Screen SHALL show no Storage_Notice text.

9. WHILE saving is paused in demo time and none of the cases in criteria 1 to 4 holds, THE Storage_Notice SHALL show `Demo time: changes aren't saved. Back to real time or a reload returns to your saved tasks.` This case has the lowest priority, after criterion 1 (D2).

> Change 2026-11-23 (developer): criterion 1.9 is new. Criterion 1.5 holds only while no save failure is held; in demo time the notice of 1.9 is shown instead. Criterion 1.6 keeps its order and 1.9 comes last. Criterion 1.8 reads as: none of the cases in criteria 1 to 4 and 9 holds.

### Requirement 2: Overdue announcements

**User Story:** As a student using a screen reader, I want to hear when a task turns overdue, so that I notice a new ghost without seeing it.

#### Acceptance Criteria

1. WHEN a render's Overdue_Set contains task ids that were not in the Overdue_Set of the previous render, and the State_Context holds the same Load_Result as in that previous render, THE Overdue_Announcer SHALL replace its text with `<title> is now overdue` for one new id, where `<title>` is that task's title, or with `N tasks are now overdue` for 2 or more new ids, where N is the count of new ids (D5).
2. WHEN the Task_Screen first renders, or the State_Context gets a new Load_Result (Back to real time), THE Overdue_Announcer SHALL take that render's Overdue_Set as its baseline and leave its text unchanged, which is empty on first render.
3. WHEN a render's Overdue_Set contains no task ids that were absent from the previous render's Overdue_Set (ids were only removed, the set is unchanged, or a Scene_Ghost only changed tier), THE Overdue_Announcer SHALL keep its text unchanged.
4. THE Overdue_Announcer SHALL render the task title as literal text, so a title that contains markup such as `<b>` shows those characters and creates no elements.
5. THE Overdue_Announcer SHALL be a polite live region that is present in the Task_Screen from its first render.

### Requirement 3: Layout at 360 px

**User Story:** As a student on a phone, I want no control hidden behind a floating element, so that I can reach everything.

#### Acceptance Criteria

1. WHILE the viewport is 360 x 640 or 360 x 800, the Demo_Pill is visible and the Demo_Time_Control panel is closed, THE Demo_Pill SHALL overlap neither the Task_Screen's top-level heading nor any element reachable with the Tab key other than the Demo_Pill and its descendants, at every vertical scroll offset from 0 to the maximum, where "overlap" means the two elements' bounding client rects intersect with an area greater than 0 px² (D6).
2. WHILE the viewport is 360 x 640 or 360 x 800 and the Task_Screen's maximum vertical scroll offset is greater than 0, WHEN the Task_Screen is scrolled to its maximum vertical scroll offset, THE Add_Button SHALL keep its bounding client rect within 1 px of where it was at scroll offset 0, with its bottom edge inside the viewport and its horizontal centre within 1 px of the viewport's horizontal centre.
3. WHILE the viewport is 360 x 640 or 360 x 800 and the Task_Screen's maximum vertical scroll offset is greater than 0, WHEN the Task_Screen is scrolled to its maximum vertical scroll offset, THE Add_Button SHALL overlap (as defined in criterion 1) no element reachable with the Tab key inside any Task_Card.

### Requirement 4: Verification and delivery

**User Story:** As a developer, I want the rules tested and the page checked in a real browser, so that GT-10 builds on a verified screen.

#### Acceptance Criteria

1. THE Notice_Helpers SHALL compute the Storage_Notice text from plain values (the load kind, the backup key, and whether the latest save failed), and the Overdue_Announcer text from the previous and the current Overdue_Set and a title lookup, as pure functions (no clock, storage, window or document access) whose only imports are `../domain/index.ts` and `./format.ts` (no import from `src/state/`, not even `import type`), listed in PURE_MODULES and KNOWN_PRODUCTION_MODULES in `src/ui/ui-scan.test.ts` as GT-08 did, with unit tests for every case of Requirement 1 and property tests showing that the announcement is the empty string exactly when the current set contains no id missing from the previous set, contains the added task's title when exactly one id is added, and contains the number of added ids when two or more are added.
2. THE component tests SHALL cover each Storage_Notice case of Requirement 1, exactly one announcement after a "+3 days" Demo_Time_Control jump that makes at least one task overdue, and no announcement on first render (including when overdue tasks already exist) or after Back to real time following that jump.
3. THE delivery SHALL run and show the output of a headless Edge script at 360 px width with at least one Task_Card on screen that, starting after page load with nothing focused, presses Tab until focus returns to an already printed element or leaves the page, prints the accessible name of each focused element in focus order, and exits with code 0 only if every name is non-empty and the Add_Button and every control of every Task_Card appear in the list.
4. THE delivery SHALL run and show the output of a headless Edge script with `prefers-reduced-motion: reduce` emulated and at least one Scene_Ghost of each tier (Wisp, Phantom, Wraith) on screen that, after page load, prints every entry of `document.getAnimations()` with its target and animated properties, takes two snapshots 500 ms apart of the `transform` attribute of every element and the `d` attribute of every `path` element on the page and prints both snapshots or their differences, and exits with code 0 only if every entry animates only opacity and the two snapshots are identical (D7), and SHALL show a second run of the same script without reduced motion in which the two snapshots differ, which proves the check can see requestAnimationFrame-driven motion.
5. THE delivery SHALL run and show the output of a headless Edge script that prints the element boxes checked in Requirement 3 at 360 x 640 and at 360 x 800, and exits with code 0 only if no two boxes intersect with an area greater than zero (shared edges allowed).
6. THE delivery SHALL take headless Edge screenshots at 360 x 640 of only these four views: the recovered Storage_Notice, the unavailable Storage_Notice, the top of the Task_Screen with the Demo_Pill visible and its panel closed, and the Task_Screen scrolled to the bottom.
7. IF, after two rounds of fixes (one round is one set of edits followed by a re-run of criteria 3 to 6), any script from criteria 3 to 5 still exits with a non-zero code or any screenshot from criterion 6 still contradicts a stated rule in this spec or ui-style.md, THEN THE delivery SHALL stop before the commit, list each remaining contradiction, and ask the developer.
8. THE delivery SHALL change no file in `src/domain/`, `src/storage/` or `src/state/`, as shown by the list of changed files before the commit, add no dependency, and show the output of `npm test`, `npm run build` and `npm run lint` each exiting with code 0, and of `npm run dev` answering HTTP 200 at its root URL before it is stopped.
9. WHEN every check in criteria 3 to 6 and 8 passes, THE delivery SHALL make one local commit "GT-09: add storage notices, overdue announcements and 360 px layout fixes", with each file, including this spec's files, staged by its path (no `git add .` or `git add -A`), and no push.

## Decisions

- D1: display only; the component that reads the State_Context maps Load_Result and Save_Result to plain values (load kind, backup key, whether the latest save failed) and may type them as `StateContextValue['loadResult']` and `StateContextValue['saveResult']`; the Notice_Helpers take only those plain values, as `energy-display.ts` takes plain numbers, because the pure-module scan in `src/ui/ui-scan.test.ts` allows only `../domain/index.ts` and `./format.ts`, `src/ui/` may not import `src/storage/` (structure.md), and `src/state/index.ts` does not re-export those types (decided by Kiro).
- D2: one notice at a time, because one line fits at 360 px; the notices that already say saving is off rank first, and a save failure outranks the backup-key notice so data loss never looks silent (decided by Kiro).
- D3: the Storage_Notice sits below the heading in the page flow, because the top of the page is never under the fixed Add_Button and is read first (decided by Kiro).
- D4: the Storage_Notice has no dismiss control and stays while its case holds, because each notice ends by itself, at the next successful save or the next load (decided by Kiro).
- D5: the Overdue_Set is compared by task id between renders whatever the cause (clock tick, demo jump, or adding or editing a task with a past due time), because the helper then needs only two id sets and every new ghost is reported (decided by Kiro).
- D6: the Demo_Pill check covers every scroll position, because a pill fixed at the top right would cover Task_Card controls after scrolling, not only at the top (decided by Kiro).
- D7: the reduced-motion check allows opacity only, with no exception for the Backdrop, because since GT-08 D12 the Backdrop dims through the opacity of the backdrop-dim rect, not a filter; the flames and the other requestAnimationFrame-driven motion (flame tongues, body sway, core pulse, blink) write `transform` attributes and path `d` attributes, which `document.getAnimations()` does not list, so the script also compares a snapshot of every `transform` attribute and every path `d` attribute taken 500 ms apart, with no dependence on one selector (see D12 in design.md) (decided with the developer).
- D8: two small helper modules in `src/ui/`, one per concern, so each gets its own tests (decided by Kiro).

## Notes for review

- Agreed by the developer: D2 (a save failure hides the backup key until the next successful save), D5 (tasks added or edited with a past due time are announced too), D6 (the Demo_Pill likely leaves its fixed position), and the 360 x 640 screenshots of Requirement 4 criterion 6.
- Requirement 3 criterion 1 checks the Demo_Pill only at 360 x 640 and 360 x 800, not at every height.
