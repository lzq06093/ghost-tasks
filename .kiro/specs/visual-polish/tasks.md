# Implementation Plan: Visual Polish (GT-10)

## Overview

Group A comes first: prove the stacking bug with the Check_Script, then fix the scene stacking and the sky crop, ship the fonts, add press feedback, the dialog fade, the scroll padding and the page identity, and draw the Fog with its Fog_Hint. The group A checkpoint runs every command and check and then stops for the developer (D19). Group B (Requirement 6) and group C (Requirement 7) follow in their own tasks only after the developer replies, so either can be cut under 9.15. The final task re-runs everything, takes the six screenshots and makes the one local commit.

All code is TypeScript, CSS and SVG in `src/ui/`, `src/App.tsx`, `src/main.tsx`, `src/preview.tsx`, `src/index.css`, `index.html` and `public/`. No file in `src/domain/`, `src/storage/` or `src/state/` changes, and the only packages added are the two Font_Packages (9.13). The Check_Script `%TEMP%\gt10-check.ps1` stays outside the repository, and `%TEMP%\gt09-check.ps1` is not changed (D16).

## Tasks

- [x] 1. Scene stacking and sky crop, proof first
  - [x] 1.1 Write `%TEMP%\gt10-check.ps1` with the shared helpers and the `stack` mode
    - First confirm that `%TEMP%\gt09-check.ps1` exists; if it is missing, stop and ask the developer before rebuilding it
    - Copy from the GT09_Script, as in the design's "Browser checks" section: the DevTools client (`Read-CdpMessage`, `Invoke-Cdp`, `Wait-CdpEvent`, `Invoke-Js`, `Test-JsWithin`, `Wait-Js`), `Open-Page`, `Wait-Settled`, `Save-Shot`, `Test-DevServer`, `Find-Edge`, `Get-FreePort`, `Start-Edge` and `Stop-Edge` with `gt10-edge-<random>` profiles, the page library renamed `window.__gt10`, and the seed
    - Add `Send-Key` with a modifiers argument, `Set-Viewport -Desktop`, and the library helpers `samples(el)`, `hitInside(x, y, el)`, `contrast(fg, bg)` and `scene()`
    - Parameters `-Mode`, `-Reduced`, `-BaseUrl` (default `http://localhost:5173/`), `-EdgePath`, `-ShotDir`; exit codes 0, 1 and 2 as in GT-09
    - `stack` mode exactly as in the design table: Sample_Points of the five Demo_Panel buttons and the Add_Button at 360 x 640 and 360 x 800 for every scroll offset in 8 px steps and the maximum, each failing point printed with `insideSceneGhost`; head-centre hits with the panel closed; the moon rect against the scene rect in the one-row, two-row (four "Extra ghost" Backdated_Adds) and empty scenes, with the scene height printed as a measurement
    - Moon-glow check: the glow rect is printed in all three scenes and judged only in the two-row scene at 360 x 800, where `glowInside=False` (the glow rect not inside the scene rect) makes the run exit 1; in the one-row and empty scenes it is printed as a measurement and not judged
    - The glow is found by `data-part="moon-glow"`; until 1.3 adds `data-part="moon"` and `data-part="moon-glow"`, the moon lookup falls back to the largest `circle` with fill `#FFF6E6` in the sky viewport, and the glow lookup to the largest `circle` in the same viewport whose centre lies within 0.5 px of that moon's centre; the script prints which selector it used for each
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 9.5, 9.6_
  - [x] 1.2 Run `stack` against the unfixed code (before-fix proof)
    - No source file is changed before this run; `git status --short` is shown first and lists no file under `src/`, `index.html` or `public/`
    - Start `npm run dev` with `control_pwsh_process`, read the `Local:` URL, run `pwsh -NoProfile -File "$env:TEMP\gt10-check.ps1" -Mode stack -BaseUrl <Local URL>; "exit $LASTEXITCODE"` and show the full output and exit code; stop the dev server
    - The run must exit 1 and report both failures (9.6): at least one failing Sample_Point with `insideSceneGhost=True`, and `glowInside=False` in the two-row scene with the moon-glow right edge at about 348 px against the 328 px scene
    - If no failing point lands inside a Scene_Ghost, or the two-row glow is reported inside the scene, stop and ask the developer: the check does not see the bug, and the fix in 1.3 must not start
    - _Requirements: 9.6_
  - [x] 1.3 Isolate the scene and anchor the sky to the right
    - `src/ui/GraveyardScene.tsx`: the root class gains `isolate` (D2)
    - `src/ui/SceneBackdrop.tsx`: the sky viewport's `preserveAspectRatio` from `xMidYMin slice` to `xMaxYMin slice`, the hills viewport keeps `xMidYMax slice`; `data-part="moon-glow"` on the glow circle and `data-part="moon"` on the disc; the header comment's D33 paragraph names `xMaxYMin slice` (D40)
    - _Requirements: 1.1, 1.5_

- [x] 2. Fonts shipped with the build
  - [x] 2.1 Install the Font_Packages, check them and wire them in
    - Run `npm install --save-exact @fontsource-variable/fredoka@5.3.0 @fontsource-variable/nunito@5.3.0` (approved by the developer with the requirements) and show the output
    - Confirm against the design and show the evidence: `node_modules/@fontsource-variable/fredoka/index.css` declares `font-family: 'Fredoka Variable'` with weights 300 to 700, the Nunito `index.css` declares `'Nunito Variable'` with weights 200 to 1000, both use `url(./files/…woff2)` sources, each `package.json` has `"version": "5.3.0"` and exports `./LICENSE`, and each package has a `LICENSE` file; report every difference; if a family name, the weight range or the `LICENSE` file differs, stop and ask the developer before writing the imports, because the `@theme` tokens, the `fonts` mode and 9.10 depend on them
    - `src/main.tsx` and `src/preview.tsx`: `import '@fontsource-variable/fredoka'` and `import '@fontsource-variable/nunito'` directly before `import './index.css'` (D22)
    - `src/index.css`, directly after `@import "tailwindcss";`: the `@theme` block with `--font-sans` and `--font-heading`, and the `@layer base` rule that applies `font-heading` to `h1, h2`, with the design's comment (D23); the `html` scroll padding is added by 3.1
    - Show `git diff -- package.json`: only the two `"5.3.0"` dependency lines
    - _Requirements: 2.1, 2.2, 2.3, 2.6, 9.13_
  - [x] 2.2 Copy the licences and record the fonts in the README
    - `public/licenses/fredoka-OFL.txt` and `public/licenses/nunito-OFL.txt` as unchanged copies of each package's `LICENSE`, with the design's `New-Item` and `Copy-Item -LiteralPath` commands (D4); show `Get-FileHash -Algorithm SHA256` of each source and copy
    - `README.md`: the "Fonts" section from the design after "Demo time control" (family, use, package and version, SIL Open Font License 1.1, licence path in the built site)
    - _Requirements: 2.4, 2.5_

- [x] 3. Press and hover feedback, dialog fade, focus scroll padding and page identity
  - [x] 3.1 Add `PRESS`, the dialog fade and the scroll padding
    - `src/ui/classes.ts`: export `PRESS` with the design's doc comment; `PILL` and `ADD_BUTTON` append `' ' + PRESS` after `FOCUS_RING`; `DIALOG` starts with `gt-dialog` (D24, D25)
    - `src/ui/DemoTimeControl.tsx`: import `PRESS` from `./classes.ts` and append it to `BUTTON_CLASS`
    - `src/index.css`: inside the `@layer base` block from 2.1, the `html { scroll-padding-bottom: calc(6rem + env(safe-area-inset-bottom)); }` rule with its comment (D15, D32); after the energy feedback rules, the `.gt-dialog[open]` and `.gt-dialog[open]::backdrop` fade and the `gt-dialog-in` keyframes (opacity only, 200 ms, every motion mode)
    - The Add_Button keeps its GT-09 size and position
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 8.1, 8.2_
  - [x] 3.2 Set the page title, theme colour and favicon
    - `index.html` head in the design's order: charset, icon link, viewport, `<meta name="theme-color" content="#171230" />`, `<title>Ghost Tasks</title>`
    - `public/favicon.svg`: replaced by the design's 64 x 64 Wisp icon, exactly as written there (D36)
    - _Requirements: 4.1, 4.2, 4.3, 4.4_
  - [x] 3.3 Write unit tests in `src/page-identity.test.ts`
    - Read `../index.html` and `../public/favicon.svg` with `import.meta.glob(…, { query: '?raw', import: 'default', eager: true })` and parse them with `DOMParser`; if Vitest refuses the import from `public/`, use the D35 fallback `readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')` and record it in the Notes
    - Cases from the design's unit test list: title `Ghost Tasks`; one `meta[name="theme-color"]` with `#171230`; SVG root with `viewBox="0 0 64 64"`; `#wisp-main` stops `#B6FFD0`, `#6FE8E0`, `#3C9CF2` in order; `path#body` filled with `url(#wisp-main)`; `#eye-left` and `#eye-right`; no `image`, `script`, `foreignObject`, `style`, `a` or `use`; no `href` or `xlink:href`; every `url(` value matches `^url\(#[\w-]+\)$`; `http` exactly once, in the SVG namespace
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 9.3_

- [x] 4. Fog and Fog_Hint
  - [x] 4.1 Create `src/ui/fog-level.ts` and register it
    - `FogLevel`, `FOG_OPACITY` (0, 0.25, 0.42, 0.6), `FOG_HINT_TEXT`, `isUpcoming`, `fogLevel` and `showFogHint` with the design's signatures and rules; an invalid `now` gives false and level 0 instead of a `RangeError`; the only import is `../domain/index.ts` (D8, D20, D21)
    - `src/ui/ui-scan.test.ts`: `'./fog-level.ts'` in `PURE_MODULES` and `KNOWN_PRODUCTION_MODULES`; run `npx vitest run src/ui/ui-scan.test.ts` and show that it passes
    - _Requirements: 5.1, 5.2, 5.3, 5.9, 5.10, 5.11, 5.12, 9.1_
  - [x] 4.2 Write the Fog property tests in `src/ui/fog-level.property.test.ts`
    - One `it` per property below, each with `{ numRuns: NUM_RUNS }` (100, from `src/domain/test-arbitraries.ts`) and tagged `Feature: visual-polish, Property <n>: <title>` with its number and title
    - **Property 1: Fog_Level stays from 0 to 3**
    - **Validates: Requirements 5.1, 9.2**
    - Property 1: task lists of 0 to 12 tasks from the design's generator; `now` from `arbInvalidInstant` in one case out of five
    - **Property 2: Fog_Level counts the Upcoming_Tasks**
    - **Validates: Requirements 5.1, 9.2**
    - Property 2: the model counts on epoch milliseconds (`completedAt === null`, `dueMs >= nowMs`, `dueMs - nowMs <= DAY_MS`) and takes `min(3, n)`; deltas include −1, 0, 1, `DAY_MS - 1`, `DAY_MS` and `DAY_MS + 1`, offsets from `arbOffsetMinutes` per task
    - **Property 3: Tasks that are not upcoming leave the Fog as it is**
    - **Validates: Requirements 5.1, 9.2**
    - Property 3: the extra task is completed, overdue (−3 days to −1 ms) or far (`DAY_MS + 1` to 3 days), inserted at an index from 0 to the list length
    - **Property 5: The Fog_Hint shows exactly when its three conditions hold**
    - **Validates: Requirements 5.10, 5.11, 5.12, 9.2**
    - Property 5: level from 0 to 3, ghost count 0 to 3, histories of 0 to 6 records mixing only-`newGhosts`, only-`late` and both-zero records; the model tests the three conditions one by one
  - [x] 4.3 Write unit tests in `src/ui/fog-level.test.ts`
    - Due exactly at `now` counts and 1 ms before does not; `now + DAY_MS` counts and `now + DAY_MS + 1` does not; a completed task due in 1 h does not; an invalid `now` gives 0; `FOG_OPACITY[0]` is 0, the values rise strictly and `FOG_OPACITY[3] <= 0.6`; `FOG_HINT_TEXT` equals the literal of 5.9
    - _Requirements: 5.1, 5.2, 5.3, 5.9_
  - [x] 4.4 Draw the Fog and the Fog_Hint in the scene
    - `src/ui/SceneBackdrop.tsx`: optional prop `fogLevel` (default 0); the `${base}-fog` gradient in `<defs>`; `FOG_BACK`, `FOG_FRONT` and `FOG_BANDS`; the `<g data-part="fog">` group with `pointerEvents="none"`, the `FOG_OPACITY` opacity and the 600 ms opacity transition, after the front hill and before the dim rect, each band drawn twice 400 units apart in a `gt-anim gt-fog-drift` group styled by `fogStyle` (D9, D26)
    - `src/index.css`: the `.gt-fog-drift` rule and `gt-fog-drift` keyframes after the `gt-sky-star` keyframes; `.gt-mode-busy .gt-fog-drift, .gt-mode-reduced .gt-fog-drift` join the sky-star `animation-name: none` rule, and `.gt-fog-drift` joins the selector list of the first `@media (prefers-reduced-motion: reduce)` rule (D10)
    - `src/ui/GraveyardScene.tsx`: optional prop `history` (default `[]`, D27); `fogLevel(tasks, now)` and `showFogHint(level, ghosts.length, history)`; `fogLevel` passed to `SceneBackdrop`; the `<p data-part="fog-hint">` with `FOG_HINT_CLASS` after the backdrop and before the ghosts (D28)
    - `src/App.tsx`: pass `history={state.history}` to `GraveyardScene`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.10, 5.11, 5.12, 5.13, 5.14, 5.15, 5.16_
  - [x] 4.5 Write component tests in `src/ui/scene-polish.test.ts`
    - Every row of the design's `scene-polish.test.ts` table: stacking (`isolate`, 1.1), sky anchors (`xMaxYMin slice` on the viewport with `[data-part="moon"]`, `xMidYMax slice` on the hills, 1.5), Fog_Level 0, 1 and 3 from 4 Upcoming_Tasks, Fog placement, still under Reduced_Motion (with the raw `../index.css` rule checks), still in Busy_Mode, Fog_Hint shown, hidden with a ghost, hidden by `newGhosts`, and the Backdated_Add ghost completed late (hidden while it dissolves and after)
    - Render with `StateProvider`, the fake clock (`FAKE_MS`), memory storage, `DemoTimeControl` and `?debug=1` where needed, as `GraveyardScene.test.ts` does; copy `FakeMediaQueryList` and `stubMatchMedia` instead of moving them (D34)
    - _Requirements: 1.1, 1.5, 5.2, 5.3, 5.5, 5.7, 5.8, 5.9, 5.10, 5.11, 5.16, 9.4_

- [x] 5. Group A checkpoint, report and STOP
  - [x] 5.1 Add the `fonts`, `press`, `fog` and `focus` modes to `%TEMP%\gt10-check.ps1`
    - Each mode with the steps, printed measurements and exit-code rule of the design's "Browser checks" table; `press` honours `-Reduced` through `Emulation.setEmulatedMedia` and releases the mouse off the button (D33); `fonts` uses `CSS.getPlatformFontsForNode` and measures the Status_Worst_View on `ghost-preview.html?view=status-worst`; `focus` walks Tab and Shift+Tab at 640 and 800 px heights
    - _Requirements: 2.1, 2.2, 2.7, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 5.13, 5.14, 5.15, 5.16, 8.1, 9.5_
  - [x] 5.2 Run the group A commands and checks
    - `npm test`, `npm run build` and `npm run lint`, each output shown with exit code 0
    - Start `npm run dev` with `control_pwsh_process`, show `Invoke-WebRequest -UseBasicParsing` on the `Local:` URL returning `StatusCode` 200, keep it running for the browser checks, stop it afterwards
    - `git status --porcelain -- src/domain src/storage src/state` printing nothing; `git diff -- package.json` showing only the two `"5.3.0"` lines; `git status --short`
    - Check_Script, each with full output and exit code: `stack` (after the fix; moon inside the scene in all three scenes, two-row glow inside with its right edge at about 312 px), `fonts`, `press`, `press -Reduced`, `fog`, `focus`
    - GT09_Script re-run, each with full output and exit code 0: `tab`, `motion`, `motion -Full`, `boxes`
    - After the build, the three commands of the design's "Build output checks": the `dist` "http" search copied into a table with one class per hit (XML namespace name, licence text, message text, or attribute name for exactly `http-equiv` and `httpEquiv`, D5) and failed under 9.9 for any other hit; every font `url()` with `schemeOrHost`; the SHA-256 comparison with `equal=True` for both licences
    - At most two fix rounds (9.12); a `fonts` overflow of 2.7 uses only the spacing order of D37 (`src/ui/StatusRow.tsx`); a `focus` failure caused by ignored scroll padding is reported, not worked around (D32); if anything still fails after two rounds, list each failure in the 5.3 report
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.7, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 5.13, 5.14, 5.15, 5.16, 8.1, 9.5, 9.7, 9.8, 9.9, 9.10, 9.12, 9.13_
  - [x] 5.3 Report to the developer and STOP
    - Report: the outputs of `npm test`, `npm run build`, `npm run lint` and the dev server HTTP 200; the Check_Script results of the before-fix `stack` run (1.2) and of `stack`, `fonts`, `press`, `press -Reduced`, `fog` and `focus`, each with what it printed and its exit code; the GT09_Script results of `tab`, `motion`, `motion -Full` and `boxes`; the `dist` "http" hit table, the font `url()` list and the licence hashes; the files changed so far from `git status --short`; the `git diff -- package.json` output; any font package difference found in 2.1 and any failure left after the fix rounds
    - Nothing is committed at this stop
    - STOP here. Execution MUST NOT continue to task 6 (Requirement 6) or task 7 (Requirement 7) until the developer replies with "continue" or with a cut of Requirement 6, Requirement 7 or both under 9.15
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 9.5, 9.6, 9.7, 9.8, 9.10, 9.13, 9.15_

- [x] 6. Requirement 6: first-run hint and empty state (Should have, group B)
  - Starts only after the developer's reply to 5.3 keeps Requirement 6; if Requirement 6 is cut, skip this task and apply 8.1
  - Files this task creates: `src/ui/first-run.ts`, `src/ui/EmptyState.tsx`, `src/ui/first-run.property.test.ts`, `src/ui/EmptyState.test.ts`; files it edits: `src/ui/GraveyardScene.tsx` (three edits, each with a comment naming Requirement 6), `src/ui/TaskList.tsx`, `src/ui/ui-scan.test.ts` (three list entries); outside the repository: the `empty` mode of `%TEMP%\gt10-check.ps1`
  - [x] 6.1 Create the empty state and move the GT-06 texts into the scene
    - `src/ui/first-run.ts`: `EMPTY_SCENE_PX = 320`, `FIRST_RUN_HINT` and `isFirstRun(taskCount, historyCount)`, no imports (D13, D17)
    - `src/ui/EmptyState.tsx`: the bottom-aligned `inset-3` flex box, the `data-part="empty-state"` panel with `SleepingGraveyard` beside the two GT-06 texts in one row and the `data-part="first-run-hint"` paragraph below it while `firstRun` (D12, D30, D39); `SleepingGraveyard` is the still 96 x 56 SVG from the design's table, `aria-hidden="true"`, `focusable="false"`, no animation class, no Ghost_Figure
    - `src/ui/GraveyardScene.tsx`: import `first-run.ts` and `EmptyState.tsx`; scene height `EMPTY_SCENE_PX` while `tasks.length === 0`; `<EmptyState firstRun={isFirstRun(tasks.length, history.length)} />` after the Fog_Hint and before the ghosts; each edit marked with a Requirement 6 comment
    - `src/ui/TaskList.tsx`: remove the `tasks.length === 0` block and the header comment's mention of the empty texts; keep the "Tasks" heading and "All clear! No open tasks." (D31)
    - `src/ui/ui-scan.test.ts`: `'./first-run.ts'` in `PURE_MODULES` and `KNOWN_PRODUCTION_MODULES`, `'./EmptyState.tsx'` in `KNOWN_PRODUCTION_MODULES`; run `npx vitest run src/ui/ui-scan.test.ts src/App.test.ts` and show that both pass
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 6.8, 6.9, 9.1_
  - [x] 6.2 Write property test for First_Run
    - **Property 4: First_Run exactly when nothing exists**
    - **Validates: Requirements 6.1, 9.2**
    - In `src/ui/first-run.property.test.ts`, `{ numRuns: NUM_RUNS }`, tagged `Feature: visual-polish, Property 4: First_Run exactly when nothing exists`; each count from `fc.oneof(fc.constant(0), fc.nat({ max: 400 }))`
  - [x] 6.3 Write component tests in `src/ui/EmptyState.test.ts`
    - Every row of the design's `EmptyState.test.ts` table: First_Run (texts, exact hint, still `aria-hidden` art, scene height `320px`), Task_List heading only, without hint, gone once a task exists (height `240px`), and never both hints: (a) empty storage shows the First_Run_Hint and no Fog_Hint, (b) one task due in 2 h shows the Fog_Hint and no First_Run_Hint
    - _Requirements: 5.17, 6.2, 6.3, 6.4, 6.5, 6.8, 9.4_
  - [x] 6.4 Add the `empty` mode to `%TEMP%\gt10-check.ps1`
    - Four runs (fresh and `{not json` recovered, each at 360 x 640 and 360 x 800), with the measurements and exit-code rule of the design table; the panel top and the moon rect printed as measurements only
    - _Requirements: 6.6, 6.7, 6.9, 9.5_

7\. Requirement 7: lighter Phantom and Wraith flames (Should have, group C): CUT on 2026-11-22 under 9.15 (developer decision at 5.3); no code was written. The original sub-tasks are kept below for the record only and are not scheduled.

  - 7.1 (cut) Add the flame stops to the Phantom and Wraith Outer_Paint
    - `src/ui/ghost-model.ts`: export `FLAME_TIP_Y = { phantom: 19, wraith: 6 }`; module constants (not exported) `FLAME_BASE_Y = 64`, `PHANTOM_FLAME_MID = '#857EF3'` and `WRAITH_FLAME_MID = '#8E5CE4'`; `verticalPaint` takes `tipY` and `flameMid`, ends the outer vector at `tipY` and writes the five stops of the design, so y 145, 105.5 and 66 keep their colours; the Wisp paint and every middle paint stay as they are (D14, D29)
    - _Requirements: 7.1, 7.2, 7.3, 7.4_
  - 7.2 (cut) Write unit tests in `src/ui/outer-paint.test.ts`
    - The GT-07 outer paints as literals and a `colourAt(paint, y)` helper with pad clamping and per-channel sRGB interpolation; 7.1: y 66 to 145 in 0.5 steps within 1e-6 of GT-07; 7.2: luminance at `(64 + FLAME_TIP_Y[tier]) / 2` at least 1.5 × main[2] and at most main[1]; 7.3: main[2] at `FLAME_TIP_Y[tier]` and every whole y up to 30 above it; 7.4: `TIERS.wisp.paint` and every `paint.middle` deep-equal the GT-07 literals
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 9.3_

- [x] 8. Final checks, screenshots and commit
  - [x] 8.1 Apply the developer's cuts (9.15)
    - If Requirement 6 is cut: delete `src/ui/first-run.ts`, `src/ui/EmptyState.tsx`, `src/ui/first-run.property.test.ts` and `src/ui/EmptyState.test.ts` if they exist; revert the Requirement 6 edits in `src/ui/GraveyardScene.tsx`, `src/ui/TaskList.tsx` and `src/ui/ui-scan.test.ts` with `git diff` shown before and after; drop the `empty` mode run and shots 02 and 03
    - Requirement 7 is cut (developer decision at 5.3 on 2026-11-22): record in the Notes the cut, its date and the dropped part of Requirement 9 (the Outer_Paint unit test of 9.3); no Requirement 7 code exists, so nothing is deleted or reverted for it, and `git status --short` shows that `src/ui/ghost-model.ts` is unchanged and `src/ui/outer-paint.test.ts` does not exist
    - Record in the Notes of this file each cut requirement, the date and each dropped part of Requirement 9
    - Create `.gitattributes` at the repository root with the single line `public/licenses/*.txt -text`, which keeps the licence copies LF on every checkout, so the SHA-256 comparison of 9.10 holds on any machine
    - _Requirements: 9.10, 9.15_
  - [x] 8.2 Add the `shots` mode to `%TEMP%\gt10-check.ps1`
    - `deviceScaleFactor` 2, PNGs into `-ShotDir`: `01-main-tiers`, `02-first-run`, `03-empty-recovered-640`, `04-fog-hint`, `05-demo-panel-scroll-200`, `06-status-worst`, as in the design table; 02 and 03 left out if Requirement 6 was cut
    - _Requirements: 9.11, 9.15_
  - [x] 8.3 Run the final commands, checks and screenshots
    - `npm test`, `npm run build`, `npm run lint`, the dev server HTTP 200, `git status --porcelain -- src/domain src/storage src/state` printing nothing and `git diff -- package.json` with only the two `"5.3.0"` lines, each output shown
    - Check_Script, each with full output and exit code: `stack` (now also the 320 px empty scene when Requirement 6 stays), `fonts`, `press`, `press -Reduced`, `fog`, `focus`, `empty` (unless Requirement 6 was cut), `shots`; GT09_Script `tab`, `motion`, `motion -Full`, `boxes`; the `dist` "http" search with every hit classified as XML namespace name, licence text, message text, or attribute name (exactly `http-equiv` and `httpEquiv`) under D5 and the design's expected 31 hits, any other hit failing under 9.9, the font `url()` list and the SHA-256 comparison
    - View each PNG and compare it with this spec, ui-style.md and docs/visual-design.md (tier look, moon whole, Fog_Hint between moon and Fog, Empty_State clear of the Add_Button, Demo_Panel above every ghost, no white text on orange, no overflow); report the PNG paths
    - At most two fix rounds (9.12); if any check or screenshot still fails, stop before the commit, list each failure and ask the developer
    - Stop the dev server afterwards
    - Ensure all tests pass, ask the user if questions arise.
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.7, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 5.13, 5.14, 5.15, 5.16, 6.6, 6.7, 6.9, 8.1, 9.5, 9.7, 9.8, 9.9, 9.10, 9.11, 9.12, 9.13_
  - [x] 8.4 Make the one local commit
    - Only after the developer's reply to 5.3, after 8.1, and when every remaining check of 8.3 passes
    - Stage by path: `src/ui/GraveyardScene.tsx`, `src/ui/SceneBackdrop.tsx`, `src/ui/fog-level.ts`, `src/ui/fog-level.test.ts`, `src/ui/fog-level.property.test.ts`, `src/ui/scene-polish.test.ts`, `src/ui/classes.ts`, `src/ui/DemoTimeControl.tsx`, `src/ui/ui-scan.test.ts`, `src/App.tsx`, `src/index.css`, `src/main.tsx`, `src/preview.tsx`, `src/page-identity.test.ts`, `index.html`, `public/favicon.svg`, `public/licenses/fredoka-OFL.txt`, `public/licenses/nunito-OFL.txt`, `README.md`, `package.json`, `package-lock.json`
    - Unless Requirement 6 was cut: `src/ui/first-run.ts`, `src/ui/first-run.property.test.ts`, `src/ui/EmptyState.tsx`, `src/ui/EmptyState.test.ts`, `src/ui/TaskList.tsx`
    - `.gitattributes` (from 8.1)
    - Requirement 7 is cut, so `src/ui/ghost-model.ts` and `src/ui/outer-paint.test.ts` are not staged
    - Any other file a fix round changed, for example `src/ui/StatusRow.tsx` under D37, named in the report
    - Spec files: `.kiro/specs/visual-polish/.config.kiro`, `.kiro/specs/visual-polish/requirements.md`, `.kiro/specs/visual-polish/design.md`, `.kiro/specs/visual-polish/tasks.md`, `.kiro/specs/visual-polish/tasks.meta.json`, `.kiro/specs/mobile-accessibility/tasks.md`, `.kiro/specs/mobile-accessibility/tasks.meta.json`
    - No `git add .` or `git add -A`; show `git status --short` before the commit, so nothing unexpected is left out or included
    - Commit "GT-10: isolate scene stacking, ship fonts, add press feedback, fog and empty state", dropping "and empty state" if Requirement 6 was cut; show `git show --stat HEAD`; never push
    - _Requirements: 9.13, 9.14, 9.15_

## Notes

- No test sub-task is marked optional, because tech.md requires a property test for every invariant and Requirements 9.2 to 9.4 require the unit and component tests.
- Properties 1, 2, 3 and 5 share `src/ui/fog-level.property.test.ts`, so one sub-task (4.2) writes them, one `it` per property with its own tag; this saves three agent starts that would each re-read the specs (developer's request). Property 4 stays in 6.2, because Requirement 6 can be cut.
- Task 1.2 runs on the unchanged code and comes before every source edit in the graph; all source edits start only in the waves after it, so the before-fix proof of 9.6 cannot be skipped.
- Task 2.1 has a wave of its own directly after 1.2, because its `npm install` rewrites `node_modules`; no task that runs vitest, npm or the dev server runs at the same time, and every later task sees the installed Font_Packages.
- `src/index.css` is edited by 2.1, 3.1 and 4.4, and `src/ui/GraveyardScene.tsx` and `src/ui/SceneBackdrop.tsx` by 1.3 and 4.4 (and GraveyardScene by 6.1), so those sub-tasks sit in different waves.
- The developer agreed four task-level choices with the approval of this file: the moon fallback lookup in 1.1 (and with it the glow fallback, the largest circle centred on the moon), the stricter before-fix run in 1.2, stopping in 2.1 only on a family-name, weight-range or `LICENSE` mismatch, and adding the `html` scroll padding in 3.1.
- Task 6 sits in waves after 5.3, so no group B code exists at the stop; it lists the files it touches, so a cut under 9.15 can remove them. Task 7 is cut and has no wave.
- The Check_Script, its seed and the screenshots stay in `%TEMP%` and are never committed.
- Cuts under 9.15: Requirement 7 was cut on 2026-11-22 by the developer at the 5.3 stop; the dropped part of Requirement 9 is the Outer_Paint unit test of 9.3, and no Requirement 7 code was written. Requirement 6 stays, so no part of Requirement 9 is dropped for it. 8.1 confirmed this record: `git status --short` lists neither `src/ui/ghost-model.ts` (unchanged) nor `src/ui/outer-paint.test.ts` (does not exist), so nothing was deleted or reverted, and 8.1 added `.gitattributes` with `public/licenses/*.txt -text` for 9.10.
- Correction for the record: the cancelled first run of 2.1 did not install the Font_Packages. The developer installed them by hand at 15:01 on 2026-11-22, because the workspace permissions block `npm install` for the agent. The second run of 2.1 verified the installed packages (version 5.3.0, family names, weight ranges, `LICENSE`) and wired them in.
- Group A checkpoint 5.2 used one of its two fix rounds, a `press` timing fix in `%TEMP%\gt10-check.ps1` with no repository change. The only open failure was the `dist` "http" search, resolved by the developer adding the attribute-name class to D5 (exactly `http-equiv` and `httpEquiv`); 8.3 re-runs the search.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["1.3", "2.2", "3.2", "4.1"] },
    { "id": 4, "tasks": ["3.1", "3.3", "4.2", "4.3"] },
    { "id": 5, "tasks": ["4.4"] },
    { "id": 6, "tasks": ["4.5", "5.1"] },
    { "id": 7, "tasks": ["5.2"] },
    { "id": 8, "tasks": ["5.3"] },
    { "id": 9, "tasks": ["6.1"] },
    { "id": 10, "tasks": ["6.2", "6.3", "6.4"] },
    { "id": 11, "tasks": ["8.1", "8.2"] },
    { "id": 12, "tasks": ["8.3"] },
    { "id": 13, "tasks": ["8.4"] }
  ]
}
```
