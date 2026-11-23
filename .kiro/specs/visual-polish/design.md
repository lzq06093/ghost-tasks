# Design Document: Visual Polish (GT-10)

## Overview

GT-10 changes only `src/ui/`, `src/App.tsx`, `src/main.tsx`, `src/preview.tsx`, `src/index.css`, `index.html`, `public/`, the README and the two Font_Packages (D1). It isolates the scene's stacking, anchors the sky to the right so the moon stays inside taller scenes, ships Fredoka and Nunito, adds press feedback and a dialog fade, sets the page identity, draws the Fog with its Fog_Hint, and, as Should have items, moves the empty state into the scene and lightens the Phantom and Wraith flames.

Facts read from the code that shape the design:

- Each Scene_Ghost box carries `zIndex: position.z`, which is `round(y)` (about 170 to 174 in the one-row scene). The scene root (`relative mt-4 w-full overflow-hidden rounded-3xl …`) creates no stacking context, so these z-indexes compete with the Demo_Panel's `z-50` and with the fixed Add_Button, which has no z-index (D2).
- `App.tsx` gives its root `font-sans`; Tailwind's preflight sets the `html` font from `--font-sans` and makes buttons and inputs inherit. The only weight classes in `src/` are `font-semibold` (600) and `font-bold` (700); everything else is 400.
- The Pumpkin_Buttons use three class strings: `PILL` and `ADD_BUTTON` in `src/ui/classes.ts`, and `BUTTON_CLASS` in `src/ui/DemoTimeControl.tsx`. `ADD_BUTTON` centres itself with `-translate-x-1/2`, which Tailwind v4 writes as the CSS `translate` property.
- Both dialogs use `Modal.tsx`: a native `<dialog>` with the `DIALOG` class, whose `backdrop:bg-[#171230]/80` styles `::backdrop`.
- `SceneBackdrop.tsx` is one aria-hidden SVG: the sky rect, a top-anchored 400 × 300 viewport (moon, stars; `preserveAspectRatio="xMidYMin slice"`), a bottom-anchored 400 × 300 viewport (hills, tombstones; `xMidYMax slice`) and the GT-08 dim rect as the last child. The moon is `MOON = { cx: 338, cy: 58, r: 24, glowR: 46 }`; its circles carry no `data-part`.
- `GraveyardScene` is presentational: App passes `ghosts`, `tasks`, `now` and `soulEnergy`, and the Preview_Page renders it without a provider (GT-07 D14).
- The GT-06 empty texts live in `TaskList.tsx`. The only tests that read them are two cases in `src/App.test.ts`, and both read `root.textContent`, so they pass wherever inside App the texts sit.
- `verticalPaint` in `src/ui/ghost-model.ts` paints the Phantom and Wraith outer layer from y 145 to y 24 with main[0] at y 145, main[1] at y 105.5 and main[2] at y 66; every y above 66 is main[2].
- `@fontsource-variable/fredoka` 5.3.0 declares the family `Fredoka Variable` (weights 300 to 700) and `@fontsource-variable/nunito` 5.3.0 the family `Nunito Variable` (200 to 1000). Each package's default export is `index.css` with `url(./files/…woff2)` sources, and each exports `./LICENSE` ([fredoka index.css](https://cdn.jsdelivr.net/npm/@fontsource-variable/fredoka@5.3.0/index.css), [nunito package.json](https://cdn.jsdelivr.net/npm/@fontsource-variable/nunito@5.3.0/package.json)).
- Tests already read raw file text through `import.meta.glob(…, { query: '?raw' })` (`src/ui/ui-scan.test.ts`), so no file-system API is needed.

## Architecture

```mermaid
flowchart TD
  ctx["State_Context (useAppState)"] -->|"ghosts, state.tasks, state.history, now, soulEnergy"| app["App.tsx"]
  app -->|"props, plus history (new)"| scene["GraveyardScene.tsx, root class isolate"]
  scene -->|"tasks, now, ghosts.length, history"| fog["fog-level.ts (pure)"]
  scene -->|"tasks.length, history.length"| fr["first-run.ts (pure, Requirement 6)"]
  scene -->|"brightness, fogLevel"| bd["SceneBackdrop.tsx: sky, hills, Fog, dim rect"]
  scene --> hint["Fog_Hint paragraph"]
  scene --> empty["EmptyState.tsx (Requirement 6)"]
  scene --> ghosts["SceneGhost boxes, z-index ordered inside the scene"]
  entry["main.tsx and preview.tsx"] -->|"side-effect imports"| fonts["Font_Packages"]
  css["index.css: font tokens, dialog fade, fog drift, scroll padding"]
```

Delivery groups (D19). Group A holds Requirements 1 to 5, 8 and their checks and ends in a checkpoint. After the group A checkpoint passes, the delivery stops and reports to the developer before it starts group B or C. The report contains:

- the checkpoint's command outputs: `npm test`, `npm run build`, `npm run lint`, and `npm run dev` answering HTTP 200 at its root URL;
- the Check_Script results for group A: `stack` before and after the fix of Requirement 1 (stacking and sky crop), `fonts`, `press`, `press -Reduced`, `fog` and `focus`, each with what it printed and its exit code;
- the GT09_Script re-run: `tab`, `motion`, `motion -Full` and `boxes`, each with its output and exit code;
- the `dist` search of 9.8 to 9.10: the "http" hit table with a class per hit, the font `url()` list and the licence hashes;
- the files changed so far, from `git status --short`, and the `package.json` diff.

The developer then decides whether the delivery continues with group B (Requirement 6) and group C (Requirement 7), each in its own task, or cuts one or both under 9.15. Nothing is committed at the stop. The one GT-10 commit comes after the developer's decision, once the remaining groups are done (or the 9.15 clean-up has removed what was cut) and every remaining check passes. The table marks the files and edits that belong to B or C only, so criterion 9.15 can remove them cleanly.

Decision at the stop: the developer cut Requirement 7 (group C) on 2026-11-22 at the 5.3 stop under 9.15. No group C code was written; its rows below stay for the record, and criterion 9.12 does not count Requirement 7 as a rule (9.15).

| File | Req | Change |
|---|---|---|
| `src/ui/GraveyardScene.tsx` | 1, 5 | Root class gains `isolate`. New optional prop `history: readonly DayRecord[]` (default `[]`, D27). Derives the Fog_Level and the Fog_Hint, passes `fogLevel` to `SceneBackdrop`, renders the Fog_Hint after the backdrop and before the ghosts. |
| `src/ui/SceneBackdrop.tsx` | 1, 5 | Sky viewport `preserveAspectRatio` from `xMidYMin slice` to `xMaxYMin slice`, the hills viewport unchanged, and the header comment updated to match; `data-part="moon"` on the moon disc and `data-part="moon-glow"` on its glow circle (D40). New optional prop `fogLevel: FogLevel` (default 0); the fog gradient in `<defs>`; the Fog group after the front hill, before the dim rect. |
| `src/ui/fog-level.ts` | 5 | New, pure: Fog_Level, opacity table, Fog_Hint text and rule. |
| `src/App.tsx` | 5 | Passes `history={state.history}` to `GraveyardScene`. |
| `src/ui/classes.ts` | 3 | New `PRESS`; `PILL` and `ADD_BUTTON` append it; `DIALOG` gains `gt-dialog`. |
| `src/ui/DemoTimeControl.tsx` | 3 | `BUTTON_CLASS` appends `PRESS`, imported from `./classes.ts`. |
| `src/index.css` | 2, 3, 5, 8 | `@theme` font tokens; base rules for `h1, h2` and for `html` scroll padding; dialog fade; fog drift keyframes; the fog selectors join the busy, reduced and `prefers-reduced-motion` rules. |
| `src/main.tsx`, `src/preview.tsx` | 2 | `import '@fontsource-variable/fredoka'` and `import '@fontsource-variable/nunito'` before `./index.css` (D22). |
| `index.html` | 4 | Title `Ghost Tasks`; `<meta name="theme-color" content="#171230" />`. |
| `public/favicon.svg` | 4 | Replaced by the Wisp icon (D36). |
| `public/licenses/fredoka-OFL.txt`, `public/licenses/nunito-OFL.txt` | 2 | New, unchanged copies of each package's `LICENSE` (D4). |
| `.gitattributes` | 2, 9.10 | New, one line `public/licenses/*.txt -text`, so the licence copies keep LF line endings and their hashes on any checkout (D4). |
| `README.md` | 2 | New "Fonts" section. |
| `package.json`, `package-lock.json` | 2 | Written by the install command. |
| `src/ui/ui-scan.test.ts` | 9.1 | `./fog-level.ts` in `PURE_MODULES` and `KNOWN_PRODUCTION_MODULES`. |
| `src/ui/fog-level.test.ts`, `src/ui/fog-level.property.test.ts` | 5, 9.2 | New. |
| `src/ui/scene-polish.test.ts` | 1, 5, 9.4 | New component tests (D34), including the sky and hills viewport anchors (1.5). |
| `src/page-identity.test.ts` | 4, 9.3 | New unit tests for `index.html` and the favicon (D35). |
| **Group B, Requirement 6 only** | | |
| `src/ui/first-run.ts` | 6 | New, pure, no imports. |
| `src/ui/EmptyState.tsx` | 6 | New. |
| `src/ui/first-run.property.test.ts`, `src/ui/EmptyState.test.ts` | 6, 9.2, 9.4 | New. |
| `src/ui/GraveyardScene.tsx` | 6 | Three edits, each with a comment naming Requirement 6: the imports of `first-run.ts` and `EmptyState.tsx`, the empty-scene height, and the `<EmptyState>` line. |
| `src/ui/TaskList.tsx` | 6 | Removes the `tasks.length === 0` block; the header comment no longer mentions the empty texts. |
| `src/ui/ui-scan.test.ts` | 6 | `./first-run.ts` in both lists, `./EmptyState.tsx` in `KNOWN_PRODUCTION_MODULES`. |
| **Group C, Requirement 7 only** | | |
| `src/ui/ghost-model.ts` | 7 | `FLAME_TIP_Y`, the two flame mid colours, and new outer stops in `verticalPaint`. |
| `src/ui/outer-paint.test.ts` | 7, 9.3 | New. |

No file in `src/domain/`, `src/storage/` or `src/state/` changes, and `%TEMP%\gt09-check.ps1` stays as it is (D16).

## Components and Interfaces

### Requirement 1: scene stacking

The scene root's class string becomes:

```tsx
className={`relative isolate mt-4 w-full overflow-hidden rounded-3xl gt-mode-${mode}${heightMotion}${frozen ? ' gt-frozen' : ''}`}
```

Tailwind's `isolate` is `isolation: isolate`. The root then forms its own stacking context with `z-index: auto`, so the page paints it in document order among positioned elements: below the Demo_Panel (`z-50`) and below the Add_Button, which comes later in the DOM. Inside the scene, the Scene_Ghost z-indexes still order the ghosts among themselves and above the Backdrop, the Fog_Hint and the Empty_State, which have `z-index: auto`.

#### Sky crop (1.5, D40)

One attribute changes in `SceneBackdrop.tsx`, on the top-anchored sky viewport; the bottom-anchored hills viewport keeps `xMidYMax slice`:

```tsx
<svg width="100%" height="100%" viewBox="0 0 400 300" preserveAspectRatio="xMaxYMin slice">
  {/* stars unchanged */}
  <circle data-part="moon-glow" cx={MOON.cx} cy={MOON.cy} r={MOON.glowR} fill={`url(#${moonGlowId})`} />
  <circle data-part="moon" cx={MOON.cx} cy={MOON.cy} r={MOON.r} fill="#FFF6E6" />
  {/* craters unchanged */}
</svg>
```

The two `data-part` attributes give the browser check a stable selector; the `stack` run before the fix finds both circles by the fallback lookup in "Browser checks". The check judges the moon rect in all three scenes and the glow rect in the two-row scene, where the table below gives 348.0 px before the fix and 312.0 px after it against the 328 px scene. The header comment's D33 paragraph names `xMaxYMin slice` for the sky viewport.

With `slice`, the scale is s = max(W / 400, H / 300). When W / 400 ≥ H / 300 the 400-unit width fits exactly and nothing is cropped sideways, so the x anchor has no effect. Otherwise the content is 400·s wide and 400·s − W px are cropped: half on each side with `xMid`, all on the left with `xMax`. A viewBox x `u` lands at scene x `u·s − offset`, where the offset is (400·s − W) / 2 before and 400·s − W after. The moon disc spans u 314 to 362 and its glow u 292 to 384.

| Scene box (W × H, px) | s | Sideways crop, px | Moon disc x, before → after | Moon right edge, before → after | Glow right edge, before → after |
|---|---|---|---|---|---|
| 328 × 240 (one-row at 360 px viewport) | 0.82 | 0 | 257.5 to 296.8, unchanged | 296.8 → 296.8 | 314.9 → 314.9 |
| 479 × 240 (widest one-row under 480 px) | 1.1975 | 0 | 376.0 to 433.5, unchanged | 433.5 → 433.5 | 459.8 → 459.8 |
| 544 × 300 (widest one-row scene) | 1.36 | 0 | 427.0 to 492.3, unchanged | 492.3 → 492.3 | 522.2 → 522.2 |
| 328 × 300 (two-row) | 1.0 | 72 | 278.0 to 326.0 → 242.0 to 290.0 | 326.0 → 290.0 | 348.0 → 312.0 |
| 328 × 320 (empty scene with Requirement 6) | 1.0667 | 98.7 | 285.6 to 336.8 → 236.3 to 287.5 | 336.8 → 287.5 | 360.3 → 310.9 |

The one-row heights are 240 px below 480 px width (no sideways crop from W ≥ 320) and 300 px from 480 px (no sideways crop from W ≥ 400), so every one-row scene from 328 to 544 px wide is unchanged. The only other cropped case is the wide two-row scene from 480 to 495 px wide (H 372, s 1.24): at 480 × 372 the moon's right edge moves from 440.9 to 432.9 and the glow's from 468.2 to 460.2, inside the 480 px scene both times. The vertical position does not depend on the x anchor, so every moon y in this design (the Fog_Hint table, the Requirement 6 arithmetic) stays as it is.

Stars and craters move with the moon. Before D40 all 11 stars lie inside the two-row and the empty scene. After it, the stars at u 48 and 62 land at x −24 and −10 in the two-row scene, and in the 328 × 320 empty scene the stars at u 48 and 62 land at x −47.5 and −32.5 while the star at u 92 is centred at x −0.5, so less than half a pixel of it shows; the other stars stay inside. The stars carry no information (GT-07), so nothing is lost.

### Requirement 2: fonts

Install, in the font task: `npm install --save-exact @fontsource-variable/fredoka@5.3.0 @fontsource-variable/nunito@5.3.0`. This writes both to `dependencies` as `"5.3.0"`.

Imports, first lines after the React imports in both `src/main.tsx` and `src/preview.tsx` (D22):

```ts
import '@fontsource-variable/fredoka'
import '@fontsource-variable/nunito'
import './index.css'
```

Vite resolves each specifier to the package's `index.css`, copies the `.woff2` files into `dist/assets/` with a hash and rewrites each `url()` to `/assets/<name>-<hash>.woff2`. Those URLs have no scheme and no host (2.3), and GT-11's `base` setting prefixes them for GitHub Pages. The `unicode-range` of each `@font-face` means the browser loads only the latin files for English text.

`src/index.css`, directly after `@import "tailwindcss";` (D23):

```css
/* Fonts (GT-10 Requirement 2, D23). The @font-face rules come from the
   Fontsource packages that src/main.tsx imports. */
@theme {
  --font-sans: "Nunito Variable", ui-sans-serif, system-ui, sans-serif;
  --font-heading: "Fredoka Variable", "Nunito Variable", ui-sans-serif, system-ui, sans-serif;
}

@layer base {
  h1,
  h2 {
    @apply font-heading;
  }

  /* Tab focus scrolls each control clear of the fixed Add_Button
     (GT-10 Requirement 8, D15, D32). */
  html {
    scroll-padding-bottom: calc(6rem + env(safe-area-inset-bottom));
  }
}
```

`--font-sans` replaces Tailwind's default, so `html` (preflight), App's `font-sans`, the dialogs and the Demo_Panel all draw in Nunito; buttons and inputs inherit through preflight's `font: inherit`. The base rule gives every `h1` and `h2`, the dialog headings included, the `font-heading` utility. The weights already in use (`h1` 700, Task_List `h2` 600, dialog `h2` 700, body 400, 600, 700) lie inside both axes.

Licences (D4), done once by the font task after the install:

```powershell
New-Item -ItemType Directory -Path public/licenses
Copy-Item -LiteralPath node_modules/@fontsource-variable/fredoka/LICENSE -Destination public/licenses/fredoka-OFL.txt
Copy-Item -LiteralPath node_modules/@fontsource-variable/nunito/LICENSE -Destination public/licenses/nunito-OFL.txt
```

A root `.gitattributes` with the single line `public/licenses/*.txt -text` keeps the licence copies byte-for-byte as copied (LF line endings) on every checkout, so the SHA-256 comparison of 9.10 holds on any machine; task 8.1 creates it (added on 2026-11-22).

README, a new section after "Demo time control":

```markdown
## Fonts

Both fonts come from Google Fonts, packaged by Fontsource, and ship with the
build, so the app loads them from its own site.

| Font | Used for | Package | Licence | Licence file in the built site |
|---|---|---|---|---|
| Fredoka | headings | `@fontsource-variable/fredoka` 5.3.0 | SIL Open Font License 1.1 | `licenses/fredoka-OFL.txt` |
| Nunito | all other text | `@fontsource-variable/nunito` 5.3.0 | SIL Open Font License 1.1 | `licenses/nunito-OFL.txt` |
```

If the `fonts` mode finds that the Status_Worst_View overflows with the real fonts (2.7), the fix stays inside the two-round limit of 9.12 and changes spacing only, never the GT-08 D19 font sizes (D37): round 1 sets the Status_Row gap from `gap-3` to `gap-2` and the label row gap from `gap-2` to `gap-1.5`; round 2 also sets the Streak_Badge padding from `px-2` to `px-1.5`. If it still overflows, the delivery stops and asks.

### Requirement 3: hover, press and dialog fade

`src/ui/classes.ts` (D24):

```ts
/**
 * Hover and press feedback of every Pumpkin_Button (GT-10 Requirement 3, D6,
 * D24): #FF9C4B while hovered or pressed, and a 100 ms shrink to 0.95 while
 * pressed unless the browser asks for less motion.
 */
export const PRESS =
  'hover:bg-[#FF9C4B] active:bg-[#FF9C4B] ' +
  'motion-safe:transition-[scale] motion-safe:duration-100 motion-safe:ease-out motion-safe:active:scale-95'

export const PILL =
  'rounded-full bg-[#FF8A2B] px-4 min-h-11 text-sm font-semibold text-[#3A2028] ' + FOCUS_RING + ' ' + PRESS
// ADD_BUTTON: the same `+ ' ' + PRESS` after FOCUS_RING.
// DIALOG: 'gt-dialog m-auto w-[min(100%_-_2rem,28rem)] …' (the rest unchanged).
```

`DemoTimeControl.tsx`: `import { PRESS } from './classes.ts'` and `BUTTON_CLASS = '… focus-visible:outline-[#C9B6FF] ' + PRESS`.

- `hover:` in Tailwind v4 applies only under `(hover: hover)`, and `active:` covers touch, so every device gets the colour while pressed (D6). The text stays `#3A2028` (7.13:1 on `#FF9C4B`).
- `scale-95` sets the CSS `scale` property to 95%, which the browser applies about the element's centre (`transform-origin` 50% 50%) together with `ADD_BUTTON`'s `translate`, so the centring never changes. Every motion class sits behind `motion-safe:`, so under `prefers-reduced-motion: reduce` the computed `transform`, `scale` and `translate` stay as at rest (3.5). Only `scale` transitions; the colour switches at once.

`src/index.css`, after the energy feedback rules (D25):

```css
/* Dialog fade-in (GT-10 Requirement 3.6, D7, D25): opacity only, 200 ms, in
   every motion mode. Closing stays instant. */
.gt-dialog[open],
.gt-dialog[open]::backdrop {
  animation-name: gt-dialog-in;
  animation-duration: 200ms;
  animation-timing-function: ease-out;
  animation-fill-mode: both;
}

@keyframes gt-dialog-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
```

The GT-09 `motion` check still passes: the fade runs only while a dialog opens, which that check never does, and it animates only opacity; the press transition does not exist under reduced motion.

### Requirement 4: page identity

`index.html` head, in this order: charset, icon link (unchanged), viewport (unchanged), `<meta name="theme-color" content="#171230" />`, `<title>Ghost Tasks</title>`.

`public/favicon.svg` (D36), complete:

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="wisp-main" gradientUnits="userSpaceOnUse" x1="14" y1="58" x2="50" y2="8">
      <stop offset="0" stop-color="#B6FFD0"/>
      <stop offset="0.62" stop-color="#6FE8E0"/>
      <stop offset="1" stop-color="#3C9CF2"/>
    </linearGradient>
  </defs>
  <path id="body" fill="url(#wisp-main)" d="M17 38 C17 30 21 24 27 22 C26 17 27 13 30 10 C30 14 31 17 33 19 C33 13 36 8 41 4 C40 10 41 15 43 19 C45 17 46 14 47 12 C49 17 51 23 51 32 C51 43 45 52 35 55 C27 57 18 58 8 60 C13 56 17 51 17 45 C17 42 17 40 17 38 Z"/>
  <ellipse id="core" cx="33" cy="40" rx="10" ry="9" fill="#FFFFFF" opacity="0.4"/>
  <ellipse id="eye-left" cx="28" cy="38" rx="2.6" ry="3.6" fill="#16205C"/>
  <ellipse id="eye-right" cx="39" cy="38" rx="2.6" ry="3.6" fill="#16205C"/>
  <circle cx="27.2" cy="36.6" r="1" fill="#FFFFFF"/>
  <circle cx="38.2" cy="36.6" r="1" fill="#FFFFFF"/>
</svg>
```

One path draws the round head (centre about (34, 38), radius 17), three flame tongues on top leaning right, and the tail that curves to its tip at (8, 60) in the lower left. The diagonal gradient keeps mint at the lower left and blue at the upper right, as the Wisp does. The only `http` text is the SVG namespace.

### Requirement 5: Fog and Fog_Hint

`src/ui/fog-level.ts` (pure; imports only `../domain/index.ts`):

```ts
import { DAY_MS, parseInstant, taskStatus } from '../domain/index.ts'
import type { DayRecord, Task } from '../domain/index.ts'

export type FogLevel = 0 | 1 | 2 | 3

/** Fog opacity per Fog_Level: 0 at level 0, rising, at most 0.6 (5.2, 5.3). */
export const FOG_OPACITY: Readonly<Record<FogLevel, number>> = { 0: 0, 1: 0.25, 2: 0.42, 3: 0.6 }

/** The Fog_Hint (5.9). */
export const FOG_HINT_TEXT = 'Fog gathers when a task is due within a day.'

/** Upcoming_Task: `active` at now and due at most 24 h after now; false for an invalid now. */
export function isUpcoming(task: Task, now: string): boolean

/** min(3, number of Upcoming_Tasks); 0 when now is not a Valid_Instant (5.1, D8). */
export function fogLevel(tasks: readonly Task[], now: string): FogLevel

/**
 * The Fog_Hint_Conditions (5.10 to 5.12, D21): Fog_Level above 0, no Scene_Ghost
 * in the derived `ghosts`, and no DayRecord with newGhosts or late above 0.
 */
export function showFogHint(
  level: FogLevel,
  ghostCount: number,
  history: readonly Pick<DayRecord, 'newGhosts' | 'late'>[],
): boolean
```

`isUpcoming` parses `now` and `task.dueAt`; when either is null it returns false, otherwise `taskStatus(task, now) === 'active' && dueMs - nowMs <= DAY_MS`. A task due exactly at `now` is `active`, so it counts; one due 24 h plus 1 ms later does not. `showFogHint` returns `level > 0 && ghostCount === 0 && !history.some((r) => r.newGhosts > 0 || r.late > 0)`.

`GraveyardScene.tsx`:

```tsx
const level = fogLevel(tasks, now)
const hint = showFogHint(level, ghosts.length, history)
// …
<SceneBackdrop brightness={sceneBrightness(soulEnergy)} fogLevel={level} />
{hint && (
  <p data-part="fog-hint" className={FOG_HINT_CLASS}>
    {FOG_HINT_TEXT}
  </p>
)}
{entries.map(/* SceneGhost, unchanged */)}

const FOG_HINT_CLASS =
  'absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-2xl bg-[#2B2257] px-3 py-2 text-center text-sm text-[#EDE7FF] [overflow-wrap:anywhere]'
```

- `ghosts.length` is the State_Context's derived list that App passes, not the scene's entries, so a dissolving Leaving_Ghost does not count (No_Scene_Ghost).
- The Fog_Hint has `z-index: auto` and comes after the backdrop SVG, so it paints above the Backdrop and the dim rect, and below every Scene_Ghost (D28). It is centred vertically in the scene (5.13, D28): `top-1/2` puts its top edge at half the scene height and `-translate-y-1/2` (the CSS `translate` property) moves it up by half its own height, so its centre is the scene's centre at every scene height, also during the 400 ms height transition. No Scene_Ghost is on screen while it shows, so the middle of the scene is free. Its width is the scene width minus 12 px on each side. At 328 px the text gets 280 px; `overflow-wrap:anywhere` prevents horizontal overflow (5.15). `#EDE7FF` on `#2B2257` is 11.89:1 (5.14). It is a plain `<p>` inside the scene's `role="group"`, outside the aria-hidden SVG, with no `aria-live` (5.16).

Fog_Hint against the Fog at 360 px viewport width (5.13). The Fog group is the `<g data-part="fog">` in the bottom-anchored viewport (D26, below).

| Quantity | Value |
|---|---|
| Scene box | 328 × 240 px: `sceneHeight(328, slots, false)` in `ghost-model.ts` gives the one-row height while every slot is below 6, and No_Scene_Ghost leaves no live slot; a Fog_Level above 0 needs a task, so the 320 px empty-scene height of Requirement 6 never applies |
| Bottom viewport scale | `xMidYMax slice`: max(328 / 400, 240 / 300) = 0.82, so viewport y `v` lands at scene y 240 − (300 − v) × 0.82 and the full 400-unit width fits |
| Fog group top, viewport units | `FOG_BACK` is the higher band: its control points reach y 224 and its curve reaches y 226.4 (first segment, t ≈ 0.55); `FOG_FRONT` stays below y 248. A bounding rect lies between the control-point top and the curve top |
| Fog group top, scene px | 240 − 76 × 0.82 = 177.7 (control points) to 240 − 73.6 × 0.82 = 179.6 (curve); the arithmetic uses 177.7 |
| Fog_Hint height | 14 px text on 20 px lines plus `py-2` (8 + 8 px): 36 px for one line, 56 px for two |
| Fog_Hint lines | 280 px for text (304 px panel minus `px-3`); the 44-character text is about 290 px wide in Nunito at 14 px (estimated from its advance widths), so two lines; a third line would need the text to be nearly twice as wide |
| Fog_Hint rect, two lines | top (240 − 56) / 2 = 92, bottom 92 + 56 = 148 |
| Clearance to the Fog group | 177.7 − 148 = 29.7 px; with one line the bottom is 138 (39.7 px), with three lines 158 (19.7 px) |

The hint shows at every scene size, so the same sum was run for the others. Scenes are 328 to 544 px wide (`max-w-xl` 576 px minus `px-4`). The one-row height is 240 px below 480 px width and 300 px from 480 px; from about 338 px width the text fits on one line.

| Scene box | Bottom viewport scale | Fog group top | Fog_Hint bottom | Clearance |
|---|---|---|---|---|
| 328 × 240 (360 px viewport) | 0.82 | 177.7 | 148 (two lines) | 29.7 |
| 479 × 240 (widest one-row scene under 480) | 1.1975 | 240 − 76 × 1.1975 = 149.0 | (240 + 36) / 2 = 138 | 11.0 |
| 544 × 300 (widest scene) | 1.36 | 300 − 76 × 1.36 = 196.6 | (300 + 36) / 2 = 168 | 28.6 |
| 328 × 300 (a Leaving_Ghost in the second row, for example a deleted Backdated_Add ghost, D21) | 1.0 | 300 − 76 = 224 | (300 + 56) / 2 = 178 | 46.0 |

The smallest clearance, 11 px, is at 479 × 240 px, so centring in the whole scene fits at every size and no further change is needed. At 328 × 240 the moon disc (top viewport, scale 0.82) spans y 27.9 to 67.2 and its glow ends at y 85.3, so the Fog_Hint (from y 92) covers neither the moon nor the Fog, only sky between them.

`SceneBackdrop.tsx` (D26). New prop and drawing, inside the bottom-anchored viewport, directly after the `FRONT_HILL` path:

```tsx
export interface SceneBackdropProps {
  readonly brightness?: number
  /** Fog_Level, 0 to 3 (GT-10 Requirement 5); 0 when absent. */
  readonly fogLevel?: FogLevel
}

/** One period of a smooth wave from x 0 to 400; it starts and ends at the same y with the same slope. */
const FOG_BACK = 'M0 236 C50 224 100 224 150 232 C200 240 250 244 300 238 C340 233.2 370 243.2 400 236 L400 300 L0 300 Z'
const FOG_FRONT = 'M0 260 C50 248 100 248 150 256 C200 264 250 268 300 262 C340 257.2 370 267.2 400 260 L400 300 L0 300 Z'
const FOG_BANDS = [
  { d: FOG_BACK, durationMs: 48000, delayMs: 0 },
  { d: FOG_FRONT, durationMs: 36000, delayMs: -12000 },
] as const

// <defs>: one vertical gradient in viewport units
<linearGradient id={fogId} gradientUnits="userSpaceOnUse" x1={0} y1={214} x2={0} y2={300}>
  <stop offset={0} stopColor="#C9B6FF" stopOpacity={0} />
  <stop offset={0.45} stopColor="#C9B6FF" stopOpacity={0.75} />
  <stop offset={1} stopColor="#C9B6FF" stopOpacity={0.5} />
</linearGradient>

// after the front hill
<g
  data-part="fog"
  pointerEvents="none"
  style={{ opacity: FOG_OPACITY[fogLevel], transition: 'opacity 600ms ease-out' }}
>
  {FOG_BANDS.map((band) => (
    <g key={band.d} className="gt-anim gt-fog-drift" style={fogStyle(band)}>
      <path d={band.d} fill={`url(#${fogId})`} />
      <path d={band.d} fill={`url(#${fogId})`} transform="translate(400 0)" />
    </g>
  ))}
</g>
```

`fogStyle` sets `--gt-dur` and `--gt-delay` like `starStyle`; `fogId` is `${base}-fog`. Each band is drawn twice, 400 units apart, and moves left by exactly 400 units per loop, so the loop has no seam; with `slice` the visible x range always lies inside 0 to 400. The group's opacity follows the Fog_Level with a 600 ms transition in every mode, as the dim rect does (5.4). The group is inside the aria-hidden SVG (5.8) and before the dim rect (D9).

`src/index.css`, after the `gt-sky-star` keyframes:

```css
/* Fog drift (GT-10 Requirement 5.6, D10, D26): each band moves left by one
   400-unit period per loop. */
.gt-fog-drift {
  animation-name: gt-fog-drift;
  animation-duration: var(--gt-dur, 48000ms);
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

@keyframes gt-fog-drift {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(-400px);
  }
}
```

The existing rule `.gt-mode-busy .gt-sky-star, .gt-mode-reduced .gt-sky-star { animation-name: none; }` gains `.gt-mode-busy .gt-fog-drift, .gt-mode-reduced .gt-fog-drift`, and `.gt-fog-drift` joins the selector list of the first `@media (prefers-reduced-motion: reduce)` rule (5.7, D10). With no animation the bands sit at translate 0, so only the opacity changes.

### Requirement 6: Empty_State (group B)

`src/ui/first-run.ts` (pure, no imports):

```ts
/** Scene height while state.tasks is empty, px, at every width (D11, D30). */
export const EMPTY_SCENE_PX = 320

/** The First_Run_Hint (6.4). */
export const FIRST_RUN_HINT =
  'If a task passes its due time, it rises here as a ghost. Complete the task to set its ghost free.'

/** First_Run: no task and no history record (D13). */
export function isFirstRun(taskCount: number, historyCount: number): boolean
```

`GraveyardScene.tsx` edits (each marked with a Requirement 6 comment):

```tsx
const empty = tasks.length === 0
const height = empty ? EMPTY_SCENE_PX : sceneHeight(width, entries.map((entry) => entry.slot), layout === 'busy')
// … after the Fog_Hint, before the ghosts:
{empty && <EmptyState firstRun={isFirstRun(tasks.length, history.length)} />}
```

The height keeps the existing 400 ms transition, so the scene grows from 240 px to 320 px when the last task goes.

`src/ui/EmptyState.tsx`:

```tsx
export interface EmptyStateProps {
  /** First_Run: also show the First_Run_Hint (6.4). */
  readonly firstRun: boolean
}

export function EmptyState({ firstRun }: EmptyStateProps): JSX.Element {
  return (
    // Bottom-aligned, so the moon and the upper sky stay visible above the panel (D30).
    <div className="absolute inset-3 flex items-end justify-center">
      <div
        data-part="empty-state"
        className="w-full max-w-sm rounded-2xl bg-[#2B2257] p-3 text-left text-sm [overflow-wrap:anywhere]"
      >
        {/* The art beside the two GT-06 texts keeps the panel low (D39). */}
        <div className="flex items-center gap-3">
          <SleepingGraveyard />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[#EDE7FF]">No tasks yet. The graveyard is quiet tonight.</p>
            <p className="mt-1 text-[#A99FCB]">Press + to add your first study task.</p>
          </div>
        </div>
        {firstRun && (
          <p data-part="first-run-hint" className="mt-2 text-[#EDE7FF]">
            {FIRST_RUN_HINT}
          </p>
        )}
      </div>
    </div>
  )
}
```

`SleepingGraveyard` (not exported) is the Empty_State_Art (D12): a still SVG, `viewBox="0 0 96 56"`, 96 × 56 px, `aria-hidden="true"`, `focusable="false"`, class `block shrink-0`, with no animation class and no Ghost_Figure:

| Part | Shape | Paint |
|---|---|---|
| Ground | `M4 52 C24 44 72 44 92 52 V56 H4 Z` | `#3A2E73` |
| Tombstone | `M30 50 V28 A10 10 0 0 1 50 28 V50 Z` | fill `#43377F`, stroke `#C9B6FF` 1.5 |
| Small "z" | `M56 32 h6 l-6 6 h6` | stroke `#C9B6FF` 2, round caps and joins, no fill, opacity 0.6 |
| Middle "z" | `M66 20 h8 l-8 8 h8` | the same, opacity 0.8 |
| Large "z" | `M78 6 h10 l-10 10 h10` | the same, opacity 1 |

Contrast on the `#2B2257` panel: `#EDE7FF` 11.89:1, `#A99FCB` 5.79:1 (6.7).

Layout arithmetic for 6.9 and for the moon, at 328 px scene width and 320 px height (D30, D39). The `inset-3` flex box is 304 × 296 px, from y 12 to y 308 in the scene, and `items-end` puts the panel's bottom edge at y 308. The panel is 304 px wide with 280 px inside `p-3`. In the row the art takes 96 px, the gap 12 px and the text column 172 px; the First_Run_Hint below the row gets the full 280 px. Text is 14 px on 20 px lines. Line counts come from Nunito's advance widths at 14 px (text 1, semibold, about 280 px of text; text 2 about 217 px; the hint about 561 px). The worst case makes every glyph 15% wider and gives the First_Run_Hint one more line.

| Part | Expected, px | Worst, px |
|---|---|---|
| Padding (`p-3`, top and bottom) | 24 | 24 |
| Row: max(art 56, text 1 + `mt-1` 4 + text 2) | text 1 two lines, text 2 two lines: max(56, 84) = 84 | text 1 three lines, text 2 two lines: max(56, 104) = 104 |
| `mt-2` | 8 | 8 |
| First_Run_Hint | three lines: 60 | four lines: 80 |
| Panel height | 176 | 216 |
| Panel top edge (308 − height) | 132 | 92 |

The worst-case panel uses 216 of the 296 px, so the whole Empty_State stays inside the scene with 80 px to spare and nothing is clipped (6.9).

Moon, from `SceneBackdrop.tsx`: the top viewport scales by max(328 / 400, 320 / 300) = 1.0667, so the 400-unit viewBox is 426.7 px wide and 98.7 px are cropped. With `xMaxYMin slice` (D40) the whole crop is on the left, so the moon disc (cx 338, cy 58, r 24) lands at x 261.9, y 61.9 with radius 25.6 px: y 36.3 to 87.5 and x 236.3 to 287.5, all inside the scene (see "Sky crop"). Its glow (r 46) reaches y 111.0. The worst-case panel top (y 92) is 4.5 px below the moon disc, and the expected one (y 132) is below the whole glow. Without D39, the bottom-aligned column of art, texts and hint would be 220 px in the expected case (art 56 + 8 + text 1 two lines 40 + 4 + text 2 one line 20 + 8 + hint three lines 60 + padding 24, top at y 88, 0.5 px under the disc and over the lower glow) and 260 px in the earlier worst case (top at y 48, over the lower 39.5 px of the 51.2 px disc). With the old `xMidYMin slice`, the 320 px height would push the moon's right 8.8 px outside the 328 px scene whatever the panel does; D40 fixes that, because the right-anchored sky keeps the disc 40.5 px inside the right edge.

Arithmetic for 6.6 at 360 × 640 with the three-line recovered Storage_Notice, unchanged by the bottom alignment because the scene keeps its height and place: `pt-6` 24 + `h1` 36 = 60; notice `mt-3` 12 + border 2 + `py-3` 24 + 3 × 20 = 86, so 158; scene `mt-4` 16, so the scene runs from 174 to 494. The panel's bottom edge is at 494 − 12 = 482. The Add_Button's top edge is at 640 − 16 − 64 = 560, so the whole scene, and with it every Empty_State rect, stays 66 px clear at scroll offset 0 (the panel 78 px). Scrolling only moves the scene up, so the maximum offset is clear too. A notice that wraps to 4 or 5 lines with the real font ends the scene at 514 or 534, still clear.

`src/ui/TaskList.tsx`: the `{tasks.length === 0 && (…)}` block goes; the "Tasks" heading stays, and so does "All clear! No open tasks." (D31). No existing test moves: the two `App.test.ts` cases that read the texts use `root.textContent`, which still contains them; `EmptyState.test.ts` pins where they now sit.

### Requirement 7: lighter Phantom and Wraith flames (group C)

Flame_Tip_Y comes from the flame model (D29). A measurement script outside the repository imported `src/ui/flame-model.ts` and, for 400 seeds and t from 0 to 20 s in 37 ms steps, took the highest top point (`y − √((rx·sin a)² + (ry·cos a)²)`) of every outer-layer tongue and break-off tip ellipse with a half width of at least 1.3, below which the gooey threshold hides it:

| Tier | Highest top y | Per-frame top, 1st / 50th percentile | Flame_Tip_Y | Flame_Mid_Y |
|---|---|---|---|---|
| Phantom | 18.88 | 22.06 / 33.02 | 19 | 41.5 |
| Wraith | 5.70 | 10.29 / 24.63 | 6 | 35 |

`src/ui/ghost-model.ts`:

```ts
/** Highest point of the outer-layer Flame_Tongues, figure units (GT-10 D29). */
export const FLAME_TIP_Y = { phantom: 19, wraith: 6 } as const
/** Head top used for the Flame_Mid_Y (GT-10 glossary). */
const FLAME_BASE_Y = 64
/** 50% sRGB mix of main[1] and main[2], each channel rounded half up (D14). */
const PHANTOM_FLAME_MID = '#857EF3'
const WRAITH_FLAME_MID = '#8E5CE4'

function verticalPaint(main, inner, tipY: number, flameMid: string): TierPaint {
  const span = 145 - tipY
  const midY = (FLAME_BASE_Y + tipY) / 2
  return {
    outer: {
      x1: 0, y1: 145, x2: 0, y2: tipY,
      stops: [
        { offset: 0, color: main[0] },            // y 145
        { offset: 39.5 / span, color: main[1] },  // y 105.5
        { offset: 79 / span, color: main[2] },    // y 66
        { offset: (145 - midY) / span, color: flameMid },
        { offset: 1, color: main[2] },            // Flame_Tip_Y; pad above
      ],
    },
    middle: /* unchanged: y 145 to 24 with MID_OFFSET and TOP_OFFSET */,
  }
}
// phantom: verticalPaint(PHANTOM_MAIN, PHANTOM_INNER, FLAME_TIP_Y.phantom, PHANTOM_FLAME_MID)
// wraith:  verticalPaint(WRAITH_MAIN, WRAITH_INNER, FLAME_TIP_Y.wraith, WRAITH_FLAME_MID)
```

| Tier | y2 | Stop offsets | Mid colour | Relative luminance: main[2], mid, main[1] |
|---|---|---|---|---|
| Phantom | 19 | 0, 0.3135, 0.6270, 0.8214, 1 | `#857EF3` | 0.153, 0.264 (1.73 ×), 0.419 |
| Wraith | 6 | 0, 0.2842, 0.5683, 0.7914, 1 | `#8E5CE4` | 0.088, 0.190 (2.17 ×), 0.349 |

The stops at y 145, 105.5 and 66 keep their y, so every colour from y 66 to 145 is the GT-07 colour (7.1). The Wisp paint, the middle paints and the white inner layer do not change (7.4).

### Requirement 8: Add_Button and focus

The `html` rule in the base layer above sets `scroll-padding-bottom: calc(6rem + env(safe-area-inset-bottom))`: the Add_Button's 4rem height plus its 1rem bottom offset plus 1rem of margin (96 px at a 16 px root). Chromium honours the root's scroll padding when focus scrolls an element into view, which WCAG technique C43 relies on. The Add_Button keeps its GT-09 size and place (8.2).

## Data Models

No stored or State_Context data changes: no new storage key, no new AppState field. New UI-only values:

- `FogLevel`: `0 | 1 | 2 | 3`; `FOG_OPACITY` maps it to 0, 0.25, 0.42 and 0.6.
- The Fog_Hint history input is `readonly Pick<DayRecord, 'newGhosts' | 'late'>[]`, so tests may pass plain records.
- `GraveyardSceneProps.history?: readonly DayRecord[]` (default `[]`) and `SceneBackdropProps.fogLevel?: FogLevel` (default 0); `EmptyStateProps.firstRun: boolean`.
- `EMPTY_SCENE_PX = 320`, `FIRST_RUN_HINT`, `FOG_HINT_TEXT` and `FLAME_TIP_Y = { phantom: 19, wraith: 6 }` are constants.
- `TierPaint` keeps its type; the Phantom and Wraith outer paints get five stops instead of three.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Only the pure helpers get properties. Stacking, fonts, press feedback, layout and focus scrolling need a real browser and are checked by the Check_Script; the page identity and the Outer_Paint are fixed data and get unit tests (9.3). The range rule follows from the counting rule when the model is right; it stays separate because 9.2 names it, because it also covers an invalid `now`, and because it would catch a mistake that the code and the model share.

### Property 1: Fog_Level stays from 0 to 3

For any list of tasks and any `now`, valid or not, `fogLevel(tasks, now)` is one of 0, 1, 2 and 3, also when more than three tasks are upcoming.

**Validates: Requirements 5.1, 9.2**

### Property 2: Fog_Level counts the Upcoming_Tasks

For any list of tasks and any Valid_Instant `now`, `fogLevel(tasks, now)` equals `min(3, n)`, where `n` is counted by a plain model on epoch milliseconds: tasks with `completedAt === null`, `dueMs >= nowMs` and `dueMs - nowMs <= DAY_MS`.

**Validates: Requirements 5.1, 9.2**

### Property 3: Tasks that are not upcoming leave the Fog as it is

For any list of tasks, any Valid_Instant `now` and any extra task that is completed, overdue (not completed, due before `now`) or due more than 24 hours after `now`, inserting that task at any position leaves `fogLevel` unchanged.

**Validates: Requirements 5.1, 9.2**

### Property 4: First_Run exactly when nothing exists

For any non-negative integers `taskCount` and `historyCount`, `isFirstRun(taskCount, historyCount)` is true if and only if both are 0.

**Validates: Requirements 6.1, 9.2**

### Property 5: The Fog_Hint shows exactly when its three conditions hold

For any Fog_Level, any ghost count from 0 up and any history built from records with only `newGhosts` above 0, records with only `late` above 0 and records with both at 0, `showFogHint` is true if and only if a plain model finds, one condition at a time, that the level is above 0, that the ghost count is 0, and that no record has `newGhosts` above 0 or `late` above 0.

**Validates: Requirements 5.10, 5.11, 5.12, 9.2**

## Error Handling

- `isUpcoming`, `fogLevel`, `showFogHint` and `isFirstRun` are total. An invalid `now` gives Fog_Level 0 instead of the `RangeError` that `taskStatus` throws, so the scene always renders.
- Font loading: if a font file fails to load, the browser draws the fallback stack. The `fonts` mode then fails, because it requires a loaded face of each family and a custom platform font for every text node (D33).
- Browser checks: exit code 2 means the dev server or Edge could not be started or reached; the delivery shows what was tried and leaves that check for the developer. If `%TEMP%\gt09-check.ps1` is missing, the delivery stops and asks before rebuilding it.
- A failing check or a screenshot that breaks a rule gets at most two fix rounds (9.12); 2.7 has its own spacing-only fix order (D37), and a `focus` failure caused by the scroll padding being ignored is reported, not worked around (D32).
- If Vitest refuses the `?raw` import from `public/`, `page-identity.test.ts` uses the fallback of D35.

## Testing Strategy

### Unit and property tests

- fast-check with `{ numRuns: NUM_RUNS }` (100, from `src/domain/test-arbitraries.ts`), one test per property, each tagged with a comment `Feature: visual-polish, Property <n>: <title>`.
- Task generator for Properties 1 to 3: `nowMs` from `arbEpochMs`; each task has `dueAt = formatInstant(nowMs + delta, offset)` with `offset` from `arbOffsetMinutes` per task and `delta` from `fc.oneof(fc.constantFrom(-1, 0, 1, DAY_MS - 1, DAY_MS, DAY_MS + 1), fc.integer({ min: -3 * DAY_MS, max: 3 * DAY_MS }))`; `completedAt` is null in three cases out of four, otherwise `formatInstant(nowMs + d, offset)` with `d` in ±3 days; lists of 0 to 12 tasks. Property 1 also draws `now` from `arbInvalidInstant` in one case out of five. Property 3's extra task is one of three kinds: completed, overdue (`delta` from −3 days to −1 ms, not completed), or far (`delta` from `DAY_MS + 1` to 3 days, not completed), inserted at an index from 0 to the list length.
- Property 5: level from `fc.constantFrom(0, 1, 2, 3)`, ghost count from 0 to 3, history of 0 to 6 records from `fc.oneof` over `{ newGhosts: 1..5, late: 0 }`, `{ newGhosts: 0, late: 1..5 }` and `{ newGhosts: 0, late: 0 }`.
- Property 4: each count from `fc.oneof(fc.constant(0), fc.nat({ max: 400 }))`.
- `src/ui/fog-level.property.test.ts`: Properties 1, 2, 3 and 5. `src/ui/first-run.property.test.ts`: Property 4 (group B).
- `src/ui/fog-level.test.ts`: a task due exactly at `now` counts and one due 1 ms before does not; due `now + DAY_MS` counts and `now + DAY_MS + 1` does not; a completed task due in 1 h does not; an invalid `now` gives 0; `FOG_OPACITY[0]` is 0, the values rise strictly and `FOG_OPACITY[3] <= 0.6` (5.2, 5.3); `FOG_HINT_TEXT` is the literal of 5.9.
- `src/page-identity.test.ts` (4.1 to 4.4): `DOMParser` on `index.html` gives `document.title === 'Ghost Tasks'` and one `meta[name="theme-color"]` with `content="#171230"`. On `favicon.svg` (`image/svg+xml`, no `parsererror`): the root is an SVG-namespace `svg` with `viewBox="0 0 64 64"`; `#wisp-main` has the stops `#B6FFD0`, `#6FE8E0`, `#3C9CF2` in that order; `path#body` has `fill="url(#wisp-main)"`; `#eye-left` and `#eye-right` exist; no `image`, `script`, `foreignObject`, `style`, `a` or `use` element; no `href` or `xlink:href` attribute; every attribute value with `url(` matches `^url\(#[\w-]+\)$`; the raw text contains `http` exactly once, inside `xmlns="http://www.w3.org/2000/svg"`.
- `src/ui/outer-paint.test.ts` (7.1 to 7.4, group C): the test holds the GT-07 outer paints as literals and a helper `colourAt(paint, y)` that maps y to the offset `(y1 - y) / (y1 - y2)`, clamps it to 0..1 (pad) and interpolates the stops per sRGB channel. 7.1: for y from 66 to 145 in steps of 0.5, each channel of the new paint is within 1e-6 of the GT-07 paint. 7.2: the WCAG relative luminance at `(64 + FLAME_TIP_Y[tier]) / 2` is at least 1.5 × that of main[2] and at most that of main[1]. 7.3: the colour at `FLAME_TIP_Y[tier]` and at every whole y from `FLAME_TIP_Y[tier] - 30` up to it is main[2]. 7.4: `TIERS.wisp.paint` and every `paint.middle` deep-equal the GT-07 literals.
- `src/ui/ui-scan.test.ts` enforces purity and imports for `fog-level.ts` and, in group B, `first-run.ts` (9.1).

### Component tests (Requirement 9.4)

Rendered as `GraveyardScene.test.ts` does: `StateProvider` with the fake clock (`FAKE_MS`) and memory storage, plus `DemoTimeControl` and `?debug=1` where demo time or the demo checkbox is needed, Vitest fake timers for exits. Tasks due "in N h" are built with the domain functions, as `buildState` does. Where a test needs no `newGhosts` record for an overdue seed task, the seeded state sets `energyUpdatedAt` to App_Now, so the start-up settlement records none.

`src/ui/scene-polish.test.ts` (group A):

| Case | Setup | Expect |
|---|---|---|
| Stacking (1.1) | Any state | The scene root has the class `isolate` |
| Sky anchors (1.5, D40) | Any state | In the backdrop SVG, the nested `svg` that contains `[data-part="moon"]` has `preserveAspectRatio="xMaxYMin slice"`, and the nested `svg` that contains the hills has `xMidYMax slice` |
| Fog_Level 0 (5.2) | One task due in 30 h | `[data-part="fog"]` has `style.opacity` `0` and the 600 ms opacity transition |
| Fog_Level 1 (5.3) | One task due in 2 h | Opacity `0.25` |
| Fog_Level 3 from 4 (5.3) | Tasks due in 1, 2, 3 and 20 h | Opacity `0.6` |
| Fog placement (5.5, 5.8) | One task due in 2 h | The fog group sits inside the scene's backdrop SVG, whose `aria-hidden` is `true`, before `[data-part="backdrop-dim"]` |
| Still under Reduced_Motion (5.7) | `stubMatchMedia` answers reduce; one task due in 2 h | Root has `gt-mode-reduced` and contains the two `.gt-fog-drift` groups; the raw `../index.css` (`import.meta.glob`, `?raw`) has a rule whose selectors include `.gt-mode-busy .gt-fog-drift` and `.gt-mode-reduced .gt-fog-drift` and whose body sets `animation-name: none`, and the first `prefers-reduced-motion: reduce` block's first rule lists `.gt-fog-drift` |
| Still in Busy_Mode (5.7) | 13 tasks 96 h overdue and one due in 2 h | Root has `gt-mode-busy` and contains the drift groups |
| Fog_Hint shown (5.9, 5.10, 5.16) | One task due in 2 h, empty history | `[data-part="fog-hint"]` has the exact text, sits inside the scene group, after the backdrop SVG; no element from it to the root has `aria-hidden="true"`, `aria-live` or a live role |
| Hidden with a ghost (5.11) | One task due in 2 h and one 2 h overdue, `energyUpdatedAt` at App_Now | Stored history has no record with `newGhosts` or `late` above 0, one Scene_Ghost, no Fog_Hint |
| Hidden by `newGhosts` (5.11) | One task due in 2 h; history `[{ date: '2031-03-13', onTime: 0, late: 0, newGhosts: 1 }]` | No Fog_Hint |
| Backdated ghost completed late (5.11, D21) | `?debug=1`; add "Quiz prep" due in 3 h through the form, then "Essay draft" due 2 h ago with "Allow past due time (demo)" ticked; complete "Essay draft" with its check circle | Fog_Hint shown after the first add, hidden after the second; right after the completion a `[data-leaving="dissolve"]` ghost is on screen and there is no Fog_Hint; after advancing 2 s the ghost is gone and there is still no Fog_Hint; the stored DayRecord of `2031-03-14` has `late` 1 |

`src/ui/EmptyState.test.ts` (group B):

| Case | Setup | Expect |
|---|---|---|
| First_Run (6.2, 6.4, 6.5) | Empty storage | Inside the scene group: `[data-part="empty-state"]` with the two GT-06 texts and the exact First_Run_Hint; its `svg` is `aria-hidden="true"`, has no element with a class starting `gt-`, no `animate` element and no `[data-tier]`; the scene's `style.height` is `320px` |
| Task_List heading only (6.3) | Empty storage | `section[aria-labelledby="task-list-heading"]` holds the "Tasks" heading and neither GT-06 text |
| Without hint (6.2) | No tasks; history `[{ date: '2031-03-13', onTime: 1, late: 0, newGhosts: 0 }]` | Both texts, no `[data-part="first-run-hint"]` |
| Gone once a task exists (6.8) | Empty storage; add a task due in 30 h through the form | No `[data-part="empty-state"]`, no First_Run_Hint, scene height `240px` |
| Never both hints (5.17) | (a) Empty storage; (b) one task due in 2 h, empty history | (a) First_Run_Hint and no Fog_Hint; (b) Fog_Hint and no First_Run_Hint |

### Browser checks (Check_Script, Requirements 9.5 to 9.7, 9.11)

`%TEMP%\gt10-check.ps1`, outside the repository (D16, D33), copies from `%TEMP%\gt09-check.ps1`: the DevTools client (`Read-CdpMessage`, `Invoke-Cdp`, `Wait-CdpEvent`, `Invoke-Js`, `Test-JsWithin`, `Wait-Js`), `Open-Page`, `Wait-Settled`, `Save-Shot`, `Test-DevServer`, `Find-Edge`, `Get-FreePort`, `Start-Edge` and `Stop-Edge` with `gt10-edge-<random>` profiles, the page library renamed `window.__gt10`, and the seed (the six GT-09 tasks through the form in Demo_Mode, then a reload without `?debug=1`). Changes: `Send-Key` gains a modifiers argument (Shift is 8), `Set-Viewport` a `-Desktop` switch that sends `mobile: false`, and the library gains `samples(el)` (the three Sample_Points), `hitInside(x, y, el)`, `contrast(fg, bg)` (WCAG ratio of two computed `rgb()` strings) and `scene()`. Parameters: `-Mode stack|fonts|press|fog|empty|focus|shots`, `-Reduced` (press only), `-BaseUrl` (default `http://localhost:5173/`), `-EdgePath`, `-ShotDir` (default `$env:TEMP\gt10-shots`). Exit codes as in GT-09: 0 the mode's rules hold, 1 a rule fails or the check hit an error, 2 the dev server or Edge could not be reached. Every mode prints what it measured before it exits.

| Mode | Steps | Exit 0 only if |
|---|---|---|
| `stack` (1.2 to 1.5, 9.6) | Seed. For heights 640 and 800 (`mobile: true`): open `?debug=1`, wait until the panel shows; for y = 0, 8, 16, … up to the maximum, and the maximum, `scrollTo(y)`, 2 frames, then `elementFromPoint` at the Sample_Points of the five panel buttons and the Add_Button. Print per height the maximum offset, the offsets and points checked, each failing point as `y=<offset> <button> <1/4, 1/2 or 3/4> -> <element> insideSceneGhost=<bool>`, and the number of failing points inside a Scene_Ghost. Then Escape, `scrollTo(0)`, and for every Scene_Ghost `elementFromPoint` at its head centre (the figure SVG's left + width × 60/120, top + height × 96/160), printed with what it hit. Moon (1.5, D40), at 360 × 800 in three scenes: one-row (the seed: three Scene_Ghosts, slots 0 to 2, scene 240 px); two-row (open `?debug=1`, Escape, add four more tasks "Extra ghost 1" to "Extra ghost 4" through the form, each due now − 1 h with "Allow past due time (demo)" ticked, then load the base URL: seven Scene_Ghosts take slots 0 to 6, and slot 6 makes `sceneHeight` return the two-row 300 px); empty (`localStorage.clear()`, reload). In each, wait settled, then print the scene height, the scene rect, the `[data-part="moon"]` rect, the `[data-part="moon-glow"]` rect and `moonInside=<bool>`; in the two-row scene also `glowInside=<bool>` (in the one-row and empty scenes the glow rect is printed as a measurement and not judged). Before the fix adds the `data-part` attributes, the moon is the largest `circle` with fill `#FFF6E6` in the sky viewport and the glow is the largest `circle` in the same viewport whose centre lies within 0.5 px of the moon's centre; the script prints which selector it used | No failing point at either height, every head point hits a Scene_Ghost button or a descendant, the one-row and two-row scenes have the expected heights, in all three scenes the moon rect lies inside the scene rect (left, top ≥ the scene's; right, bottom ≤ the scene's), and in the two-row scene the glow rect lies inside the scene rect by the same rule (right edge about 312 px from the scene's left after the fix, against the 328 px scene). The run before the fix (9.6) is the same command on the unchanged code; it must exit 1, print at least one failing point inside a Scene_Ghost, and print `glowInside=False` for the two-row scene with the glow's right edge at about 348 px against the 328 px scene |
| `fonts` (2.1, 2.2, 2.7) | 360 × 800. Seed, click the Add_Button, wait for `dialog[open]`, `document.fonts.ready`; print every `document.fonts` face with status `loaded`. Mark every element that has a direct non-blank text node (outside `head`, `script`, `style` and `svg`) with `data-gt10-text`; `DOM.getDocument`, `DOM.querySelectorAll`, and for each node `CSS.getPlatformFontsForNode`; print `<tag> "<text, 40 chars>" family=<first computed family> weight=<computed> platform=<familyName, isCustomFont>`; print the same computed values for every `input`. Then open `ghost-preview.html?view=status-worst`, `document.fonts.ready`, check `document.fonts.check('600 14px "Nunito Variable"')`, and print `documentElement.scrollWidth`, every element in `[data-slot="status-row"]` with a non-zero `clientWidth` that is not `.sr-only` with its `scrollWidth` and `clientWidth`, and for the label, the feedback, the value and the badge the tops of their text's client rects (a `Range` over the text node) | A loaded face of `Fredoka Variable` and of `Nunito Variable`; each `h1`/`h2` text has family `Fredoka Variable`, a custom platform font whose name starts with `Fredoka` and weight 500, 600 or 700; every other text has `Nunito Variable`, a custom platform font starting with `Nunito` and weight 400, 600 or 700; every input has `Nunito Variable` and 400, 600 or 700; on the preview `scrollWidth <= 360`, no listed element overflows, and each of the four texts has all rect tops within 1 px |
| `press` (3.1 to 3.6) | 360 × 800 with `-Desktop`; `Emulation.setEmulatedMedia` with `prefers-reduced-motion` `reduce` when `-Reduced`, else `no-preference`; print `matchMedia('(hover: hover)').matches`. Seed. States and buttons: main screen (Add_Button, first card's Edit and Delete), `?debug=1` panel (all five buttons), Task_Form opened from the Add_Button (Cancel, Save), Delete_Dialog of the first card (Cancel, Delete). Right after each dialog opens, print `getAnimations()` of the dialog and of its `::backdrop` (name, duration, keyframe properties, first and last opacity). Per button: `scrollIntoView({ block: 'center' })`, 2 frames; read background, `transform`, `scale`, `translate`, rect width, `transitionProperty`, `transitionDuration`; `Input.dispatchMouseEvent` `mouseMoved` to its centre, read background and colour; `mousePressed` (left), wait 120 ms, read background, `scale`, `transform`, `translate`, width; `mouseMoved` with the left button held to the state's off point (main: the `h1` centre; panel: its "App time" line; dialogs: the dialog's `h2` or `p`), `mouseReleased` there, wait 120 ms, read `scale` and width. Escape closes each dialog | Hover matches; hovered background `rgb(255, 156, 75)` and colour `rgb(58, 32, 40)`; pressed background `rgb(255, 156, 75)`. Without `-Reduced`: pressed `scale` parses to 0.95 (± 0.001), width ratio 0.95 ± 0.01, `transitionProperty` includes `scale` with duration 0.1 s and no delay, released `scale` is `none` and the width is back within 0.5 px. With `-Reduced`: pressed `transform`, `scale` and `translate` equal the resting values. In both: each dialog and its `::backdrop` have exactly one animation, `gt-dialog-in`, 200 ms, keyframes with only `opacity`, from 0 to 1 |
| `fog` (5.13 to 5.16) | Fresh profile, 360 × 800, open the base URL; click the Add_Button, insert the title "Read chapter 5", keep the default Due (the next full hour), Save; wait 800 ms. Print the fog group's computed opacity, the stored task and history counts, the Scene_Ghost count, the Fog_Hint text, its rect and the scene rect, the vertical centres of both rects, the fog group's bounding rect (`[data-part="fog"]`, rendered at Fog_Level 1, `getBoundingClientRect`) as `hintBottom=<px> fogTop=<px>`, the hint's background and text colour and their ratio, `documentElement.scrollWidth`, the hint's `scrollWidth`/`clientWidth` and `scrollHeight`/`clientHeight`, what `elementFromPoint` returns at the hint centre, every element from the hint to the root that has `aria-hidden`, `aria-live` or a role, and the hint's node from `Accessibility.getPartialAXTree` (ignored, role, name) | Fog opacity 0.25, one task, zero history records, no Scene_Ghost; exact text; background `rgb(43, 34, 87)`; hint rect inside the scene rect; hint centre within 1 px of the scene centre; the Fog_Hint's bottom edge is above the top edge of the fog group's bounding rect (`hintBottom < fogTop`); the hint is hit at its centre; ratio at least 4.5; `scrollWidth <= 360`; no overflow in either axis; no `aria-hidden="true"`, `aria-live` or live role on the chain; the AX node is not ignored |
| `empty` (6.6, 6.7, 6.9) | Four runs: fresh profile, and `localStorage.setItem('ghost-tasks:v1', '{not json')` then reload, each at 360 × 640 and 360 × 800. Wait settled; at scroll 0 and at the maximum offset print the rects of each Empty_State text, the art and the Add_Button with their intersection areas, the scene rect and height, each text's colour, the panel background and the ratio, `documentElement.scrollWidth`, and each text's `scrollWidth`/`clientWidth` and `scrollHeight`/`clientHeight`; print whether the Storage_Notice and the First_Run_Hint show; for D30 and D39, also print the panel's top edge and the moon disc's rect (`[data-part="moon"]`), as a measurement only, not part of the exit rule (`stack` checks the moon against the scene, 1.5) | Every intersection area is 0; every text and the art lie inside the scene rect; scene height 320; every ratio at least 4.5; `scrollWidth <= 360`; no text overflows; the First_Run_Hint shows in all four runs and the Storage_Notice in the two recovered runs |
| `focus` (8.1) | Seed. For heights 640 and 800: open the base URL, `scrollTo(0)`, blur; press Tab up to 200 times until focus returns to a seen element or leaves the page, then Shift+Tab from there the same way; after each press wait 2 frames and 50 ms. Print the computed `scroll-padding-bottom` of `html`, and per step `n. <Tab or Shift+Tab> <element> scrollY=<y> rect=<rect> overlap=<px²>` against the Add_Button rect, and whether a `dialog[open]` exists | Every overlap is 0 for elements other than the Add_Button; each walk reached at least one Task_Card control; no dialog was open at any step |
| `shots` (9.11) | `deviceScaleFactor` 2, 360 × 800 unless stated, PNGs into `-ShotDir`. `01-main-tiers`: seed, scroll 0. `02-first-run`: `localStorage.clear()`, reload. `03-empty-recovered-640`: 360 × 640, `localStorage.clear()`, set `ghost-tasks:v1` to `{not json`, reload. `04-fog-hint`: `localStorage.clear()`, reload, add "Read chapter 5" with the default Due as in `fog`. `05-demo-panel-scroll-200`: seed, open `?debug=1`, `scrollTo(0, 200)`. `06-status-worst`: `ghost-preview.html?view=status-worst`. Each after `Wait-Settled` | The six PNGs exist; the delivery then compares each with this spec, ui-style.md and docs/visual-design.md |

Run order: `stack` once before the fix of Requirement 1 (9.6) and again after it; `fonts`, `press`, `press -Reduced`, `fog` and `focus` at the group A checkpoint, followed by the stop and report of D19 (Architecture, "Delivery groups"); after the developer's decision, `empty` and `shots` after group B (if Requirement 6 is cut, `empty` and shots 02 and 03 are dropped, 9.15). Before group B lands, the empty scene is one-row high (328 × 240), which is not cropped sideways, so the group A `stack` run checks the moon there at 240 px; the 320 px empty case is first verified by the `stack` run in the final round after group B. If Requirement 6 is cut, the empty scene stays at 240 px and that `stack` case keeps checking it, so 9.15 drops nothing from `stack`. Command form: `pwsh -NoProfile -File "$env:TEMP\gt10-check.ps1" -Mode <mode> -BaseUrl <Local URL>; "exit $LASTEXITCODE"`.

GT-09 re-run (9.7): `pwsh -NoProfile -File "$env:TEMP\gt09-check.ps1" -Mode tab`, `-Mode motion`, `-Mode motion -Full` and `-Mode boxes`, each with `-BaseUrl`, each expected to exit 0. The reduced `motion` run also shows that the Fog does not drift under reduced motion, because a running drift would list a `transform` animation.

### Build output checks (9.8 to 9.10)

After `npm run build`, from the repository root:

```powershell
# 9.8: every "http" in dist, with file, position and 40 characters before it.
$root = (Resolve-Path dist).Path; Get-ChildItem -LiteralPath dist -Recurse -File | ForEach-Object { $t = [IO.File]::ReadAllText($_.FullName, [Text.Encoding]::Latin1); foreach ($m in [regex]::Matches($t, 'http')) { $s = [Math]::Max(0, $m.Index - 40); '{0} @{1}: {2}' -f $_.FullName.Substring($root.Length + 1), $m.Index, ($t.Substring($s, [Math]::Min(110, $t.Length - $s)) -replace '\s+', ' ') } }

# 9.8, 2.3: every url() in the built CSS.
Get-ChildItem -LiteralPath dist/assets -Filter *.css | ForEach-Object { $f = $_.Name; [regex]::Matches((Get-Content -Raw -LiteralPath $_.FullName), 'url\(([^)]*)\)') | ForEach-Object { $u = $_.Groups[1].Value.Trim('"', "'"); '{0} @{1}: {2} schemeOrHost={3}' -f $f, $_.Index, $u, ($u -match '^[A-Za-z][A-Za-z0-9+.-]*:' -or $u.StartsWith('//')) } }

# 9.10: licence copies.
foreach ($n in 'fredoka', 'nunito') { $a = (Get-FileHash -Algorithm SHA256 -LiteralPath "node_modules/@fontsource-variable/$n/LICENSE").Hash; $b = (Get-FileHash -Algorithm SHA256 -LiteralPath "dist/licenses/$n-OFL.txt").Hash; "$n LICENSE $a dist $b equal=$($a -eq $b)" }
```

The delivery copies the first output into a table with a class per hit (XML namespace name, licence text, message text or attribute name, D5). The attribute-name class covers only the exact strings `http-equiv` and `httpEquiv` (React DOM's attribute-name map and its `<meta http-equiv>` lookup); any other attribute name is not allowed. Expected hits, 31 in total, as measured at the group A checkpoint:

| Class | Hits | Where |
|---|---|---|
| XML namespace name | 19 | 18 in the React bundle (SVG, XLink, XML and MathML namespaces), 1 in the favicon (SVG namespace) |
| message text | 2 | React's `https://react.dev/errors/` error links in the React bundle |
| licence text | 5 | the OFL URLs in `dist/licenses/` |
| attribute name | 5 | `httpEquiv` and `http-equiv` in the React bundle |

The built CSS has no "http", so no hit comes from a Tailwind legal comment. A different count is reported with its hits; any hit outside the four classes, a hit in a `url()`, `src`, `href` or import the page loads, a `url()` with `schemeOrHost=True` or one that is not `/assets/….woff2`, or `equal=False` fails the check (9.9).

### Commands and commit

`npm test`, `npm run build`, `npm run lint`, and `npm run dev` answering HTTP 200 at its root URL before it is stopped, each with its output shown. `git status --short` lists no path under `src/domain/`, `src/storage/` or `src/state/`, and `git diff -- package.json` shows only the two `"5.3.0"` dependency lines. One commit `GT-10: isolate scene stacking, ship fonts, add press feedback, fog and empty state`, made only after the developer's decision at the D19 stop and after the remaining groups (or the 9.15 clean-up), with every file staged by its path, including `.kiro/specs/visual-polish/` (`.config.kiro`, `requirements.md`, `design.md`, `tasks.md`, `tasks.meta.json`) and `.kiro/specs/mobile-accessibility/tasks.md` and `tasks.meta.json`. No `git add .`, no `git add -A`, no push. A cut under 9.15 drops "and empty state" from the message when Requirement 6 goes.

## Decisions

- D22: the Font_Packages are imported as side-effect imports in `src/main.tsx` and `src/preview.tsx`, not by a CSS `@import`, because Vite then resolves the package `exports`, copies the font files and rewrites their `url()` to `/assets/` itself, which is Fontsource's documented usage, while an `@import` in `index.css` would go through Tailwind's import inlining, whose URL rebasing GT-10 would first have to prove; the Preview_Page needs the imports for the 2.7 measurement (decided by Kiro).
- D23: Tailwind `@theme` sets `--font-sans` to Nunito Variable and adds `--font-heading` for Fredoka Variable, and one base rule applies `font-heading` to `h1, h2`, because preflight already draws the whole page from `--font-sans` and the base rule also covers the dialog headings, with no class on each heading (decided by Kiro).
- D24: one `PRESS` class string serves all three Pumpkin_Button styles, and the shrink is Tailwind's `scale-95` (the CSS `scale` property) behind `motion-safe:`, because `scale` composes with `ADD_BUTTON`'s `translate` centring and leaves `transform`, `scale` and `translate` untouched under reduced motion; only `scale` transitions, so the colour shows at once (decided by Kiro).
- D25: the dialog fade is a `gt-dialog` class on `DIALOG` with CSS on `[open]` and `[open]::backdrop`, because both dialogs share `Modal.tsx` and `DIALOG`, and the native backdrop has no element of its own to put a class on (decided by Kiro).
- D26: the Fog is two lavender `#C9B6FF` wave bands in the bottom-anchored viewport after the front hill, each drawn twice 400 units apart and moved left by 400 units in loops of 48 s and 36 s, with group opacities 0, 0.25, 0.42 and 0.6, because lavender is the palette's outline colour and reads as mist on the night sky, and the two-copy loop needs no filter and no script; the drift class stays on in every mode and the D10 CSS rules switch it off (decided with the developer).
- D27: `GraveyardScene` derives the Fog_Level, the Fog_Hint and First_Run from its own props and gets an optional `history` prop (default `[]`) that App fills with `state.history`, because the scene already receives `tasks`, `now` and `ghosts` and stays presentational (GT-07 D14), and the default leaves the Preview_Page calls unchanged (decided by Kiro).
- D28: the Fog_Hint is a plain `<p>` in `GraveyardScene` with `z-index: auto`, after the backdrop and before the ghosts, so it paints above the Backdrop and below every Scene_Ghost, and a ghost that fades out after a delete stays visible over it; it is centred vertically in the scene (`top-1/2 -translate-y-1/2`), because at the bottom of the scene it would cover the Fog it explains, while no Scene_Ghost is on screen when it shows, so the middle of the scene is free; its bottom edge then stays at least 11 px above the fog group's top at every scene size from 328 to 544 px wide (29.7 px at 328 × 240), so no other placement is needed (decided with the developer).
- D29: Flame_Tip_Y is 19 for the Phantom and 6 for the Wraith, the highest outer tongue or tip point the flame model reaches with a half width of at least 1.3 (18.88 and 5.70 measured, rounded), and the outer gradient vector ends at that y, so the tip stop has offset 1 and everything above it pads to main[2]; the mid stops are `#857EF3` and `#8E5CE4` (decided with the developer).
- D30: the empty scene is 320 px high at every width and the Empty_State panel sits at the bottom of an `inset-3` flex box (`items-end`), so the moon and the upper sky stay visible above it on the first screen judges see; with D39 the worst-case panel needs 216 of the 296 px inside and its top edge stays 4.5 px below the moon disc at 328 px width, and the scene still ends 66 px above the Add_Button at 360 × 640 with the three-line notice; both constants live in `first-run.ts`, so a cut removes them with the module (decided with the developer).
- D31: `GraveyardScene` renders the Empty_State, since it already has `tasks`, and `TaskList` keeps only its heading; no GT-06 test moves, because the two `App.test.ts` cases read `root.textContent` (decided by Kiro).
- D32: the scroll padding is `calc(6rem + env(safe-area-inset-bottom))` on `html`, the page scroller: the Add_Button reaches 5rem above the viewport bottom, plus 1rem of margin; if the `focus` mode shows that Edge ignores it, that is a failure under 9.12 and the delivery asks instead of adding script, because D15 fixed the mechanism with the developer (decided with the developer).
- D33: the Check_Script copies the GT-09 helpers and seed and adds seven modes; `press` runs with `mobile: false` so `(hover: hover)` matches, and it releases the mouse off the button, so no Save, Delete or "+1 hour" runs while colours and sizes are measured; `fonts` asks Edge which fonts it really drew (`CSS.getPlatformFontsForNode`), because a computed `font-family` also matches when a font file failed to load (decided with the developer).
- D34: tests are split by requirement (`scene-polish.test.ts` for 1 and 5, `EmptyState.test.ts` and `first-run.property.test.ts` for 6, `outer-paint.test.ts` for 7), so a cut under 9.15 deletes whole files; `scene-polish.test.ts` copies `FakeMediaQueryList` and `stubMatchMedia` from `GraveyardScene.test.ts` instead of moving them, so the GT-07 test stays unchanged (decided by Kiro).
- D35: `src/page-identity.test.ts` reads `../index.html` and `../public/favicon.svg` through `import.meta.glob` with `?raw`, as the scans do, and parses them with `DOMParser`; if Vitest refuses the import from `public/`, the test reads the favicon with `readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')`, a module-relative URL with no file-system path written in the source (decided with the developer).
- D36: the favicon is one 64 × 64 SVG: a single path for head, three-tongue flame and tail, a white core at 40% opacity, two `#16205C` eyes with white highlights, and the diagonal Wisp gradient; it has no hands, blush, stars or filters, because at 16 to 32 px those blur into noise (decided with the developer).
- D37: if 2.7 fails with the real fonts, the fix changes spacing only (the row gap and the label gap in round 1, the badge padding in round 2) and keeps the GT-08 D19 font sizes, because the sizes were chosen for legibility in GT-08 (decided with the developer).
- D39: inside the Empty_State panel the Empty_State_Art sits to the left of the two GT-06 texts in one row (`flex items-center gap-3`, the texts left-aligned in a 172 px column at 328 px scene width), and the First_Run_Hint runs below the row across the panel's full width, because the bottom-aligned column of art, texts and hint is 220 px high in the expected case and 260 px in the worst case, which puts the panel's top edge at y 88 and y 48, at or over the moon disc's lower edge at y 87.5; the row cuts the panel to 176 px expected (top at y 132, below the moon glow) and 216 px worst (top at y 92, 4.5 px below the disc); smaller art or tighter spacing alone saves about 24 px (art 56 to 40 px, `p-3` to `p-2`), which leaves the worst case at 236 px with its top at y 72, still over the moon (decided with the developer).

## Notes for review

Decisions the developer should check: none open.

No D38 was needed: centring the Fog_Hint in the whole scene keeps its bottom edge at least 11 px above the Fog at every scene size (Requirement 5 arithmetic). The 8.8 px of the moon that the 320 px empty-scene height pushed past the right edge are fixed by D40 in requirements.md (the right-anchored sky viewport, "Sky crop"), not by D39. The developer agreed D26, D29, D30, D32, D33, D35, D36, D37 and D39, and set the centred Fog_Hint (D28) and the bottom-aligned Empty_State panel (D30).

What judges will see that departs from ui-style.md or docs/visual-design.md, beyond the list in requirements.md:

- The Fog is lavender mist that drifts over the hills and tombstones in two bands (D26).
- The Fog_Hint panel sits across the middle of the scene, between the moon and the Fog (D28).
- The empty Graveyard_Scene is 320 px high, with the Empty_State card along its bottom edge and the whole moon and the upper sky visible above it (D30, D39, D40).
- The Empty_State_Art uses a `#43377F` tombstone with a lavender outline on a `#3A2E73` mound and three lavender "z" marks, and sits to the left of the two GT-06 texts, which are left-aligned (D39).
- The favicon's flame tongues end in points, and it has no hands and no blush (D36); ui-style.md keeps only the tail tip sharp on the ghost.
- The Phantom and Wraith flames darken again towards their tips after the lighter middle (D29).

Other notes:

- Flame_Tip_Y depends on the constants in `flame-model.ts`; a later change there should repeat the measurement of D29.
- The README still says the "Demo time" badge shows in the top right corner, which GT-09 D9 changed; GT-10 leaves that sentence for GT-12.

## Change 2026-11-23: one-time Fog_Hint

- Key: `ghost-tasks:fog-hint-seen`, value '1'. Helpers in `src/storage/fog-hint.ts`: `readFogHintSeen`, `writeFogHintSeen`, `clearFogHintSeen`. None throws; failures return false and show no notice.
- Why not in AppState: the saved data has an exact-keys check, so a new field would turn every existing save into "recovered".
- State: `StateProvider` reads the flag once at mount and exposes `fogHintSeen`, `markFogHintSeen()` and DEMO-ONLY `resetFogHint()`. Demo time does not pause this write.
- Timings: condense 1.2 s, stay 8 s (a 100 ms interval counts the time left, so pause keeps it and no clock is read), disperse 1.6 s. Reduced_Motion and Busy_Mode: opacity only, 200 ms.
- UI: `src/ui/FogHint.tsx` holds the phases; `GraveyardScene` keeps it mounted until the disperse ends.