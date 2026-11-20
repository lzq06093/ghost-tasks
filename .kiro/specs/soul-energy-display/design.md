# Design Document: Soul Energy Display (GT-08)

## Overview

GT-08 replaces the empty `aria-hidden` status-row slot in `App.tsx` with the Status_Row (Energy_Meter on the left, Streak_Badge on the right), dims the Backdrop with Soul_Energy, and shows a short signed Energy_Feedback after each change. It only displays values the State_Context already provides (D1). No file in `src/domain/`, `src/storage/` or `src/state/` changes, and no dependency is added.

What the State_Context already exposes (read from `src/state/context.ts` and `provider.tsx`):

- `state.soulEnergy` and `streak`: the values to show (Requirement 1.4).
- `ghosts`: `deriveGhosts(state.tasks, now)`, so Busy_Mode is `ghosts.length > NORMAL_SLOTS` with `NORMAL_SLOTS = 12` from `src/ui/ghost-model.ts` (D8, D10).
- `loadResult`: a new object on start and on every `backToRealTime()`. The provider sets it in the same event as the `loaded` action, so React renders both in one commit. A change of its identity is the "new load result" of Requirement 5.4 (D11).

## Architecture

```mermaid
flowchart TD
  ctx["State_Context (useAppState)"] -->|state.soulEnergy| app[App.tsx]
  app -->|soulEnergy| scene[GraveyardScene]
  scene -->|sceneBrightness| helpers
  scene -->|"brightness = sceneBrightness(soulEnergy)"| backdrop["SceneBackdrop: dim rect, opacity 1 - b"]
  ctx -->|"soulEnergy, streak, ghosts.length, loadResult"| row["StatusRow (connected)"]
  motion["useReducedMotion()"] --> row
  row -->|"stepFeedback / expireFeedback"| helpers["energy-display.ts (pure)"]
  row -->|"soulEnergy, streak, feedback, motion"| view["StatusRowView (presentational)"]
  preview["preview.tsx (no provider)"] --> view
  preview --> backdrop
```

Files:

| File | Change |
|---|---|
| `src/ui/energy-display.ts` | New. Pure helpers and the feedback state machine (D7). Imports only `src/domain/index.ts`. |
| `src/ui/StatusRow.tsx` | New. `StatusRow` (reads the State_Context) and `StatusRowView` (props only) (D9). |
| `src/ui/SceneBackdrop.tsx` | Optional `brightness` prop; draws the dim rect (D12). |
| `src/ui/GraveyardScene.tsx` | Optional `soulEnergy` prop (default 100). Computes `sceneBrightness(soulEnergy)` with the helper from `./energy-display.ts` and passes `brightness` to `SceneBackdrop`. Nothing else changes (D20). |
| `src/App.tsx` | Passes `soulEnergy={state.soulEnergy}` to the scene; `<StatusRow />` replaces the empty slot div. Imports only `./ui/<Component>.tsx` files, never `./ui/energy-display.ts` (D20). |
| `src/index.css` | Keyframes `gt-energy-rise` and `gt-energy-fade`. |
| `src/preview.tsx` | Views `status-100`, `status-50`, `status-0`, `status-feedback`, `status-worst`; `MainView` gains the Status_Row (D16). |

## Components and Interfaces

### `src/ui/energy-display.ts`

```ts
export const FEEDBACK_MS = 1600   // Energy_Feedback lifetime (5.1)
export const FILL_MS = 600        // meter fill transition (5.6)
export const BRIGHTNESS_MS = 600  // Backdrop transition (4.3)

export function sceneBrightness(soulEnergy: number): number      // 0.5 + 0.5 * e / 100
export function energyValueText(soulEnergy: number): string      // "N / 100"
export function streakText(streak: number): string               // "N-day streak" | "No streak yet"
export function feedbackText(delta: number): string              // "+N" | "-N"; "" for 0
export function announcementText(delta: number, soulEnergy: number): string
                                                                 // "Soul Energy up N, now M" | "... down N, now M"
export type EnergyFeedback = /* see Data Models */
export function initialFeedback(soulEnergy: number, loadKey: unknown): EnergyFeedback
export function stepFeedback(prev: EnergyFeedback, soulEnergy: number, loadKey: unknown): EnergyFeedback
export function expireFeedback(prev: EnergyFeedback, token: number): EnergyFeedback
export function feedbackDelta(fb: EnergyFeedback): number | null // shown number, null while hidden
```

`sceneBrightness` and `energyValueText` clamp to `MIN_SOUL_ENERGY..MAX_SOUL_ENERGY` from `src/domain/index.ts` as a guard. `streakText` writes the number with `String(streak)`, never `toLocaleString`. `loadKey` is compared with `Object.is`; the module never imports `src/storage/` types.

### `src/ui/StatusRow.tsx`

```ts
export type StatusMotion = 'full' | 'calm' | 'still'
export interface ShownFeedback { readonly delta: number; readonly token: number }
export interface StatusRowViewProps {
  readonly soulEnergy: number
  readonly streak: number
  readonly feedback: ShownFeedback | null
  readonly motion: StatusMotion   // 'still' is set only by the Preview_Page
}
export function StatusRowView(props: StatusRowViewProps): JSX.Element
export function StatusRow(): JSX.Element   // no props
```

`StatusRow` reads `state.soulEnergy`, `streak`, `ghosts` and `loadResult` through `useAppState()`. It sets `motion` to `'calm'` when `useReducedMotion()` is true or `ghosts.length > NORMAL_SLOTS` (5.7, 5.8), and to `'full'` otherwise. A private hook `useEnergyFeedback(soulEnergy, loadResult)` keeps the `EnergyFeedback` in `useState`. During render it calls `stepFeedback` and stores the result when it differs, the same derived-state pattern `GraveyardScene` uses. One effect per `token` starts a `FEEDBACK_MS` timeout that calls `expireFeedback`, and its cleanup clears the timeout.

`StatusRowView` markup (root keeps `data-slot="status-row"`, nothing inside is `aria-hidden`, 1.1):

- Root: `flex flex-nowrap items-center gap-3 rounded-2xl bg-[#2B2257] px-3 py-2.5`.
- Energy_Meter column (`min-w-0 flex-1`):
  - Line 1 (`flex items-baseline gap-2 whitespace-nowrap`): label "Soul Energy" (`text-sm font-semibold`, #EDE7FF, has an `id`); then, pushed right with `ml-auto`, the feedback slot (`inline-block min-w-[4ch] text-right text-xs font-bold tabular-nums`, mint #9FF0D0 for a gain, blush #FF9EB5 for a loss; `key={token}` restarts its animation) and the value "N / 100" (`text-xs tabular-nums`, #A99FCB).
  - Line 2: the track (`mt-1.5 h-2 overflow-hidden rounded-full bg-[#43377F]`) with `role="meter"`, `aria-labelledby` set to the label id, `aria-valuemin={0}`, `aria-valuemax={100}` and `aria-valuenow={soulEnergy}` (D18). Inside it is the fill (`h-full rounded-full bg-linear-to-r from-[#9FF0D0] to-[#C9B6FF]`, `style.width = e%`). Under `'full'` the fill also gets `transition-[width] duration-600 ease-out`.
- Streak_Badge: `shrink-0 whitespace-nowrap rounded-full border border-[#C9B6FF] bg-[#3A2E73] px-2 py-0.5 text-xs font-semibold text-[#EDE7FF]`.
- Live region: `<p role="status" className="sr-only">`. Its text is `announcementText(delta, soulEnergy)` while a feedback shows and empty otherwise (D15).

The feedback slot uses the class `gt-energy-rise` for `'full'`, `gt-energy-fade` for `'calm'`, and no animation class for `'still'`. Both keyframes run for 1600 ms with `forwards`. Opacity goes 0 → 1 over the first 10 %, holds until 40 %, and reaches 0 at 100 %. `gt-energy-rise` also moves `translateY` from 0 to -12 px over the whole run. A `prefers-reduced-motion` block in `index.css` maps `gt-energy-rise` to the fade keyframes as a CSS fallback. Neither class uses `gt-anim`, so they are not frozen by `--gt-t`.

### Backdrop brightness

- `SceneBackdrop({ brightness = 1 })` draws, as the last child of its root SVG, `<rect data-part="backdrop-dim" width="100%" height="100%" fill="#000000">`. The rect has the inline style `opacity: 1 - brightness` and `transition: opacity 600ms ease-out`, and the transition applies in every mode (4.3).
- `GraveyardSceneProps` gains `readonly soulEnergy?: number` (default 100). The scene computes `sceneBrightness(soulEnergy)` and passes the result to `SceneBackdrop` as `brightness`. With the default, existing callers keep brightness 1 and an invisible dim rect. The ghosts are siblings drawn after the SVG, so the Scene_Ghosts, their focus rings, the Status_Row and the Task_Cards are never dimmed (4.2).
- `App` passes `soulEnergy={state.soulEnergy}` and does not compute brightness (D20).

### Layout budget at 360 px (Requirement 1.2)

The Status_Row is 328 px wide (360 minus `px-4` of `main`), so 304 px remain inside `px-3`. The estimates below use Nunito-like advance widths: digits 0.6 em, letters about 0.53 em, space 0.25 em.

| Part | Worst-case text | Width |
|---|---|---|
| Streak_Badge, 12 px | "999-day streak" plus `px-2` and border | about 104 px |
| Gap | `gap-3` | 12 px |
| Energy_Meter column | remainder (`flex-1`) | about 188 px |
| Line 1 | "Soul Energy" 78 + gap 8 + slot 4ch (29) + gap 8 + "100 / 100" 53 | about 176 px, 12 px spare |
| Line 2 | track takes the full column | 188 px |

The feedback slot always reserves 4ch, which fits "+100" and "-100" with tabular digits. The value never moves and the worst case is part of the fixed layout (D14). "No streak yet" is narrower than "999-day streak". No text sits over the fill, so all text is drawn on #2B2257 or on the badge's #3A2E73. Contrast on #2B2257: #EDE7FF about 12:1, #A99FCB 5.8:1, mint about 11:1, blush 7.4:1. #EDE7FF on #3A2E73 is 9.6:1 (1.3). These widths are estimates, so the fit is checked in Edge on the `status-worst` view (Testing Strategy).

## Data Models

```ts
type EnergyFeedback =
  | { readonly kind: 'hidden'; readonly energy: number; readonly loadKey: unknown; readonly token: number }
  | { readonly kind: 'shown'; readonly energy: number; readonly loadKey: unknown; readonly token: number;
      readonly baseline: number }
```

`energy` is the last Soul_Energy seen. `baseline` is the value held just before the open Energy_Feedback appeared. `token` grows by 1 on every show or update and never resets, so it keys both the timer and the CSS animation (D13).

The state machine, with `prev` as the old state, `e` as the new Soul_Energy and `k` as the new load key:

1. `initialFeedback(e, k)` returns hidden with token 0, so the first render shows nothing (5.4).
2. `stepFeedback`: if `k` is not `prev.loadKey`, the result is hidden with energy `e` and the same token. This covers Back to real time and also hides a visible feedback (5.4).
3. `stepFeedback`: if `e === prev.energy`, it returns `prev` unchanged, with no re-render and no restart.
4. `stepFeedback` from hidden: shown with `baseline = prev.energy`, energy `e` and `token + 1` (5.1).
5. `stepFeedback` from shown when `e - baseline === 0`: hidden with energy `e` (5.3).
6. `stepFeedback` from shown otherwise: shown with the same baseline, energy `e` and `token + 1`. The number becomes the net change and the 1.6 s timer restarts (5.2).
7. `expireFeedback(prev, t)`: if prev is shown with token `t`, the result is hidden; otherwise prev. A timer from an older token is ignored.

`feedbackDelta` returns `energy - baseline` while shown. The shown number is always a difference of two clamped 0..100 values (5.1).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Requirement 6.2 lists three invariants, and each gets one property. Net-zero hiding (5.3) is part of the model in Property 3, so it needs no property of its own. The other criteria are fixed markup, text templates or layout, and examples, component tests and the Edge check cover them.

### Property 1: Scene_Brightness stays in range and never falls

*For all* integers a and b with 0 ≤ a ≤ b ≤ 100, `sceneBrightness(a)` and `sceneBrightness(b)` lie in [0.5, 1], and `sceneBrightness(a) ≤ sceneBrightness(b)`.

**Validates: Requirements 4.1, 6.2**

### Property 2: Feedback text carries the sign and the size of the change

*For all* non-zero integers d from -100 to 100, `feedbackText(d)` is "+" followed by `String(d)` when d > 0, and "-" followed by `String(-d)` when d < 0.

**Validates: Requirements 5.1, 6.2**

### Property 3: The shown number is the net change since the feedback appeared

*For all* start values s in 0..100 and all step sequences, where each step is either a new Soul_Energy in 0..100 under the same load key or the expiry of the current token, folding `initialFeedback(s, k)` through `stepFeedback` and `expireFeedback` matches a simple model after every step. The model opens a feedback at the value held before the first change and closes it on expiry or when the net change is 0. The feedback is shown exactly when the model has an open feedback, and `feedbackDelta` then equals the current value minus that opening value.

**Validates: Requirements 5.1, 5.2, 5.3, 6.2**

## Error Handling

- Out-of-range values cannot reach the UI because the domain and storage validate them. `sceneBrightness` and `energyValueText` still clamp to 0..100, so a bad value cannot push the fill past the track or move brightness out of [0.5, 1].
- Without `matchMedia` (jsdom, old browsers), `useReducedMotion()` returns false and the row uses `'full'`, as the scene does.
- Timers: the expiry effect depends on `fb.kind` and `fb.token`, and its cleanup clears the timeout. A reset or a net-zero hide keeps the token, so an expiry that is still pending meets a hidden state and changes nothing (rule 7). Unmounting clears the timer.
- StrictMode renders twice. `stepFeedback` is pure, so both renders compute the same state and token.
- The row shows only numbers and fixed strings, never user input. No `dangerouslySetInnerHTML`, no `Date.now()` and no `Math.random()` are used.

## Testing Strategy

The property tests use fast-check with at least 100 runs each, one test per property. Each test is tagged with a comment `Feature: soul-energy-display, Property <n>: <title>`.

- `src/ui/energy-display.property.test.ts`: Properties 1 to 3.
- `src/ui/energy-display.test.ts` (examples): brightness 0.5, 0.75 and 1 at 0, 50 and 100; "0 / 100", "7 / 100", "100 / 100"; `streakText` for 0, 1, 12 and 999; "+5" and "-15"; both announcement texts; a new load key hides a shown feedback; a stale token's expiry is ignored; the token grows on show and on update.
- `src/ui/StatusRow.test.ts` (jsdom, `StateProvider` with `memoryStorage` and a fixed clock from `src/state/test-support.ts`, as `DemoTimeControl.test.ts` does). It covers:
  - meter role, name, min, max and value;
  - badge text for streaks 0, 1 and 5;
  - "+10" after completing an on-time task from a saved Soul_Energy of 90 or less, seeded so that no streak bonus applies;
  - exactly one feedback and one live message showing the net change after `DemoTimeControl`'s "+3 days" settles more than one day;
  - no feedback on first render, including a seed whose start settlement changes Soul_Energy;
  - no feedback after Back to real time;
  - with `matchMedia` stubbed to reduce: `gt-energy-fade` and no fill transition;
  - 13 overdue tasks give the same calm motion.
- `src/App.test.ts`: the Status_Row replaces the slot and has no `aria-hidden` ancestor or descendant. At Soul_Energy 0 the `backdrop-dim` rect sits inside the backdrop SVG with opacity 0.5 and the 600 ms transition, under Reduced_Motion too. The scene root, the ghosts, the Status_Row and the Task_List carry no filter or dim style. `src/App.test.ts` has no assertion about the old empty slot. The only related assertion is `src/ui/GraveyardScene.test.ts:189` (the scene's next sibling has `data-slot="status-row"`), and it keeps passing as long as the Status_Row root keeps `data-slot="status-row"` and sits directly after the scene.
- Visual check: the GT-07 "Visual check procedure" (`.kiro/specs/graveyard-ghosts/tasks.md`, steps 1 to 9) with `gt08-` temp names and no reference compare. Shots at 360 px width and `deviceScaleFactor` 2 of `status-100`, `status-50`, `status-0`, `status-feedback` and `main`, each with `&t=1700`. Before the shots, `Runtime.evaluate` on `status-worst` must return true for: `document.documentElement.scrollWidth <= 360` and, for every element in `[data-slot="status-row"]` with a non-zero `clientWidth`, `scrollWidth <= clientWidth` (1.2).
- Commands: `npm test`, `npm run build`, `npm run lint`, and `npm run dev` answering HTTP 200, all with output shown (6.7).

## Decisions

- D9: split into `StatusRow` (reads the State_Context) and `StatusRowView` (props only), because the Preview_Page renders without a provider, as GT-07 D14 does for the scene.
- D10: Busy_Mode is `ghosts.length > NORMAL_SLOTS`, using the context's `ghosts` and the existing ghost-model constant, so the row and the scene's busy grid use one threshold.
- D11: a new load result is a change of `loadResult` identity, because the provider creates a new object on start and on `backToRealTime()` in the same batched update as the `loaded` action; `src/state` stays unchanged.
- D12: the Backdrop is dimmed by a black rect with opacity 1 − b instead of a CSS `filter`, because over opaque pixels it gives the same result as `brightness(b)`, it can be read as a style in jsdom, and it does not filter the twinkling stars on every frame.
- D13: one token per show or update keys both the timer and the animation, so each update restarts both, and an older timer cannot hide a newer number.
- D14: the feedback slot always reserves 4ch, so the value never shifts and the worst case "+100" is part of the fixed layout.
- D15: the live region holds the announcement while a feedback shows and is empty while hidden, so a repeated identical message is announced again and a reset or expiry announces nothing.
- D16: the preview views `status-100`, `status-50` and `status-0` (streaks 12, 1 and 0) show a one-row-high Backdrop at that brightness above the Status_Row. `status-feedback` shows energy 80, streak 3 and a still "+10". `status-worst` (100, 999, "+100") is used only for measurement. `main` shows the Status_Row at energy 70, streak 2, with the matching brightness.
- D17: the signs are ASCII "+" and "-", as Requirement 5.1 writes them, so the tests match the literal text.
- D18: `role="meter"` sits on the track, not the whole block, because ARIA treats a meter's children as presentational and would hide the label, value and feedback text inside it.
- D19: the label is 14 px; the value, feedback and badge are 12 px, because at 14 px the worst case overflows the 304 px budget.
- D20: App passes soulEnergy to GraveyardScene, which computes sceneBrightness and passes brightness to SceneBackdrop, because isAllowedAppSpecifier in src/ui/ui-scan.test.ts lets App import only ./ui/classes.ts and ./ui/<Component>.tsx and that rule stays; the default of 100 keeps existing GraveyardScene callers at full brightness (chosen by the developer).
- D21: the `status-worst` overflow check skips `.sr-only` elements, because the polite live region is 1 px wide by design so screen readers still read it while it stays invisible; the first GT-08 run found it as the only overflowing element, and every visible element fit (chosen by the developer).

## Notes for review

- D11 relies on React batching `setLoadResult` and the `loaded` dispatch into one render. If they were ever split, the reloaded energy would show as a feedback. The "Back to real time" component test catches that.
- After start, the provider's first `tick` runs at the same App_Now as `loaded`. The design assumes it does not change Soul_Energy again. The first-render test with a settling seed checks this.
- The width budget uses estimated font metrics. GT-10 brings the real fonts, so GT-10 should run the `status-worst` measurement again.
- When no feedback shows, the reserved 4ch slot leaves a small gap left of the value. It is accepted so the value never shifts (D14).
- The dim rect is black. At energy 0 the sky, moon and hills are drawn at half brightness, and the energy-0 shot is where this gets judged (D3).
