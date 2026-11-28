# Design Document: Graveyard and Ghosts (GT-07)

## Overview

GT-07 fills the empty `data-slot="scene"` of `App.tsx` with the Graveyard_Scene, adds a still Card_Ghost to haunted Task_Cards and replaces the Complete pill with a round check circle (D31). Everything lives in `src/ui/` (plus ghost CSS in `src/index.css` and a dev-only preview entry); `src/domain/`, `src/storage/` and `src/state/` do not change, and no dependency is added. The look follows `ui-style.md`, `docs/visual-design.md` and the two reference screenshots (proportions only). Requirement decisions D1 to D13 stand; new decisions start at D14.

Approach in one paragraph: pure helper modules compute tiers, seeded randomness, slots, names, flame frames and chain geometry. A presentational `GraveyardScene` receives `ghosts`, `tasks` and `now` as props, keeps a small list of entries (live and leaving) and renders one absolutely positioned slot per entry. Each slot draws a `GhostFigure` SVG. One shared `requestAnimationFrame` loop moves flame tongues, pulse, tail sway and blink by writing one SVG attribute per element through refs; CSS keyframes drive float, twinkle, sparks, orbit, appear, egg reactions and dissolves. An injectable animation clock freezes both for screenshots.

## Architecture

```mermaid
flowchart TD
  App[App.tsx] -->|ghosts, tasks, now, onGhostTap| Scene[GraveyardScene] --> Bg[SceneBackdrop]
  App -->|highlightedId| List[TaskList] --> Card[TaskCard] --> CG[CardGhost]
  Scene --> Slot[SceneGhost] --> Fig[GhostFigure] --> Flame[HeadFlame]
  Slot --> Diss[GhostDissolve]
  Flame -. register .-> Loop[flame-loop.ts rAF + AnimationClock]
  Model[pure: ghost-model, flame-model, figure-geometry, easter-egg] --> Scene & Fig & Slot
```

- D14: `GraveyardScene` is presentational (props in, `onGhostTap` out) and does not call `useAppState`. App passes the context values. The preview page can then render scenes without a StateProvider or localStorage.
- D15: animation driver. Flame tongues need a new seeded x position and peak height on every life cycle. CSS keyframes repeat the same path, so new values would need a React re-render or a CSS variable write per tongue per cycle. A single shared rAF loop computes each tongue as a pure function of `(seed, layer, index, t)`, which also makes frames deterministic for screenshots. Each tongue is a unit ellipse (`rx=ry=1`) moved by one `transform="translate() rotate() scale()"` write, so a Wraith costs about 75 attribute writes per frame. The loop is capped at 30 fps. It skips work while `document.visibilityState !== 'visible'` or while the scene is off screen (IntersectionObserver; assumed visible when the API is missing). It never re-renders React. Float, twinkle, sparks, orbit, appear, egg and dissolve motions are fixed paths and stay in CSS.
- D16: animation clock. `AnimationClockContext` holds `{ frozenAt: number | null }` (default null). When frozen, the loop calls each subscriber once with `frozenAt`, and the scene root gets class `gt-frozen` with `--gt-t: <frozenAt>ms`. Every ghost CSS animation uses `animation-delay: calc(var(--gt-delay, 0ms) - var(--gt-t, 0ms))`, and `.gt-frozen *` sets `animation-play-state: paused`, so a paused animation shows its frame at `t`.
- D23: ghost keyframes and classes go in `src/index.css` under a "Ghost animations" section. The ui-scan import rule rejects CSS imports from `src/ui/`, and `index.css` is already loaded by both entries.

## Components and Interfaces

### Files under `src/ui/`

| File | Kind | Exports / props | Renders or does |
|---|---|---|---|
| `ghost-model.ts` | pure | `TIERS`, `seedOf(id)`, `mulberry32(seed)`, `hash01(seed, ...ints)`, `assignSlots(prev, ids, busy)`, `sceneHeight(width, slots, busy)`, `slotPosition(slot, mode, box)`, `ghostName(title, overdueMs)`, `exitKind(task, now)`, `reconcile(entries, ghosts, tasks, now)` | Ghost_Helpers (11.1): imports only `../domain/index.ts` and `./format.ts` |
| `flame-model.ts` | pure | `tongueFrame(seed, tier, layer, i, t)`, `pulseAt(seed, tier, t)`, `blinkClosed(seed, t)`, `STILL_T` | Flame and body-motion math (section "Flame algorithm") |
| `figure-geometry.ts` | pure | `bodyPath(sway)`, `FACE`, `HANDS`, `CHAIN_BANDS`, `chainLinks(band)`, `insideBody(x, y)` | Body outline, anchors, chain geometry, point-in-body test |
| `easter-egg.ts` | pure | `eggReducer(state, event)`, `EGG_TIMES` | Egg state machine (Requirement 8) |
| `flame-loop.ts` | effectful | `useAnimationFrame(cb, enabled)`, `AnimationClockContext` | Shared rAF loop, visibility and intersection pause, frozen clock |
| `motion.ts` | effectful | `useReducedMotion()` | `matchMedia('(prefers-reduced-motion: reduce)')` with a change listener; false when `matchMedia` is missing |
| `SceneBackdrop.tsx` | component | none | Sky, stars, moon, hills, tombstones (one aria-hidden SVG) |
| `GraveyardScene.tsx` | component | `ghosts`, `tasks`, `now`, `onGhostTap(id)` | Group "Graveyard, N ghosts", entries, mode (full, busy, reduced), slots |
| `SceneGhost.tsx` | component | `entry`, `task`, `position`, `mode`, `onTap` | Live: `<button>` with egg reactions. Leaving: aria-hidden `inert` div with exit |
| `GhostFigure.tsx` | component | `tier`, `seed`, `expression`, `motion: 'live' \| 'still'`, `idPrefix` | The flame spirit SVG: glow, halo, layers, flames, hands, face, aura |
| `HeadFlame.tsx` | component | `seed`, `tier`, `layer`, `filterId`, `gradientId`, `live` | Tongue ellipses under the gooey filter; registers with the loop when live |
| `GhostFace.tsx` | component | `expression`, `eyesRef` | Face shapes per Expression |
| `GhostDissolve.tsx` | component | `tier`, `seed`, `elapsedMs`, `liftPx` | Beam, crack, chains, stars, sparkles, smoke for the exit |
| `CardGhost.tsx` | component | `kind` | Still `GhostFigure`, aria-hidden, height 32/36/40 px by tier |

Filter and gradient ids come from React `useId()` with every non-alphanumeric character replaced by `-` and the prefix `gt-`, so each figure owns its ids (3.8).

### Changes to existing files

- `App.tsx`: reads `ghosts` from `useAppState()` as well, renders `<GraveyardScene ghosts tasks now onGhostTap>` in place of the scene slot div (the status-row slot stays), and holds `highlight: { taskId, token } | null`. `onGhostTap` sets it with a new token and a 1.2 s timeout clears it. This is UI state only and calls no action (8.7, 8.8). It passes `highlightedId` to `TaskList`, which passes `highlighted` to `TaskCard`.
- `TaskCard.tsx` (D31): a header row `flex items-center gap-2`. On Open_Tasks it starts with a check-circle `<button type="button" aria-label={`Complete ${task.title}`}>` styled by a new `CHECK_CIRCLE` in `classes.ts`: a `size-11 shrink-0 rounded-full` hit area (44 × 44 px) with `FOCUS_RING`, holding an aria-hidden SVG ring of 26 px with a 2 px #C9B6FF stroke and a check mark at 0.35 opacity that turns full on hover and focus. It calls the same `onComplete(task.id)`, so the `completeTask` call and the GT-06 focus move to the heading stay unchanged. Next comes a `min-w-0 flex-1` text column (title, subject, due and status lines) and, while `status.tone === 'overdue'`, a `<CardGhost kind={ghostKind(now - dueAt)}>` at the right (D22). The buttons row below keeps the Edit and Delete pills; the Complete pill is removed. Done and exorcised cards have no check circle and keep only Delete (GT-06 3.6). The GT-06 App tests that click "Complete <title>" keep working because the accessible name is unchanged. `highlighted` adds the class `shadow-[0_0_0_3px_#C9B6FF,0_0_18px_#C9B6FF] transition-shadow`. There is no scroll and no focus change (D12).
  - **Change 2026-11-28 (developer).** GT-10d draws the ring and the check mark in mint #9FF0D0 in place of #C9B6FF (about 10.8:1 on the card). Size, the 2 px stroke and the 0.35 check-mark hint stay. The Edit and Delete pills use the secondary outline pill.
- `src/index.css`: ghost keyframes, mode classes, `prefers-reduced-motion` block.
- `ui-scan.test.ts`: (a) the new production files are added to `KNOWN_PRODUCTION_MODULES`. (b) A purity rule for `ghost-model.ts`, `flame-model.ts`, `figure-geometry.ts` and `easter-egg.ts`: imports only `../domain/index.ts` and `./format.ts`, and none of the tokens `window`, `document`, `Math.random`, `Date.now`, `performance`, `requestAnimationFrame`. (c) No `Math.random` in any `src/ui/` production file (5.11). Each new rule gets a detector self-check like the existing ones, and the forbidden tokens are built from parts. Existing import rules already allow every new file (siblings, `react`, the barrels), and App only imports `./ui/GraveyardScene.tsx`.

### Dev-only Preview_Page (D10, D24)

- `ghost-preview.html` in the repository root loads `/src/preview.tsx`. Both are marked `DEV-ONLY preview (GT-07 D10)`. `src/preview.tsx` sits at `src/` level like `main.tsx`, because it needs `react-dom/client`, which ui-scan forbids in `src/ui/`. No production file imports it: the ui and App import rules already reject `../preview.tsx` and `./preview.tsx`.
- Query `?view=<name>&t=<ms>&rm=1`. It renders the named view inside `AnimationClockContext` with `frozenAt = t` (live when `t` is absent), and `rm=1` forces the still mode. Views: `wisp`, `phantom`, `wraith`, `trio`, `main` (scene plus a `TaskList` of three sample tasks at a fixed now, built with the domain `addTask`), `scene6`, `scene7`, `busy13`, `dissolve-wisp`, `dissolve-phantom`, `dissolve-wraith`, `egg-burst`. Fixed task ids keep the seeds stable.
- Build exclusion: `vite build` takes `index.html` as its only input, and `vite.config.ts` is not changed. `tsc -b` type-checks `src/preview.tsx` (tsconfig.app includes `src`), but nothing bundles it. Delivery checks that `dist/` has no `ghost-preview.html` and that no file in `dist/` contains the marker text. GT-11 publishes `dist/` only.

## Ghost geometry (figure viewBox `0 0 120 160`)

Body: head circle centre C = (60, 96), radius 30, so the body is 60 units wide. Rendered width = `bodyWidthPx × 2`, and px per unit k = bodyWidthPx / 60. Outline, clockwise from the head top, all cubic segments:

`M60 66 C77 66 90 79 90 96 · C90 112 80 124 66 131 · C58 135 50 138 41+s 145 · C43 138 40 132 36 127 · C32 122 30 110 30 96 · C30 79 43 66 60 66 Z`

At every joint the two control points are collinear, so the outline is smooth. The tail tip (41+s, 145) is the only corner, curving to the lower left. Sway s = 3·pulse(t) moves the tip, and the two neighbouring control points move by 2s/3 (`bodyPath(s)`).

| Part | Geometry |
|---|---|
| Layers | Same path in groups scaled about P0 = (58, 118): outer 1.0 (main gradient, opacity 0.93), middle 0.8 (inner gradient, 0.8), inner 0.58 (white, 0.6). Gradients run vertically, bottom to top, in `userSpaceOnUse` from y 145 to y 66 |
| Halo, glow | Outer path copy blurred (σ 5) in the tier glow colour at 0.55. Behind it a radial gradient circle at (60, 100) r 58 in the glow colour, from 0.5 to 0 |
| Hands | Ellipses rx 4, ry 5.5 at (31, 116) rotated −30° and (89, 116) rotated 30°, inner gradient |
| Face anchor | Eye centres (48.5, 100) and (71.5, 100); mouth centre (60, 110); blush (41, 108) and (79, 108) |
| Orbit arc | Ellipse centre P0, rx 40, ry 9, rotated −10°; white stroke 1.6, opacity 0.6, `stroke-dasharray: 24 230`; CSS animates `stroke-dashoffset` over 4 s |
| Stars | 4 four-point stars (four concave quadratic arcs), size 2.5 to 4, one per quadrant at seeded angle and radius 44 to 54 from (60, 92), #FFF6C8, twinkle 1.6 to 2.4 s staggered |
| Sparks | 2 (Wraith 3) circles r 1.2 in the tier spark colour, starting near (44..76, 80); they rise 30 units and fade over 2.2 s, staggered |

Tier table (from `docs/visual-design.md` §2 and §5):

| | Wisp | Phantom | Wraith |
|---|---|---|---|
| Scale | 0.6 | 0.8 | 1.0 |
| Main gradient | #B6FFD0 → #6FE8E0 → #3C9CF2 | #B9E4FF → #9FA6FF → #6A55E6 | #FFB4E4 → #C084FF → #5B33C8 |
| Inner gradient | #E2FFE9 → #8FDCFF | #E6F2FF → #B7B0FF | #FFE0F4 → #C9A2FF |
| Glow / spark | #7FF0E0 / #A8F5E0 | #C9B6FF / #C2C0FF | #7C5CD6 / #D79BFF |
| Tongues outer / middle / inner | 12 / 8 / 5 | 15 / 10 / 6 | 18 / 13 / 7 |
| Height h / speed v / pulse strength p | 0.72 / 0.85 / 0.75 | 1 / 1 / 1 | 1.25 / 1.4 / 1.4 |
| Pulse period P | 3.4 s | 3.0 s | 2.6 s |
| Default expression | shy | pout | angry |

- D17: the body pulse amplitude is 0.08 for every tier (Requirement 5.9: 0.92 to 1.08). The "pulse strength" factor from the visual design scales the flame surge instead: Wraith height / Wisp height = 1.25 / 0.72 ≈ 1.74 (5.8).

## Flame algorithm (`flame-model.ts`)

`seed = seedOf(taskId)` (FNV-1a 32-bit). `hash01(seed, a, b, c)` mixes the integers with the murmur3 finaliser and divides by 2³², giving a stateless value in [0, 1). `pulse(t) = sin(2π(t/1000 + φ)/P)`, with φ = hash01(seed, 7)·P.

For tongue i of layer L (count N_L), at time t in seconds:
1. Life: `T = (0.75 + 0.45·hash01(seed,L,i,0)) / v`, offset `o = hash01(seed,L,i,1)·T`, cycle `k = ⌊(t+o)/T⌋`, age `a = frac((t+o)/T)`.
2. Per cycle (new values each k): `u = 2·hash01(seed,L,i,k+2) − 1`, `r = hash01(seed,L,i,−k−2)`.
3. Base on the head arc: `x0 = 60 + 17u`, `y0 = 96 − √(30² − (x0−60)²) + 3`.
4. Peak height: `H = 30·h·(0.55 + 0.45r)·(1 − 0.55u²)·S`, with surge `S = 1 + 0.18·p·max(0, pulse(t))`. Middle tongues are tall and side tongues short; the surge peaks with the body pulse.
5. Motion: `y = y0 − H·a^0.85`, wind `x = x0 + 0.3·H·a²`.
6. Shape: width `w = 4.2·(1−a)^0.8·(1 − 0.3|u|)`, length `ℓ = w·(2.2 + 1.3a)`. The angle is the travel direction, `θ = atan2(0.6·a, 0.85·a^−0.15)`, which leans more to the right as the tongue rises. Output: `translate(x y) rotate(θ°) scale(w ℓ)`.
7. Break-off: outer and middle tongues with r > 0.5 carry a tip ellipse. For a < 0.55 it sits at `y − 0.8ℓ` and merges with the tongue. After that it climbs an extra `0.25H·(a−0.55)/0.45` and shrinks to `0.55w·(1 − (a−0.55)/0.45)`, so the threshold separates it into a small flame that goes out.
8. Bed: one fixed ellipse (rx 14, ry 5 at (60, 68)) per layer, scaled vertically by S. It roots the tongues into one connected base. Away from the bed, narrowing tongues leave gaps.
9. Layers: middle and inner flames use the same formulas in their scaled groups. The inner core multiplies H by 0.6 and has no tips. Flame fill: outer uses the main gradient's middle-to-top stops, middle uses the inner gradient's top stop, inner is white.

Gooey filter (one per figure, shared by its three flames, `userSpaceOnUse` region x −20%, y −30%, w 140%, h 160%): `feGaussianBlur stdDeviation 2.6` → `feColorMatrix type="matrix" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 16 -6.5"`. Close tongues merge, and pieces more than about 5 units apart split. Blur scales with the layer group, so smaller layers get finer flames.

Per-frame writes in live mode: tongue transforms; core group `translate(58 118) scale(1+0.08·pulse) translate(−58 −118)`; the three `d` attributes from `bodyPath(3·pulse)`; and the eye group `scale(1, 0.1)` about y 100 while `blinkClosed` (blink interval B = 3000 + 3000·hash01(seed, 9) ms; closed when `(t·1000 + φ_b) mod B < 150`). Still mode renders the frame at `STILL_T = 1700 ms` (every tongue mid-life) and registers nothing (9.1, 9.3, 9.4). The first React render always writes the frame at `frozenAt ?? STILL_T`, so jsdom and no-rAF browsers show a full flame.

## Faces (`GhostFace.tsx`, lines #16205C, round caps)

Eyes are ellipses rx 4.6, ry 6.2 filled with the vertical gradient #141B55 → #2B5FC7 → #7FD0FF. Highlights are white circles: r 1.8 at (−1.5, −2.4) and r 0.9 (opacity 0.85) at (+1.6, +2.2) from the eye centre. Blush is ellipse rx 5, ry 2.8, #FF8FA8 at 0.6.

| Expression | Eyes | Brows / extras | Mouth |
|---|---|---|---|
| shy | normal | none | small D: `M55 108 Q60 114 65 108 Z` #C93C63, tongue ellipse #FF9DB5 |
| pout | normal | short brows slanting down toward the centre (inner ends lower) | small down arc `M55 112 Q60 108 65 112` |
| angry | normal | thick brows (stroke 3) from (41, 89) down to (53, 93), mirrored; blush rx 6; anger mark of four curved #FF5C8A strokes at (88, 70) | wavy line of three `q` bumps from x 53 to 67 |
| oh | rx 5.4, ry 7.2 | none | circle r 2.6 at (60, 111) |
| huff | normal | blush rx 7, ry 4 (puffed); three small cream steam puffs above the head sides | short pressed wavy line |
| happy | upward arcs `M44 101 Q48.5 96 53 101` | none | wide open `M53 107 Q60 117 67 107 Z` with tongue |
| calm | gentle down arcs `M44 99 Q48.5 103 53 99` | halo: gold ring, ellipse (60, 56) rx 14, ry 3.5, stroke #FFE38A, with a soft wider #FFF3B8 glow ring behind at 0.4 | small smile `M56 109 Q60 112 64 109` |
| panic | rx 5.6, ry 7.4 | raised worried brows; two #9FE3FF sweat drops at (87, 84) and (34, 88) | wavy open mouth, filled #C93C63 |

The eyes group carries the blink transform, so closed-eye expressions (happy, calm) are not squashed further.

## Scene (`GraveyardScene.tsx`, `SceneBackdrop.tsx`)

The box is `relative overflow-hidden rounded-3xl w-full` with height H from `sceneHeight` (D30): under 480 px wide (Base_Width 64, k = 1.0667) 240 px for one row and 300 px for two rows or Busy_Mode; otherwise (Base_Width 80, k = 1.333) 300 px and 372 px. Width comes from a ResizeObserver (default 328 px). The backdrop SVG has `viewBox 0 0 400 300` and `preserveAspectRatio="xMidYMax slice"`. It contains: the sky linear gradient #171230 → #241C4A → #3A2E73; 11 stars r 0.8 to 1.6 in white at 0.7, twinkling 2 to 4 s; the moon at (338, 58) r 24 #FFF6E6 with a radial cream glow r 46 and three craters #C9B6FF at 0.25; the back hill path (#241C4A) and the front hill (#171230 at 0.7); and three tombstones (#3A2E73, rounded tops, 18 to 24 wide) at x 70, 214 and 330 standing on the hills.

- D18: slot grid for up to 12 ghosts. There are 2 rows of 6 columns at the same column x, ordered by `ORDER = [3, 1, 5, 2, 4, 0]`: slot s is row ⌊s/6⌋ and column ORDER[s mod 6]. One ghost sits near the centre, and three spread out evenly. Column x runs from `34k` (hand edge) to `W − 37k` (right edge of the wind-drifted flame) in 5 equal steps (50.4 px at 328 px). At rest a Wraith neighbour's body edge stays 1.2 px outside the eyes (pulse: see Notes for review). Slots 0..5 form row 0, whose head centre sits 66k above the scene bottom; row 1 (slots 6..11) is 116k higher, so the back row's mouth clears the front row's highest flame tip (92k above its head centre) plus float. Odd columns sit 4 px lower and are drawn in front (z-index = round(y)). Positions are measured from the scene bottom (CSS `bottom`), so ghosts stay on the ground while the height changes. A two-row scene below 300 px cannot keep 12 faces uncovered (2.5).
- D19: Busy_Mode packs 3 rows × 8 columns at 0.7 size (row pitch 80·0.7k) into the two-row height (300 px at 360 px). Slot n ≥ 24 reuses cell n mod 24 with a seeded offset of ±10 px x and ±8 px y. When the count drops to 12 or fewer, slots ≥ 12 move to the lowest free slots below 12. Slots below 12 never move.
- D30: scene height. `sceneHeight(width, slots, busy)` returns the one-row height (240 px under 480 px wide, 300 px otherwise) while every slot is below 6 and Busy_Mode is off, and the two-row height (300 px / 372 px) otherwise. New ids take the lowest free slot, so the scene grows exactly when a 7th ghost appears. Slots never move (D5), so it shrinks only when the last ghost in row 1 leaves and may stay tall with fewer than 7 ghosts. The box animates `height` over 400 ms (`transition-[height]`, none in Reduced_Motion). Checks at 360 px: one row, the flame tip is 70.4 + 98.1 = 168.5 px above the bottom, 71.5 px below the top; two rows, the row 1 tip is 292.3 px above the bottom, 7.7 px below the top at rest and 4.7 px at the top of its float. Reason: most screens show only a few ghosts, the reference phone scene is about 220 px tall, and a fixed 300 px scene would take 60 px more of a 360 px phone even with one ghost; 240 px stays inside 1.2.
- `assignSlots(prev, ids, busy)`: keeps every id that is already placed, gives each new id the lowest free slot in id-list order, and compacts as in D19. On mount, prev is empty, so slots are a pure function of the ordered ids (2.4). A Leaving_Ghost keeps its slot until it is removed.
- Float: CSS `translateY` between −3 px and +3 px, duration 3 + 2·hash01(seed, 5) s, delay −hash01(seed, 6)·duration (2.7).

## Data Models

```ts
type Expression = 'shy'|'pout'|'angry'|'oh'|'huff'|'happy'|'calm'|'panic'
type Mode = 'full' | 'busy' | 'reduced'          // reduced wins over busy
type Exit = 'dissolve' | 'fade'
interface TierParams { scale; tongues: [n, n, n]; height; speed; pulse; periodS; main: [c,c,c]; inner: [c,c]; glow; spark; face: Expression }
interface SceneEntry { taskId: TaskId; slot: number; kind: GhostKind; title: string; overdueMs: number;
  leaving: null | { exit: Exit; startedAt: number /* scene-local ms */ } }
type EggState = { phase: 'idle'|'react1'|'react2'|'burst'|'merge'|'angry'; count: 0|1|2|3 }
type EggEvent = 'tap' | 'phaseDone' | 'idleTimeout'
interface ChainBand { from: [x,y]; to: [x,y]; bow: number }   // figure units
```

`reconcile(entries, ghosts, tasks, now)` returns the next entries:
- Every Ghost becomes a live entry. Kind, title and overdueMs are refreshed, and the slot is kept. A leaving entry for the same id becomes live again.
- A live entry whose id is no longer a Ghost becomes leaving, with `exit = exitKind(task, now)`. That is `dissolve` when `taskStatus` is `done` or `exorcised`, otherwise `fade` (task missing, or active after time moved back) (D9).
- Leaving entries are removed only by the scene's timer: 300 ms for fade, the dissolve duration otherwise, or 300 ms in reduced mode.
- Live entries keep the `ghosts` order, and leaving entries follow them.

## Lifecycle and dissolves

- Appear: a new live entry gets `gt-appear` (opacity 0 → 1 and translateY 12 px → 0 over 600 ms). D21: ghosts that are already overdue when the page loads fade in the same way.
- D20, tier change in place: the slot keeps the old figure and the new one for 400 ms. The old one fades out and the new one fades in while the wrapper's width transitions. This avoids relying on browser support for `stop-color` transitions.
- Exit: a leaving entry renders `<GhostDissolve>` (exit `dissolve`) or `gt-fade-out` 300 ms (exit `fade`). Elapsed time is `now − startedAt` from scene timers set at each expression step (a few re-renders), or `frozenAt` in the preview. `dissolveExpression(tier, elapsed)` picks the face. `--gt-lift` (slot y plus figure height, px) lets beams reach the scene top and flights leave it. In reduced mode every appear, tier change and exit is a 300 ms opacity fade (9.6).

| Tier (total) | Time (s) | Step |
|---|---|---|
| Wisp (1.5) | 0 – 0.6 | face happy; hop up 10 units with a landing squash |
| | 0.6 – 1.5 | fly up by `--gt-lift` with opacity → 0; 7 small cream stars burst out to r 30 and fade by 1.3 |
| Phantom (2.2) | 0 – 0.4 | beam opens: trapezoid div from the scene top (clip-path 42%/58% top, full width bottom), `linear-gradient(#FFF6E6, #FFE38A)` at 0.7 to transparent, scaleX 0 → 1 |
| | 0.4 – 1.0 | pause; face pout → calm at 0.4; halo appears 0.5 – 0.8; a white copy of the body path goes from opacity 0 to 0.45 (brighten) 0.5 – 1.0 |
| | 1.0 – 1.8 | rise along the beam, opacity → 0.2; 8 #FFE38A sparkles drift up from 1.4 to 2.0 |
| | 1.8 – 2.2 | beam scaleX → 0 |
| Wraith (4.5) | 0 – 0.5 | crack opens at overlay y 170 (the overlay viewBox `0 0 120 190` extends the figure): rounded lens, dark centre #241C4A, glow #FF8A2B → #FFE38A |
| | 0.5 – 1.1 | 4 chains, staggered 0.1 s, each about 0.45 s, links scale in one by one (delay 18 ms per link) |
| | 1.1 | tighten: squash scale(1.08, 0.88) for 150 ms; angry → panic with sweat |
| | 1.8 – 2.3 | one struggle wobble (±6°) |
| | 2.5 – 3.4 | figure and chains translateY +60 units, clipped to y < 170, so they sink into the crack |
| | 3.4 – 3.9 | crack scaleX → 0; 3 round smoke puffs #A99FCB at 0.5 rise and fade until 4.5 |

Chains (D26, `figure-geometry.ts`). Births on the crack: left at x 40 and 50, right at x 66 and 76 (y 170). Each approach is a straight segment, drawn behind the body, to the opposite side: the left births end at (72, 128) and (80, 116), the right births at (44, 127) and (36, 113). The segments cross below the body. Each chain then passes behind the body and shows one front band, drawn above the body as a quadratic curve that bows 2 units down to follow the round body:

- chin X, crossing near (56, 120): left-born L1 (40, 125) → (84, 112), right-born R1 (70, 127) → (34, 110)
- forehead X, crossing near (60, 81): left-born L2 (33, 88) → (80, 76), right-born R2 (87, 88) → (40, 76)

Band ends lie inside the body edge and below the head top (y 66), so no band reaches the Head_Flame. Links are spaced 3.6 units along the path and rotated to its tangent. They alternate a face-on ring (ellipse rx 2.6, ry 1.7, no fill) and an edge-on rounded bar (4 × 1.2). Fill #D8D0F0, stroke #8E84B8 1 (D29). The links are round and have no spikes. The tasks phase may fine-tune endpoints as long as Property 10 holds.

## Easter egg (`easter-egg.ts`, `SceneGhost.tsx`)

| State | tap | phaseDone | idleTimeout (3 s after last counted tap) |
|---|---|---|---|
| idle, count 0 | react1 (oh, jelly squash 0.85 s), count 1 | none | none |
| react1 / idle count 1 | react2 (huff, wobble 0.85 s), count 2 | → idle, count kept | → idle, count 0 |
| react2 / idle count 2 | burst, count 3 | → idle, count kept | → idle, count 0 |
| burst (500 ms: body hidden, a ring of 14 tier-colour blobs flies out to r 40 px) | ignored | → merge (450 ms, blobs fly back) | ignored |
| merge | ignored | → angry (2 s, angry face, scale 1.15) | ignored |
| angry | ignored | → idle, count 0 | ignored |

- D25: a tap during react1 counts at once and replaces the running reaction. In reduced mode the machine is the same, but react1 and react2 change only the face, burst and merge last 0 ms, and angry has no scale (9.5).
- Every counted tap calls `onTap(taskId)`, and App highlights the card. Ignored taps do not. The egg dispatches nothing to the State_Context and shows no counter (8.8, 8.9). Busy mode keeps all reactions, with still flames.

## Accessibility

- The scene root is `<div role="group" aria-label={sceneLabel(n)}>` ("Graveyard, N ghosts" / "1 ghost" / "no ghosts", where n counts live entries). The backdrop SVG, every figure SVG, dissolve overlays and Card_Ghosts are `aria-hidden="true"`.
- A live Scene_Ghost is `<button type="button" aria-label={ghostName(title, overdueMs)}>`, so click, tap, Enter and Space all count a tap (8.1). Buttons appear in DOM order of `ghosts`, which is the tab order after the heading and before the Task_List (10.2). z-index draws lower ghosts in front. The button box is body width + 12 px by body plus flame height, at least 44 × 44 (busy: 24 × 24). It shows `FOCUS_RING` with `rounded-3xl`, which encloses body and flame (10.3).
- Leaving ghosts are a `div` with `inert`, `aria-hidden` and `pointer-events: none` (7.3). Titles appear only as attribute or text values (10.5).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Seeded random is deterministic and in range

For any task id string and any integers, `seedOf` and `hash01` return the same value on every call, `mulberry32(seedOf(id))` yields the same sequence twice, and every value lies in [0, 1).

**Validates: Requirements 5.11, 11.2**

### Property 2: Slots are stable, distinct and deterministic

For any sequence of ghost id lists (adds and removals), `assignSlots` keeps every surviving id's slot below 12, gives new ids the lowest free slot, and gives every id a distinct slot. When at most 12 ids remain, all slots lie in 0..11. On an empty start it returns the same map for the same ordered ids.

**Validates: Requirements 2.3, 2.4, 11.2**

### Property 3: Normal layout keeps faces clear and flames inside

For any scene width from 328 to 544 px, any set of occupied slots in 0..11 with the scene height H = `sceneHeight(width, slots, false)`, any two distinct slots of that set, any tiers and any float offsets in ±3 px, the front ghost's body, hands and flame envelope (sampled from `tongueFrame`) do not overlap the other ghost's eye and mouth boxes by more than 0 px. Every flame envelope lies inside the H-tall scene box, and the ghost with the larger y has the larger z-index. H is the one-row height exactly when every slot is below 6, and `sceneHeight` with busy true always gives the two-row height.

**Validates: Requirements 1.2, 2.5, 2.6**

### Property 4: Reconcile shows one ghost per Ghost plus leaving ghosts

For any previous entries, tasks and now, the live entries of `reconcile` equal `deriveGhosts(tasks, now)` in id and order with unchanged slots for surviving ids. The leaving entries are exactly the earlier entries whose ids are no longer Ghosts (plus earlier leaving entries). Each new leaving entry's exit is `dissolve` exactly when its task is `done` or `exorcised`.

**Validates: Requirements 2.1, 7.1, 7.2, 7.4**

### Property 5: Accessible names match the card text

For any task that is haunted at now, `ghostName(task.title, now − dueAt)` equals `` `${task.title}, ${statusLine(task, now).text}` ``. For any n ≥ 0, `sceneLabel(n)` is "Graveyard, no ghosts", "Graveyard, 1 ghost" or "Graveyard, n ghosts".

**Validates: Requirements 1.7, 10.1**

### Property 6: Tier parameters grow with overdue time

For any pair of tiers in order Wisp < Phantom < Wraith, scale, tongue counts, height, speed and pulse strength strictly increase. For any scene width and tier, body width equals Base_Width × scale (× 0.7 in busy mode), and the button box is at least 44 × 44 px (24 × 24 busy).

**Validates: Requirements 3.6, 5.8, 10.4, 11.2**

### Property 7: Tongues rise, drift right, thin out and stay elongated

For any seed, tier, layer, tongue index and two times within one life cycle with age a1 < a2: `tongueFrame` is deterministic; y(a2) < y(a1), x(a2) ≥ x(a1), w(a2) ≤ w(a1); ℓ/w ≥ 2.2; θ lies in [0°, 45°]; the base x lies on the head arc within 60 ± 17. For fixed r and S, peak height decreases as |u| grows.

**Validates: Requirements 5.1, 5.2, 5.3, 5.5**

### Property 8: The flame outline keeps changing

For any seed, tier and time t, the outer-layer frame at t and at t + 500 ms differs in at least one tongue transform, and the cycle values (u, r) of a tongue differ between consecutive cycles for at least one tongue of the layer.

**Validates: Requirements 5.1, 5.6**

### Property 9: Pulse, surge, sway, blink and float stay in range

For any seed, tier and t: the body scale lies in [0.92, 1.08]; the period lies in [2.5, 3.5] s; the surge S is non-decreasing in pulse(t), so it is highest at the pulse peak; sway = 3·pulse(t); the blink interval lies in [3000, 6000] ms with eyes closed exactly 150 ms per interval; float amplitude lies in [2, 4] px and float duration in [3, 5] s.

**Validates: Requirements 2.7, 4.4, 5.9, 5.10**

### Property 10: Chains wrap inside the body and keep the face visible

For every link of every front band, `insideBody(link)` holds with the link's full extent, and y > 66 (below the head top). No link touches the eye or mouth boxes of any Expression. The two chin bands cross below the mouth, the two forehead bands cross above the eyes, and each left-born approach segment crosses each right-born one below the body.

**Validates: Requirements 7.8, 7.9, 7.10**

### Property 11: The easter egg follows its machine

For any sequence of `tap`, `phaseDone` and `idleTimeout` events, `eggReducer` keeps count in 0..3. A `tap` in burst, merge or angry leaves the state unchanged. The third counted tap always leads to burst → merge → angry → idle with count 0. Any `idleTimeout` in an idle or reaction state resets count to 0.

**Validates: Requirements 8.2, 8.3, 8.4, 8.5, 8.6**

## Error Handling

- An invalid `now` makes `deriveGhosts` return `[]`. The scene shows "Graveyard, no ghosts", and live entries leave with a fade.
- A Ghost whose task cannot be found is skipped. A task that becomes haunted again during its fade replaces the leaving entry in the same slot, and its timer is cleared.
- Missing browser APIs fall back: no `matchMedia` means not reduced; no `requestAnimationFrame` gives a still frame; no `IntersectionObserver` means visible; no `ResizeObserver` means 328 px. Preview `t` that is not finite means live time.
- The loop wraps each subscriber in try/catch and drops one that throws, so one broken figure cannot stop the others. All timers and subscriptions are cleared on unmount.

## Testing Strategy

PBT applies to the pure modules. Use fast-check (installed), with `numRuns ≥ 100` per property and one test per property. Each test carries a tag comment `// Feature: graveyard-ghosts, Property n: <title>`. Arbitraries come from `src/domain/test-arbitraries.ts`, plus local ones for widths, seeds and event lists.

| File | Content |
|---|---|
| `ghost-model.property.test.ts` | Properties 1 to 6 |
| `ghost-model.test.ts` | TIERS values and default faces (3.3, 4.2), `exitKind` cases, `sceneLabel` 0/1/2, the 328 px slot table, `sceneHeight` 240 px with 6 ghosts and 300 px with 7 at 328 px, Wraith/Wisp height ratio ≈ 1.7 |
| `flame-model.property.test.ts` | Properties 7 to 9 |
| `figure-geometry.property.test.ts`, `figure-geometry.test.ts` | Property 10; joints collinear, only the tail tip is a corner (3.1) |
| `easter-egg.property.test.ts`, `easter-egg.test.ts` | Property 11; one example per transition row |
| `GraveyardScene.test.ts` | Component tests (11.3) through `mount` and `memoryStorage` with App, like `App.test.ts`: (1) ghost count follows a demo time advance; (2) Ghost_Names and tab order; (3) complete keeps a Leaving_Ghost and removes it after 4.5 s (fake timers); (4) delete fades with no dissolve; (5) 13 ghosts: busy class, no loop subscribers; (6) reduced motion via a `matchMedia` stub: still frame, 300 ms exit; (7) three taps: AppState and save count unchanged, card highlighted, then cleared after 1.2 s; (8) a haunted card has an aria-hidden Card_Ghost, and two figures have disjoint ids |
| `ui-scan.test.ts` | Updated rules (section "Changes to existing files") |

UI rendering is checked by screenshots, not PBT. Start `npm run dev` in the background, then for each shot run `msedge --headless=new --disable-gpu --hide-scrollbars --window-size=<w>,<h> --force-device-scale-factor=2 --screenshot=<file> "http://localhost:5173/ghost-preview.html?view=<v>&t=<ms>"`. Files go to `%TEMP%\gt07-shots`:

`01-wisp`, `02-phantom`, `03-wraith` (360 × 400, t 1700); `04-trio` (1100 × 700, matches `ref-trio.png`); `05-main-360` (360 × 800, matches the phone in `ref-full.png`); `06-busy13`; `07-dissolve-wisp-t800`; `08-dissolve-phantom-t1200`; `09-wraith-t900` (chains shooting); `10-wraith-t1500` (wrapped, panic); `11-wraith-t2900` (sinking); `12-egg-burst`; `13-main-reduced` (`rm=1`); `14-scene6` (6 ghosts, 240 px scene) and `15-scene7` (7 ghosts, 300 px scene), both 360 × 400. A `compare.html` in the same folder (outside the repository) shows each shot beside `ref-trio.png` or `ref-full.png`.

## Delivery

1. `npm test`, `npm run build`, `npm run lint`, with output shown. Then `npm run dev` in the background: HTTP 200 for `/` and `/ghost-preview.html`, a headless Edge render of `/`, then stop the process.
2. Checks: `dist/` has no `ghost-preview.html` and no marker text. `git grep -n "design/" -- src` is empty. `git status` shows nothing staged from `design/`.
3. One local commit "GT-07: add graveyard scene, ghosts and dissolves", staged by name. Files: `src/App.tsx`, `src/index.css`, `src/preview.tsx`, `ghost-preview.html`; in `src/ui/`: `TaskCard.tsx`, `TaskList.tsx`, `classes.ts`, `ui-scan.test.ts`, `ghost-model.ts`, `flame-model.ts`, `figure-geometry.ts`, `easter-egg.ts`, `flame-loop.ts`, `motion.ts`, `SceneBackdrop.tsx`, `GraveyardScene.tsx`, `SceneGhost.tsx`, `GhostFigure.tsx`, `HeadFlame.tsx`, `GhostFace.tsx`, `GhostDissolve.tsx`, `CardGhost.tsx` and the test files above; `.gitignore`, `docs/visual-design.md`, `.kiro/specs/task-list/tasks.md`, `.kiro/specs/task-list/tasks.meta.json`, and `.kiro/specs/graveyard-ghosts/` (`.config.kiro`, `requirements.md`, `design.md`, `tasks.md`, `tasks.meta.json`). No push.

## Decisions

- D14 to D20: stated with their reasons where they apply above (scene props, rAF driver, animation clock, pulse amplitude, slot grid and scene height, busy layout, tier crossfade).
- D21: ghosts present at load fade in (reason: a calm entrance; no special case).
- D22: Card_Ghost at the right of the header row, Edit and Delete pills full width below; heights 32/36/40 by tier (reason: 6.3 at 360 px).
- D23: ghost CSS in `src/index.css` (reason: ui-scan rejects CSS imports in `src/ui/`).
- D24: preview entry `src/preview.tsx` beside `main.tsx` (reason: needs `react-dom/client`).
- D25: a tap during a reaction counts at once; in reduced mode tap 3 shows the angry face only (reason: responsive taps; 9.5).
- D26: chain approach and band coordinates as listed (reason: 7.8 to 7.10 checked by Property 10).
- D28: a Leaving_Ghost keeps its slot until removed (reason: no ghost jumps into a dissolving one).
- D29: chain colours #D8D0F0 / #8E84B8 (reason: "light lavender grey" has no token).
- D30: scene height 240 px for one row of slots, 300 px for two rows or Busy_Mode at 360 px, with a 400 ms height transition (reason: stated in section "Scene").
- D31 (replaces D27, withdrawn): open Task_Cards get the round check circle of `docs/visual-design.md` §10 in place of the Complete pill, with the same accessible name, action and focus behaviour; Edit and Delete stay pills (reason: matches the approved main screen; the completion behaviour approved in GT-06 does not change).

## Implementation deviations (recorded after execution)

All tasks are implemented. Each entry records where the code departs from the sections above. Those sections stay as approved; where the two differ, the entry describes the shipped code. D32 to D35 and D37 are the numbers used in source comments. Source comments call D53 to D57 "task 11.1 note E1" to "E5", and D58 to D65 "task 11.2 note M1" to "M8".

### Geometry and flame (tasks 3 to 6)

- D38: the body outline is a reworked teardrop: head top at y 64 (was 66), widest (x 30 to 90) at eye level, narrowing into one pointed tail tip at (42 + s, 146) to the lower left; `TAIL_UNITS` (head centre to tail tip) is 50. Reason: fuller sides and round shoulders that run smoothly into the flame base, with the tail tip still the only corner; the width stays 60 units because Property 3 needs the neighbours' eyes clear at the 328 px column pitch.
- D39: hands at (32.5, 116) rotated −35° and (85.5, 116) rotated +35°, centred just inside the body edge so each oval overlaps the outline. Reason: the hands stay attached to the D38 outline, whose edges at y 116 are x 31.1 and 86.6, so they are not mirror images.
- D40: flame retuned at the static and living-flame checkpoints. H = 34·h·(0.75 + 0.25r)·(1 − 0.7u²)·S, with S read once per cycle at its middle; y = y0 − H·a^0.6; w = 4.4·(1 − a)^0.5·(1 − 0.3|u|); ℓ = w·(2.6 + 1.8a). The bed is a dome at (60, 79) with rx 22 and ry 20·S. A tip splits off at age 0.45, climbs 0.32·H·√f and goes out at f = 0.5 while its tongue shrinks back to ℓ = 2.3w. Gooey filter: blur stdDeviation 2, alpha row 18 −7. The ellipses are drawn white through the filter into a mask that cuts the flame out of a gradient-filled rectangle. Flame tips stay within 92 units above the head centre (Property 3: back-row faces and the scene top), so the Wraith flame is about 0.46 × body height instead of the 0.8 target and the visible Wraith/Wisp ratio is about 1.65 instead of 1.74; the D17 tier factors 1.25 / 0.72 are unchanged. Reason: long, narrow licks instead of round bubbles; one S per cycle keeps every tongue rising (Property 7); a split tip must clear the merge distance before it goes out; a `userSpaceOnUse` gradient painted on the ellipses would follow each ellipse's own transform.
- D41: the orbit arc is drawn twice with the same moving dash, clipped to its far half behind the body layers and its near half in front of the face. Reason: the dash passes behind the ghost instead of across its face.
- D42: the float amplitude is a fixed 3 px for every ghost (6 px travel); duration and phase stay seeded. Reason: Property 3 and the egg fit (D53) are computed for ±3 px.
- D43: forehead chain bands L2 (37, 86) → (73, 74) and R2 (83, 86) → (47, 74), in place of (33, 88) → (80, 76) and (87, 88) → (40, 76); they cross near (60, 80), above the eyes. Reason: every link, with its full extent, stays inside the D38 outline (Property 10).

### Scene (checkpoint 8)

- D32: the layout grid (`SlotMode`: the 2 × 6 grid or the Busy_Mode grid) is a separate value from the motion mode (`SceneMode`); `slotLayout` picks the busy grid above 12 entries, Leaving_Ghosts included. Reason: the slots from `reconcile` and the drawn positions follow the same entry count in every motion mode.
- D33: the backdrop's root SVG has no viewBox and fills the scene box. The sky is a gradient rectangle over the whole box; the moon and stars sit in a nested 400 × 300 viewport anchored to the top (`xMidYMin slice`), the hills and tombstones in one anchored to the bottom (`xMidYMax slice`). Reason: one bottom-anchored viewBox cuts 79 units off the top of the wide one-row scene (544 × 300 px) and crops the moon.
- D34: each Scene_Ghost box is kept 4 px (`RING_ROOM_PX`) inside the scene's left and right edges. Reason: the scene's rounded overflow clip would otherwise cut the focus ring (2 px offset plus 2 px width).
- D35: tombstones at x 50, 167 and 290 with bases at y 256, 260 and 268, in place of x 70, 214 and 330. Reason: the old positions sat directly behind the Phantom and Wraith slots, so the three-ghost main screen showed only one tombstone.

### Task cards (task 9.1)

- D44: the Card_Ghost box (32 / 36 / 40 px tall by tier) spans the figure from the highest flame tip to the tail tip (`FLAME_TOP_UNITS + TAIL_UNITS`), like a Scene_Ghost button, so a Wisp's visible body and flame take about 24 px of its 32 px box. Every box is a fixed 34 px wide (the Wraith figure's width), each tier uses one fixed seed (`seedOf('card-<tier>')`), the highlighted card uses its own class string `CARD_HIGHLIGHTED`, and the check mark also brightens on `group-focus-visible`. Reason: the same proportions as in the scene; the text columns of all overdue cards end at the same x; the card shows a tier icon, not one task's frame; two shadow utilities in one class list would compete by CSS order; keyboard focus gets the same hint as hover.

### Leaving ghosts and dissolves (tasks 9.2, 9.3, checkpoint 10)

- D36: the dissolve lengths (`DISSOLVE_MS`), face-change steps (`DISSOLVE_STEPS`), `exitDurationMs`, `dissolveExpression` and `dissolveStepAt` live in `ghost-model.ts`. Reason: they are pure and unit-tested there, and exporting functions from a `.tsx` component file triggers oxlint `react/only-export-components`.
- D37 (changes D20): during a tier change the box takes the new size at once; for 400 ms the old and new figures crossfade while each scales about the head centre, the old one towards the new size and the new one from the old size. Reason: the figures are placed from the box, so a box in a width transition pulled their heads off the slot.
- D45: the float runs on an outer slot box that stays the same element when a ghost starts leaving; the live button or the inert leaving div sits inside it. Reason: the float does not restart, so the ghost does not jump when its exit begins.
- D46: `--gt-lift` is the distance from the figure frame's bottom to the scene top (design: slot y plus figure height). Reason: the Wisp flies up by exactly this distance to leave the scene, and the Phantom beam reaches up by it to the scene top.
- D47: the Phantom halo mounts with the calm face at 0.4 s and fades in from 0.5 to 0.8 s. `--gt-step` adds the face-change time to its delay in a frozen frame (0 in live time). Reason: an element that mounts mid-dissolve starts its animation at mount, and frozen preview frames must match live playback.
- D48: the Phantom beam is a wrapper with `blur(1px)` and a gold drop-shadow that opens and closes, around a shaft with alpha 0.9 to 0.8 that is brightest in the middle and dimmer at the sides. It starts 12 px above the scene top, a gold pool of light lies at its foot, and the 8 sparkles get a thin #FF8A2B rim (0.8 units, under the fill). Reason: low-alpha cream and gold read as grey on the dark sky; 12 px covers the float, blur and glow, so no gap shows at the top edge; gold sparkles had too little contrast on the beam.
- D49: the Wraith crack sits at overlay y 151 (design 170), and the four chain births move to y 151; the approach ends and the chin bands are unchanged (forehead bands: D43). Reason: y 170 lies below the scene bottom for a front-row Wraith (near y 158), so the crack was never seen; y 151 is 5 units below the tail tip, and Property 10 still holds.
- D50: the front chain bands are drawn inside the figure's pulsing core group, over the body layers and under the face. Reason: the bands pulse with the body and stay inside its outline, and brows, blush and sweat drops paint over the chain ends.
- D51: the slot box holds its float where it is (`gt-float-hold`) during the Wraith dissolve. Reason: the crack in the ground must not bob.
- D52: Wraith timing: the chains launch from 0.45 s, 0.1 s apart, and each grows over 0.35 s, its links scaling in one by one with no overshoot, so all are wrapped at 1.1 s. From 2.5 to 3.4 s the ghost sinks 160 units (the whole frame, design 60) while narrowing to 0.7 width, and it fades out from 3.24 to 3.4 s. Reason: a 60-unit sink left the head and flame above the crack line; no overshoot keeps links within the size Property 10 checks.

### Easter egg (task 11.1)

- D53 (note E1): each reaction scales about an origin chosen by the "Easter egg fit" helpers in `ghost-model.ts`, so the figure and the anger mark stay inside the scene clip, with a 2 px margin at the 1.2 pop peak (0 px for the jelly squash). Mirroring the anger mark (breaks 4.2) and clamping the scale (breaks 8.4) were rejected. Reason: a ghost in an edge column already reaches the scene side at rest.
- D54 (note E2): the huff wobble first steps an edge-column ghost inward by `--gt-egg-dx` (2 px margin). Reason: the steam puffs and the 7° tilt would leave the scene.
- D55 (note E3): the egg animations use their own delay variable `--gt-egg-t`, which only the Preview_Page sets. Reason: a reaction starts when its class is set, not on the figure's animation clock.
- D56 (note E4): z-index does not change during the egg. Reason: Requirement 2.6 keeps holding.
- D57 (note E5): the blob ring has a radius of 40 px with blob radii 4.8 / 5.4 / 6 px by tier; the angry ghost pops to 1.2 within 140 ms, holds 1.15 and shrinks back over the last 200 ms of its 2 s. Reason: the blobs follow the tier size, and the size change starts and ends without a jump.

### Modes (task 11.2)

- D58 (note M1): above 12 entries the busy grid at 0.7 size is used under Reduced_Motion too (D32); reduced wins over busy only for motion. Reason: 13 or more full-size ghosts do not fit the 12-slot grid in any mode.
- D59 (note M2): Busy_Mode's "no Aura" removes the stars, sparks and orbit arc but keeps the glow spot and the blurred halo. Reason: Requirement 3.4 makes the glow part of the body.
- D60 (note M3): in the busy grid the blob ring is 28 px (0.7 × 40) and the blobs shrink by the same factor. Reason: the ring follows the ghost's size.
- D61 (note M4): under Reduced_Motion taps 1 and 2 show the oh and huff faces for 0.85 s without motion, and tap 3 skips the burst and merge and shows the angry face for 2 s at normal size. Reason: Requirement 9.5 (D25).
- D62 (note M5): under Reduced_Motion every exit, dissolves included, is a 300 ms fade of the still figure with its tier's default face. Reason: Requirement 9.6.
- D63 (note M6): when Reduced_Motion turns on or off during an exit, the exit and its removal timer restart from the beginning in the new mode. Reason: the two modes have different exit lengths.
- D64 (note M7): a figure that switches from live to still remounts. Reason: attributes written by the frame loop, such as the mid-blink eye squash, would otherwise stay.
- D65 (note M8): Busy_Mode keeps the 600 ms appear and the 400 ms tier crossfade. Reason: they are one-off transitions that show a change, not looping motion.

### Scan (task 11.3)

- D66: an extra ui-scan rule fails when any `.ts` or `.tsx` file in `src/ui/` (tests included; `ui-scan.test.ts` builds the text from parts and is not scanned) or `src/App.tsx` contains the text `design/`, with a detector self-check. Reason: Requirement 11.6.

- D67: the head and flame read as one shape. Each Body_Layer is one painted shape: its mask holds the layer's body path, filled white without the gooey filter so the outline stays smooth, and the layer's tongues and bed through the gooey filter; one rectangle painted with one `userSpaceOnUse` gradient for body and flame is cut out by that mask, so no join lies inside a layer and the edge between two layers above the eyes is the flame outline. `TIERS[tier].paint.outer` and `.middle` hold the gradients from the tail tip (y 145) to the flame top (y 24): Phantom and Wraith keep the old body stops (main[0], main[1] at y 105.5, main[2] at y 66; inner[0] to inner[1] at y 66), the outer flame stays main[2] (dark violet tips on the Wraith) and the middle flame turns back to inner[0] at the tips; the Wisp keeps its D68 diagonal body colours through a stop at the body's last offset and turns back to teal (#6FE8E0) and pale mint (#E2FFE9) in the flame. The inner layer is plain white. The middle layer's bed is wider (`layerBedFrame`, rx 26 instead of 22) so its flame covers its dome down to the brow line; drawn at 0.8 scale it stays inside the outer bed, so the flame envelope and Property 3 are unchanged. The round-1 downward flame fade is removed. Reason: developer feedback 2026-11-18.
- D68: the Wisp body gradients run diagonally across the body box, mint at the lower left and blue only as a small accent at the upper right. Outer (`TIERS.wisp.paint.outer`): (30,146) to (110,50), stops #B6FFD0 at 0, #6FE8E0 at 0.62, #64D8E4 at 0.7, #6FE8E0 at 0.85 (the body reaches about 0.7, so the blue-ish #3C9CF2 end only tints the upper-right shoulder through #64D8E4 and the flame turns back to teal). Middle (`paint.middle`): (30,146) to (150,0), stops #E2FFE9 at 0, #BBEFF3 at 0.47, #E2FFE9 at 0.6. `main` and `inner` keep the steering colours. Phantom and Wraith keep the vertical gradient. Reason: developer feedback 2026-11-18.

## Notes for review

- D30: when the 7th ghost appears the scene grows by 60 px and the Task_List moves down with it; check `14-scene6` and `15-scene7`.
- D18, eye clearance with 12 Wraiths at 328 px: the column pitch is 50.4 px. At rest a neighbour's body edge is 32.0 px from its centre and the next Wraith's outer eye edge 17.2 px from its own, a gap of 1.2 px. The ±8% pulse scales body and face about (58, 118); when two neighbours peak together the edge reaches 34.7 px and the eye 18.4 px, so the translucent body edge covers about 2.7 px of the eye for a moment. The two-row 300 px grid does not change the horizontal pitch, so this stays. Property 3 checks the rest pose with float. Say if you want the pulse capped at 0.96 to 1.04 while two rows are shown (needs a change to 5.9).
- D31: please check the check circle on `05-main-360`.
- D17, D29 and the Wraith tone: please check shots 09 to 11.
- D15: flames run at 30 fps. Say if the frame rate looks choppy on your phone.
- D40 and D17: the visible Wraith/Wisp flame ratio is about 1.65, against "1.7 times" in Requirement 5.8, and the Wraith flame is about 0.46 × body height (target 0.8); Property 3 caps both. Check shots 01 to 04.
- D35: tombstone positions; check `05-main-360`, `14-scene6` and `15-scene7`.
- D37 changes D20: the box takes the new size at once and only the figures crossfade.
- D49 and D52: the Wraith crack at y 151 and the 160-unit sink; check shots 09 to 11.
- D48: Phantom beam brightness and the orange sparkle rim; check `08-dissolve-phantom-t1200`.
- D44: a Wisp Card_Ghost shows about 24 px of body and flame in its 32 px box.
- D66: the extra ui-scan rule against the text `design/`.
- D67: one masked shape per layer; check on the new `01-wisp`, `02-phantom` and `03-wraith` shots that no dome-shaped edge crosses the head above the eyes. The flame-shaped edge between the dark outer flame and the lighter middle flame stays visible by design (dark tips, lighter inner layers).
- D68: mint Wisp; check that the Wisp reads mint with only a small blue-teal accent at the upper right (outer stop #64D8E4 at 0.7) and the Phantom blue-lavender on 4-trio.
- D53: in the rightmost column the Wraith anger mark sits 1.27 to 7.2 px inside the scene edge (measured).
