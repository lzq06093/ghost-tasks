# Implementation Plan: graveyard-ghosts (GT-07)

## Overview

This plan builds the Graveyard_Scene, the ghosts and their dissolves in
TypeScript, following the files, geometry, algorithms and test strategy of
`design.md`. The order lets the ghost be seen early: first the four pure
models with their property tests, then a single static ghost of each Tier on
the dev-only Preview_Page, then the living Head_Flame, the faces, the scene
and its wiring into `App.tsx`, the Card_Ghost and check circle, the leaving
ghosts and dissolves, the easter egg, Busy_Mode and Reduced_Motion, and last
the `ui-scan` rules. Four visual checkpoints render the Preview_Page in
headless Edge so the orchestrator can compare the shots with the reference
screenshots. Each implementation task writes its own tests. All checkpoints
are part of the dependency graph and run before the final verification and
the commit.

## Plan-wide rules

- Scope: the files listed in the commit task (13.2). No file under
  `src/domain/`, `src/storage/` or `src/state/` changes, and neither do
  `vite.config.ts`, the tsconfig files, `index.html`, `src/main.tsx` or
  `src/App.test.ts`. `requirements.md`, `design.md`, `.config.kiro`,
  `docs/` and the steering files are not edited.
- No new dependencies. `package.json` and `package-lock.json` stay unchanged.
  Component tests use `React.createElement`, `mount` from
  `src/state/test-support.ts` and `memoryStorage`, like `App.test.ts`.
- Strict TypeScript. No `any`. Relative imports with the `.ts` or `.tsx`
  extension, `import type` for type-only imports.
- Import rules (structure.md and the design): non-test files under `src/ui/`
  import only `react`, sibling UI files, `src/state/index.ts` and
  `src/domain/index.ts`. The pure modules `ghost-model.ts`, `flame-model.ts`,
  `figure-geometry.ts` and `easter-egg.ts` import only `../domain/index.ts`
  and `./format.ts`, and use none of `window`, `document`, `Math.random`,
  `Date.now`, `performance` or `requestAnimationFrame`. `src/preview.tsx` may
  also import `react-dom/client` and `./index.css`; no production file
  imports it. Test files may also import `src/state/test-support.ts`,
  `src/ui/test-dom.ts`, `src/domain/test-arbitraries.ts`, `vitest` and
  `fast-check`.
- The `design/` folder: never open, read, copy or paraphrase
  `design/visual-direction-v*.html` or any other file in `design/`. No
  source, test, CSS, HTML or build file refers to `design/`. Visual work
  comes only from `ui-style.md`, `docs/visual-design.md`, `design.md` and the
  reference screenshots in `%TEMP%\gt07-ref` (proportions only).
- Randomness: every random value in a render path comes from the Seeded_Random
  of the task id (`seedOf`, `hash01`, `mulberry32`). No `Math.random` in any
  `src/ui/` production file or in `src/preview.tsx`.
- User text (task titles, subjects) is rendered only as React text or
  attribute values. No `dangerouslySetInnerHTML`, no network requests, no
  bitmap images, no canvas.
- The Preview_Page files (`ghost-preview.html`, `src/preview.tsx`) carry the
  marker `DEV-ONLY preview (GT-07 D10)`.
- Every task runs the commands it names and shows the real command output. A
  test or check is never reported as passing unless it was run.
- If a test fails, fix the implementation. Never weaken, skip or delete a test
  to make it pass. If the failure suggests the spec itself is wrong, stop and
  ask the developer.
- The tasks may fine-tune chain endpoints (design D26) as long as Property 10
  holds; any such change is listed in the task report.
- No commits, except in the last task (13.2). Never push, never amend.

### Visual check procedure (used by checkpoints 4, 6, 8, 10 and task 13.1)

1. Start `npm run dev` with `control_pwsh_process` (action `start`) and read
   its output for the `Local:` URL (normally `http://localhost:5173/`).
2. Create a fresh user-data-dir `$env:TEMP\gt07-edge-<random>`. Start the
   installed `msedge.exe` as a background process with `--headless=new
   --disable-gpu --hide-scrollbars --remote-debugging-port=<free port>
   --user-data-dir=<that dir> --no-first-run about:blank`.
3. Get the page's `webSocketDebuggerUrl` from
   `http://127.0.0.1:<port>/json/list` and drive it over the DevTools protocol
   with `System.Net.WebSockets.ClientWebSocket` from a helper script kept in
   `%TEMP%` (never in the repository).
4. For each shot: `Emulation.setDeviceMetricsOverride` with width 360 (height
   as listed, `deviceScaleFactor` 2, `mobile` true), except where a shot
   lists another size; `Page.navigate` to
   `<Local URL>ghost-preview.html?view=<view>&t=<ms>` (plus `&rm=1` where
   listed), so animation time is frozen at `t`; wait for the load event, then
   `Runtime.evaluate` of `document.fonts.ready` and two animation frames;
   `Page.captureScreenshot`; save the PNG to `%TEMP%\gt07-shots\<name>.png`.
5. Write or update `%TEMP%\gt07-shots\compare.html` (outside the repository)
   that shows each shot beside
   `C:\Users\lzq36\AppData\Local\Temp\gt07-ref\ref-trio.png` or `ref-full.png`.
6. Report every PNG path and the `compare.html` path so the orchestrator can
   view them next to the reference screenshots.
7. Look at every shot. If a shot clearly fails the requirements (wrong shape,
   wrong colours, missing parts, a broken or blocky gooey filter, faces
   covered, flames cut off), fix the implementation, rerun
   `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui`, and re-shoot
   before completing the checkpoint.
8. Clean up: stop only the `msedge.exe` processes whose command line contains
   the temporary user-data-dir (found with `Get-CimInstance Win32_Process`),
   stop the dev server with `control_pwsh_process` (action `stop`), show with
   `list_processes` and a repeated `Get-CimInstance` query that both are
   stopped, then delete only the temporary user-data-dir and the helper
   scripts and show they are gone. The shots and `compare.html` stay.
9. If the dev server or Edge cannot be started or checked, say so explicitly,
   show what was tried, and leave that check for the developer.

## Tasks

- [x] 1. Pure models
  - [x] 1.1 Create `src/ui/ghost-model.ts` (Tier table, seeds, names, exits) with `src/ui/ghost-model.test.ts` and `src/ui/ghost-model.property.test.ts`
    - `TIERS` with scale, tongue counts, height, speed, pulse strength, period, main and inner gradients, glow, spark and default Expression per Tier, from the design's tier table (D17)
    - `seedOf(id)` (FNV-1a 32-bit), `hash01(seed, ...ints)` (murmur3 finaliser, divided by 2³²), `mulberry32(seed)`
    - `ghostName(title, overdueMs)` built from `durationText` in `./format.ts`, `sceneLabel(n)`, `exitKind(task, now)` (`dissolve` for `done`/`exorcised`, otherwise `fade`, D9)
    - Unit tests: TIERS values and default faces (3.3, 4.2); `exitKind` for done, exorcised, missing task and active task; `sceneLabel` of 0, 1 and 2; Wraith/Wisp flame height ratio ≈ 1.7
    - **Property 1: Seeded random is deterministic and in range**
    - **Property 5: Accessible names match the card text**
    - Each property in its own `fc.assert`, `numRuns ≥ 100`, tagged `// Feature: graveyard-ghosts, Property <n>: <title>`, tasks from `../domain/test-arbitraries.ts`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/ghost-model` and show the real output
    - _Requirements: 1.7, 3.3, 3.6, 4.2, 5.8, 5.11, 7.1, 7.2, 10.1, 11.1, 11.2_
    - _Properties: P1, P5_

  - [x] 1.2 Create `src/ui/flame-model.ts` with `src/ui/flame-model.property.test.ts`
    - `tongueFrame(seed, tier, layer, i, t)` following steps 1 to 9 of the design's "Flame algorithm": life cycle, per-cycle `u` and `r`, base on the head arc, peak height with surge, wind drift, width, length and travel angle, break-off tips, the fixed bed ellipse, the inner core at 0.6 height without tips
    - `pulseAt(seed, tier, t)`, sway `3·pulse`, `blinkClosed(seed, t)` (interval 3000 to 6000 ms, closed 150 ms), float amplitude and duration from the seed (±3 px, 3 to 5 s), `STILL_T = 1700`
    - **Property 7: Tongues rise, drift right, thin out and stay elongated**
    - **Property 8: The flame outline keeps changing**
    - **Property 9: Pulse, surge, sway, blink and float stay in range**
    - Each property in its own `fc.assert`, `numRuns ≥ 100`, tagged
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/flame-model` and show the real output
    - _Requirements: 2.7, 4.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.8, 5.9, 5.10, 5.11_
    - _Properties: P7, P8, P9_

  - [x] 1.3 Create `src/ui/figure-geometry.ts` with `src/ui/figure-geometry.test.ts` and `src/ui/figure-geometry.property.test.ts`
    - `bodyPath(sway)` from the design's outline (viewBox `0 0 120 160`), `FACE` (eye, mouth and blush anchors plus eye and mouth boxes per Expression), `HANDS`, `CHAIN_BANDS` and the approach segments (D26), `chainLinks(band)` (links every 3.6 units, rotated to the tangent, alternating ring and bar), `insideBody(x, y)`
    - Unit tests: at every joint of `bodyPath(0)` and `bodyPath(±3)` the two control points are collinear; the tail tip is the only corner and lies to the lower left of the head centre (3.1)
    - **Property 10: Chains wrap inside the body and keep the face visible**, tagged, `numRuns ≥ 100` (sampling links, link extents and Expressions)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/figure-geometry` and show the real output
    - _Requirements: 3.1, 3.5, 7.8, 7.9, 7.10, 7.12_
    - _Properties: P10_

  - [x] 1.4 Create `src/ui/easter-egg.ts` with `src/ui/easter-egg.test.ts` and `src/ui/easter-egg.property.test.ts`
    - `eggReducer(state, event)` and `EGG_TIMES` (react 850 ms, burst 500 ms, merge 450 ms, angry 2000 ms, idle reset 3000 ms) as in the design's easter-egg table (D11, D25)
    - Unit tests: one example per transition row of the table, including a tap during react1 that counts at once
    - **Property 11: The easter egg follows its machine**, tagged, `numRuns ≥ 100`, over random event lists
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/easter-egg` and show the real output
    - _Requirements: 8.2, 8.3, 8.4, 8.5, 8.6, 8.9_
    - _Properties: P11_

  - [x] 1.5 Add slot layout and `reconcile` to `src/ui/ghost-model.ts`, extending `src/ui/ghost-model.test.ts` and `src/ui/ghost-model.property.test.ts`
    - `assignSlots(prev, ids, busy)` (lowest free slot, surviving slots kept, Busy_Mode compaction of D19), `sceneHeight(width, slots, busy)` (D30), `slotPosition(slot, mode, box)` with the 2 × 6 grid and `ORDER = [3, 1, 5, 2, 4, 0]` (D18), the 3 × 8 busy grid at 0.7 size, z-index = round(y), body width and button box per Tier and mode
    - `reconcile(entries, ghosts, tasks, now)` with live and leaving entries as in the design's "Data Models" (D28)
    - Unit tests: the 328 px slot table; `sceneHeight` gives 240 px with 6 ghosts and 300 px with 7 at 328 px, 300 px and 372 px at 480 px and above
    - **Property 2: Slots are stable, distinct and deterministic**
    - **Property 3: Normal layout keeps faces clear and flames inside** (flame envelope sampled from `tongueFrame` of `./flame-model.ts`, face boxes from `./figure-geometry.ts`)
    - **Property 4: Reconcile shows one ghost per Ghost plus leaving ghosts**
    - **Property 6: Tier parameters grow with overdue time**
    - Each property in its own `fc.assert`, `numRuns ≥ 100`, tagged
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/ghost-model` and show the real output
    - _Requirements: 1.2, 2.1, 2.3, 2.4, 2.5, 2.6, 3.6, 7.1, 7.2, 7.4, 9.1, 10.4, 11.2_
    - _Properties: P2, P3, P4, P6_

- [x] 2. Checkpoint: pure models
  - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output. Ensure all tests pass, ask the user if questions arise.

- [x] 3. A static ghost of each Tier
  - [x] 3.1 Create `src/ui/GhostFigure.tsx`, `src/ui/HeadFlame.tsx`, `src/ui/GhostFace.tsx` and `src/ui/flame-loop.ts` (clock context only)
    - `flame-loop.ts`: `AnimationClockContext` with `{ frozenAt: number | null }`, default null (D16); the rAF loop comes in 5.1
    - `GhostFigure` (`tier`, `seed`, `expression`, `motion`, `idPrefix`): glow spot and blurred halo, three Body_Layers at 1.0, 0.8 and 0.58 about (58, 118) with the Tier gradients in `userSpaceOnUse`, hands, face, orbit arc and four four-point stars and sparks of the Aura (static for now), per-figure ids from `useId()` with non-alphanumeric characters replaced by `-` and prefix `gt-`, root `aria-hidden="true"`
    - `HeadFlame`: tongue ellipses (`rx=ry=1`, one `transform` each), bed ellipse and break-off tips under the shared gooey filter, rendered once at `frozenAt ?? STILL_T`
    - `GhostFace`: eyes with gradient and highlights, blush, and the three default Expressions shy, pout and angry (with the anger mark) from the design's face table; the other Expressions come in 7.1
    - `src/index.css`: add the "Ghost animations" section with the `.gt-frozen` rule and the `animation-delay: calc(var(--gt-delay, 0ms) - var(--gt-t, 0ms))` convention (D16, D23)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 1.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 4.1, 4.2, 5.4, 5.5, 5.7, 5.11_
    - _Properties: none_

  - [x] 3.2 Create the dev-only Preview_Page `ghost-preview.html` and `src/preview.tsx`
    - Both carry `DEV-ONLY preview (GT-07 D10)`; `ghost-preview.html` in the repository root loads `/src/preview.tsx`, which imports `./index.css` and renders with `react-dom/client` (D24)
    - Query `?view=<name>&t=<ms>&rm=1`: `t` sets `AnimationClockContext.frozenAt` (live when absent or not finite), `rm=1` renders figures with `motion="still"`
    - Views for now: `wisp`, `phantom`, `wraith` (one figure on the night background) and `trio` (the three Tiers side by side); fixed task ids keep the seeds stable; an unknown view shows a plain list of view names
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 11.4_
    - _Properties: none_

- [x] 4. Visual checkpoint: static ghosts
  - Follow the "Visual check procedure". Shots: `01-wisp`, `02-phantom`, `03-wraith` (360 × 400, `t=1700`); `04-trio-360` (360 × 400, `t=1700`); `04-trio` (1100 × 700, `t=1700`, the design's size for comparison with `ref-trio.png`)
  - Check against Requirements 3 and 4.1 to 4.2: round face narrowing into one pointed tail to the lower left, three translucent layers, Tier gradients and glow, two hands, default faces, a full still flame with merged tongues and no blocky filter edges, the Aura stars and orbit arc
  - If a shot clearly fails the requirements, fix and re-shoot before completing. Ensure all tests pass, ask the user if questions arise.

- [x] 5. Living head flame
  - [x] 5.1 Add the animation loop and the live flame, pulse, sway and Aura motion
    - `src/ui/flame-loop.ts`: `useAnimationFrame(cb, enabled)` on one shared rAF loop capped at 30 fps, paused while `document.visibilityState !== 'visible'` or the subscriber's element is off screen (IntersectionObserver, visible when missing), still frame when rAF is missing, each subscriber in try/catch and dropped when it throws, the frozen clock calling each subscriber once with `frozenAt` (D15, D16)
    - `src/ui/HeadFlame.tsx`: registers when `live` and writes one `transform` per tongue, tip and bed per frame; never re-renders React
    - `src/ui/GhostFigure.tsx`: per-frame core-group pulse scale about (58, 118) and the three `d` attributes from `bodyPath(3·pulse)`; `motion="still"` registers nothing
    - `src/index.css`: twinkle, spark rise and orbit `stroke-dashoffset` keyframes for the Aura, paused under `.gt-frozen`
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 3.7, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10, 5.11_
    - _Properties: none (P7 to P9 cover the math in 1.2)_

- [x] 6. Visual checkpoint: living flame
  - Follow the "Visual check procedure". Shots: `01-wisp`, `02-phantom`, `03-wraith` again at `t=1700`, plus `01-wisp-t2200`, `02-phantom-t2200`, `03-wraith-t2200` (360 × 400) and `03-wraith-rm` (`t=1700&rm=1`)
  - Check against Requirement 5: elongated tongues leaning up and to the right, tall in the middle and short at the sides, visible gaps and break-off flames, a different outline between `t=1700` and `t=2200`, the Wraith flame clearly taller than the Wisp flame, three flame layers (outer, middle, white core)
  - If a shot clearly fails the requirements, fix and re-shoot before completing. Ensure all tests pass, ask the user if questions arise.

- [x] 7. Faces and scene
  - [x] 7.1 Complete `src/ui/GhostFace.tsx` and add blinking to `src/ui/GhostFigure.tsx`
    - The remaining Expressions oh, huff, happy, calm (with the gold halo) and panic (with sweat drops) from the design's face table (D7)
    - Blink: the eye group gets `scale(1, 0.1)` about y 100 while `blinkClosed(seed, t)`, written by the loop in live mode only
    - Preview: no change needed; expressions are checked on the dissolve and egg shots later
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 4.1, 4.3, 4.4_
    - _Properties: none_

  - [x] 7.2 Create `src/ui/SceneBackdrop.tsx`, `src/ui/GraveyardScene.tsx` and `src/ui/SceneGhost.tsx`, wire them into `src/App.tsx`, and create `src/ui/GraveyardScene.test.ts`
    - `SceneBackdrop`: one aria-hidden SVG (`viewBox 0 0 400 300`, `xMidYMax slice`) with sky gradient, 11 twinkling stars, moon with glow and three craters, two hills and three tombstones as in the design's "Scene"
    - `GraveyardScene` (D14): props `ghosts`, `tasks`, `now`, `onGhostTap`; `role="group"` with `sceneLabel(n)`; entries from `reconcile`; width from ResizeObserver (328 px fallback); height from `sceneHeight` with a 400 ms height transition (D30); one absolutely positioned slot per entry from `slotPosition`, measured from the bottom
    - `SceneGhost` (live entries for now): `<button type="button" aria-label={ghostName(...)}>` with `FOCUS_RING` and `rounded-3xl`, box at least 44 × 44 px, CSS float from the seed, `gt-appear` (fade in and rise 12 px over 600 ms, D21), `onTap` on click, Enter and Space
    - `src/index.css`: float and appear keyframes
    - `src/App.tsx`: read `ghosts` from `useAppState()` and render `<GraveyardScene>` in place of the scene slot div; the status-row slot stays; `onGhostTap` is a no-op until 11.1
    - `src/preview.tsx`: views `main` (scene plus a `TaskList` of three sample tasks at a fixed now, built with the domain `addTask`), `scene6` and `scene7`
    - `GraveyardScene.test.ts` with App, `memoryStorage` and a fake `ClockSource` as in `App.test.ts`: (1) the Scene_Ghost count follows a time advance; (2) Ghost_Names and the tab order (heading, ghosts in `ghosts` order, then the Task_List); the scene group name
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui src/App` and show the real output
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 10.1, 10.2, 10.3, 10.4, 10.5, 11.3_
    - _Properties: none (P2 to P5 cover the helpers)_

- [x] 8. Visual checkpoint: scene
  - Follow the "Visual check procedure". Shots: `05-main-360` (360 × 800, `view=main&t=1700`, compare with the phone in `ref-full.png`); `14-scene6` and `15-scene7` (360 × 400, `t=1700`); `04-trio` again (1100 × 700)
  - Check against Requirements 1 and 2: sky gradient, stars, moon with craters, two hills, three tombstones, ghosts standing in the scene with every face uncovered and every flame inside, lower ghosts in front, scene height 240 px with 6 ghosts and 300 px with 7, no horizontal scrolling (`document.documentElement.scrollWidth <= 360`, shown by `Runtime.evaluate`)
  - If a shot clearly fails the requirements, fix and re-shoot before completing. Ensure all tests pass, ask the user if questions arise.

- [x] 9. Cards, leaving ghosts and dissolves
  - [x] 9.1 Create `src/ui/CardGhost.tsx` and add the Card_Ghost, check circle and highlight to `src/ui/TaskCard.tsx`, `src/ui/TaskList.tsx` and `src/ui/classes.ts`
    - `CardGhost` (`kind`): a still `GhostFigure`, aria-hidden, 32/36/40 px tall by Tier (D22)
    - `classes.ts`: `CHECK_CIRCLE` (44 × 44 px hit area with `FOCUS_RING`, 26 px ring with a 2 px #C9B6FF stroke, check mark at 0.35 opacity, full on hover and focus)
    - `TaskCard` (D31): header row with the check circle `<button aria-label={`Complete ${task.title}`}>` on Open_Tasks calling the same `onComplete(task.id)`, the text column, and the Card_Ghost at the right while the status tone is `overdue`; Edit and Delete pills below; Complete pill removed; done and exorcised cards keep only Delete; `highlighted` prop adds the lavender glow class
    - `TaskList`: `highlightedId` prop passed to the matching card as `highlighted`
    - Extend `GraveyardScene.test.ts`: (8) a haunted card has an aria-hidden Card_Ghost and its status text, and two figures on the page have disjoint gradient and filter ids
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui src/App` and show the real output (the GT-06 App tests that click "Complete <title>" must still pass)
    - _Requirements: 3.8, 6.1, 6.2, 6.3, 8.7, 10.6_
    - _Properties: none_

  - [x] 9.2 Add leaving ghosts, tier change, the fade exit and the Wisp and Phantom dissolves
    - `src/ui/GraveyardScene.tsx`: leaving entries kept in their slot and removed by a scene timer (300 ms fade, the dissolve duration otherwise); a ghost that is haunted again replaces its leaving entry and clears its timer
    - `src/ui/SceneGhost.tsx`: leaving entries render as an `inert`, aria-hidden div with `pointer-events: none` (7.3); tier change in place keeps the old and new figure for 400 ms and crossfades them while the width transitions (D20)
    - Create `src/ui/GhostDissolve.tsx` (`tier`, `seed`, `elapsedMs`, `liftPx`) with the Wisp dissolve (happy, hop, fly up with `--gt-lift`, seven cream stars) and the Phantom dissolve (cream-to-gold beam, pout to calm, halo, brightening, rise along the beam, sparkles, beam closes) on the design's timeline; `dissolveExpression(tier, elapsed)`
    - `src/index.css`: `gt-fade-out` and the Wisp and Phantom keyframes
    - `src/preview.tsx`: views `dissolve-wisp` and `dissolve-phantom` with `elapsedMs = t`
    - Extend `GraveyardScene.test.ts` with fake timers: completing a Phantom task keeps a Leaving_Ghost that is not a button and is removed after 2.2 s; (4) deleting a task fades its ghost out within 300 ms with no dissolve
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 2.8, 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 11.3_
    - _Properties: none (P4 covers `reconcile`)_

  - [x] 9.3 Add the Wraith dissolve to `src/ui/GhostDissolve.tsx`
    - Overlay viewBox `0 0 120 190`: rounded crack at y 170 with a warm #FF8A2B to #FFE38A glow; four chains staggered 0.1 s, links scaling in one by one along the approach segments, then the front bands from `CHAIN_BANDS` and `chainLinks` (#D8D0F0 / #8E84B8, D29); squash and angry to panic with sweat at 1.1 s; one struggle wobble; figure and chains sink into the crack, clipped to y < 170; crack closes; three round smoke puffs; total 4.5 s
    - `src/index.css`: the Wraith keyframes; `src/preview.tsx`: view `dissolve-wraith`
    - Extend `GraveyardScene.test.ts`: (3) completing a Wraith task keeps a Leaving_Ghost that is still present at 4.4 s and removed after 4.5 s; two tasks completed close together each play their own dissolve (7.4)
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui` and show the real output
    - _Requirements: 7.4, 7.7, 7.8, 7.9, 7.10, 7.11, 7.12, 11.3_
    - _Properties: P10 (rerun with the geometry used by the component)_

- [x] 10. Visual checkpoint: dissolves
  - Follow the "Visual check procedure". Shots (360 × 400): `07-dissolve-wisp-t800`, `08-dissolve-phantom-t1200`, `09-wraith-t900` (chains shooting), `10-wraith-t1500` (wrapped, panic), `11-wraith-t2900` (sinking); plus `05-main-360` again (360 × 800) for the check circle and Card_Ghosts
  - Check against Requirements 6 and 7: happy Wisp with stars; Phantom beam, calm face and halo; Wraith crack with only warm light, round links with no spikes, chains straight from the crack and crossing below the body, one cross below the chin and one above the eyes, eyes and mouth uncovered, no chain reaching the flame, a panic face rather than pain; Card_Ghosts and check circles readable at 360 px
  - If a shot clearly fails the requirements, fix and re-shoot before completing. Ensure all tests pass, ask the user if questions arise.

- [x] 11. Easter egg, modes and scan rules
  - [x] 11.1 Add the easter egg to `src/ui/SceneGhost.tsx` and the card highlight to `src/App.tsx`
    - `SceneGhost`: `eggReducer` with `EGG_TIMES` timers; react1 (oh, jelly squash), react2 (huff, wobble), burst (body hidden, ring of 14 Tier-colour blobs to r 40 px), merge, angry at scale 1.15 for 2 s; ignored taps during burst, merge and angry; idle reset after 3 s; every counted tap calls `onTap(taskId)`; no visible counter; all timers cleared on unmount (D11, D25)
    - `src/App.tsx`: `highlight: { taskId, token } | null`, set by `onGhostTap` with a new token and cleared after 1.2 s; passes `highlightedId` to `TaskList`; no State_Context action, no scroll, no focus change (D12)
    - `src/index.css`: jelly, wobble, burst and merge keyframes; `src/preview.tsx`: view `egg-burst` (a Scene_Ghost held in the burst phase at `t`)
    - Extend `GraveyardScene.test.ts`: (7) three taps on a ghost leave AppState and the storage save count unchanged, highlight the linked card, and the highlight is gone after 1.2 s; a fourth tap during the burst is ignored
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui src/App` and show the real output
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.9_
    - _Properties: none (P11 covers the machine)_

  - [x] 11.2 Add Busy_Mode and Reduced_Motion
    - Create `src/ui/motion.ts`: `useReducedMotion()` from `matchMedia('(prefers-reduced-motion: reduce)')` with a change listener, false when `matchMedia` is missing
    - `src/ui/GraveyardScene.tsx` and `src/ui/SceneGhost.tsx`: mode `full`, `busy` (more than 12 entries, leaving ones included) or `reduced` (wins over busy), switched without reload; busy: 0.7 size from the busy grid, still flames, no blink, no Aura, float only, 24 × 24 px minimum box, dissolves and tap reactions still play; reduced: still frame, every appear, tier change and exit a 300 ms opacity fade, tap reactions change only the face, no height transition
    - `src/index.css`: busy and reduced mode classes and a `prefers-reduced-motion` block
    - `src/preview.tsx`: view `busy13`; `rm=1` also forces the scene's reduced mode
    - Extend `GraveyardScene.test.ts`: (5) 13 ghosts give the busy class and no loop subscribers; (6) a `matchMedia` stub for reduced motion gives the still frame and a 300 ms exit after completion
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui src/App` and show the real output
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 10.4, 11.3_
    - _Properties: none_

  - [x] 11.3 Update `src/ui/ui-scan.test.ts`
    - Add every new production file of this plan to `KNOWN_PRODUCTION_MODULES`
    - Purity rule for `ghost-model.ts`, `flame-model.ts`, `figure-geometry.ts` and `easter-egg.ts`: imports only `../domain/index.ts` and `./format.ts`, and none of the tokens `window`, `document`, `Math.random`, `Date.now`, `performance`, `requestAnimationFrame`
    - No `Math.random` in any `src/ui/` production file
    - Each new rule gets a detector self-check like the existing ones; forbidden tokens are built from parts so the scan file does not flag itself
    - Run `npx tsc -p tsconfig.app.json` and `npx vitest run src/ui/ui-scan` and show the real output
    - _Requirements: 5.11, 10.5, 11.1, 11.6_
    - _Properties: none_

- [x] 12. Checkpoint: full suite
  - Run `npx tsc -p tsconfig.app.json`, `npx vitest run` and `npm run lint` and show the real output. Ensure all tests pass, including the domain, storage, state and GT-06 suites and their source scans, ask the user if questions arise.

- [x] 13. Final verification and commit
  - [x] 13.1 Run the full verification commands
    - Run, in this order, `npm test`, `npm run build` and `npm run lint`, and show the real output of each
    - Build output: show that `Test-Path dist/ghost-preview.html` is `False`, that no file under `dist/` has `preview` in its name, and that `Get-ChildItem dist -Recurse -File | Select-String -SimpleMatch 'DEV-ONLY preview (GT-07 D10)'` returns nothing
    - Dev server: start `npm run dev` with `control_pwsh_process` (action `start`), read the `Local:` URL, run `Invoke-WebRequest -UseBasicParsing` on `/` and on `/ghost-preview.html`, and show that both give `StatusCode` `200` and that `/` contains `<div id="root"></div>`
    - Preview shots: follow the "Visual check procedure" for the design's full shot list `01-wisp` to `15-scene7`, including `06-busy13`, `12-egg-burst` and `13-main-reduced` (`view=main&rm=1`), and update `compare.html`
    - Real app at 360 px in the same fresh Edge profile: `Emulation.setDeviceMetricsOverride` width 360 and height 800; navigate to the Local URL; seed `ghost-tasks:v1` through `Runtime.evaluate` with a valid state in the GT-04 schema holding three open tasks due 2 h, 30 h and 80 h before the current time (dates with the local UTC offset, never `Z`); reload; check by `Runtime.evaluate` that the scene group is named "Graveyard, 3 ghosts", that there are three ghost buttons whose names end in "2 hours overdue", "1 day overdue" and "3 days overdue", that each card shows a Card_Ghost, and that `document.documentElement.scrollWidth <= 360`; capture `%TEMP%\gt07-shots\real-app-360.png` and report its path. Show the real evaluated values
    - Clean up as in step 8 of the procedure and show that Edge and the dev server are stopped and the temporary profile and helper scripts are gone
    - Run `git diff --stat -- package.json package-lock.json vite.config.ts index.html src/main.tsx src/domain src/storage src/state` and show that it is empty
    - Run `git grep -n --untracked "design/" -- src ghost-preview.html` and show that it is empty
    - If the dev server or Edge cannot be started or checked, say so explicitly, show what was tried, and leave that check for the developer
    - If any command fails, fix the cause inside the scope of this plan and rerun from `npm test`; report done only when all pass
    - _Requirements: 1.2, 11.4, 11.5, 11.6, 11.7_
    - _Properties: P1 to P11 (full suite)_

  - [x] 13.2 Make the single local commit
    - Run `git status` and show the output
    - Check that every file below exists and that `.gitignore` contains the `/design/` line; if one is missing (for example `tasks.meta.json`), stop and report it instead of committing
    - Stage by name only (no `git add -A`, no `git add .`), exactly these 39 files:
      - `src/App.tsx`, `src/index.css`, `src/preview.tsx`, `ghost-preview.html`
      - `src/ui/TaskCard.tsx`, `src/ui/TaskList.tsx`, `src/ui/classes.ts`, `src/ui/ui-scan.test.ts`
      - `src/ui/ghost-model.ts`, `src/ui/flame-model.ts`, `src/ui/figure-geometry.ts`, `src/ui/easter-egg.ts`, `src/ui/flame-loop.ts`, `src/ui/motion.ts`
      - `src/ui/SceneBackdrop.tsx`, `src/ui/GraveyardScene.tsx`, `src/ui/SceneGhost.tsx`, `src/ui/GhostFigure.tsx`, `src/ui/HeadFlame.tsx`, `src/ui/GhostFace.tsx`, `src/ui/GhostDissolve.tsx`, `src/ui/CardGhost.tsx`
      - `src/ui/ghost-model.test.ts`, `src/ui/ghost-model.property.test.ts`, `src/ui/flame-model.property.test.ts`, `src/ui/figure-geometry.test.ts`, `src/ui/figure-geometry.property.test.ts`, `src/ui/easter-egg.test.ts`, `src/ui/easter-egg.property.test.ts`, `src/ui/GraveyardScene.test.ts`
      - `.gitignore`, `docs/visual-design.md`, `.kiro/specs/task-list/tasks.md`, `.kiro/specs/task-list/tasks.meta.json`
      - `.kiro/specs/graveyard-ghosts/.config.kiro`, `.kiro/specs/graveyard-ghosts/requirements.md`, `.kiro/specs/graveyard-ghosts/design.md`, `.kiro/specs/graveyard-ghosts/tasks.md`, `.kiro/specs/graveyard-ghosts/tasks.meta.json`
    - Run `git diff --cached --name-only` and show it; if any path under `design/` or any other unlisted file is staged, or a listed file is not staged, stop without committing and report it
    - Run `git commit -m "GT-07: add graveyard scene, ghosts and dissolves"`, then `git log -1 --stat` and `git status`, and show the real output
    - Do not push and do not amend. The task tracker may change `tasks.md` or `tasks.meta.json` after the commit; the final report lists those changes from `git status`, and nobody amends the commit
    - _Requirements: 11.6, 11.8_
    - _Properties: none_

## Notes

- No task in this plan is optional. Every test file in the design's Testing
  Strategy table and Properties 1 to 11 are required.
- Each property test is written in the task that implements the helper it
  checks; each property still gets its own `fc.assert` and tag. Property 3
  needs `flame-model.ts` and `figure-geometry.ts`, so the layout half of
  `ghost-model.ts` (1.5) runs one wave after 1.2 and 1.3.
- The visual checkpoints 4, 6, 8 and 10 may change code to fix a failing shot;
  each sits alone in its wave. Shot `04-trio` is taken at 1100 × 700 as the
  design's shot list says, because `ref-trio.png` is a wide shot; it is also
  taken at width 360 (`04-trio-360`). Every other shot uses width 360.
- Files edited by several tasks (`ghost-model.ts`, its two test files,
  `GhostFigure.tsx`, `GhostFace.tsx`, `HeadFlame.tsx`, `flame-loop.ts`,
  `src/index.css`, `src/preview.tsx`, `src/App.tsx`, `GraveyardScene.tsx`,
  `SceneGhost.tsx`, `GhostDissolve.tsx`, `GraveyardScene.test.ts`) are only
  edited by tasks in different waves.
- `src/App.test.ts` is not changed. Its GT-06 cases click "Complete <title>",
  which keeps working because the check circle has the same accessible name
  (D31).
- `GhostFigure.tsx`, `HeadFlame.tsx`, `GhostFace.tsx`, `SceneBackdrop.tsx`,
  `CardGhost.tsx`, `GhostDissolve.tsx`, `flame-loop.ts` and `motion.ts` have
  no test file of their own; `GraveyardScene.test.ts` and the screenshots
  cover them, as the design's Testing Strategy plans.
- Parallel tasks in wave 0 may see each other's half-finished files in
  `npx tsc`; rerun the type check after the wave if it fails for that reason.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4"] },
    { "id": 1, "tasks": ["1.5"] },
    { "id": 2, "tasks": ["2"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["4"] },
    { "id": 6, "tasks": ["5.1"] },
    { "id": 7, "tasks": ["6"] },
    { "id": 8, "tasks": ["7.1"] },
    { "id": 9, "tasks": ["7.2"] },
    { "id": 10, "tasks": ["8"] },
    { "id": 11, "tasks": ["9.1"] },
    { "id": 12, "tasks": ["9.2"] },
    { "id": 13, "tasks": ["9.3"] },
    { "id": 14, "tasks": ["10"] },
    { "id": 15, "tasks": ["11.1"] },
    { "id": 16, "tasks": ["11.2"] },
    { "id": 17, "tasks": ["11.3"] },
    { "id": 18, "tasks": ["12"] },
    { "id": 19, "tasks": ["13.1"] },
    { "id": 20, "tasks": ["13.2"] }
  ]
}
```
