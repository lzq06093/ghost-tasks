# Design Document: Mobile and Accessibility (GT-09)

## Overview

GT-09 adds two display parts to the Task_Screen and moves one: the Storage_Notice (a visible line below the heading), the Overdue_Announcer (a hidden polite live region) and the Demo_Pill, which leaves its fixed top-right position for a row beside the heading. Everything reads values the State_Context already exposes (`loadResult`, `saveResult`, `ghosts`, `state.tasks`, `demoOffsetMs`), so no file in `src/domain/`, `src/storage/` or `src/state/` changes and no dependency is added (D1).

Facts read from the code that shape the design:

- `loadResult` is a new object on start and on every `backToRealTime()`, set in the same event as the `loaded` action (`src/state/provider.tsx`), and the provider renders no children until it exists. So the first App render already has a Load_Result, and a change of its identity marks a new load, as GT-08 D11 used.
- The provider skips `save` while `demoOffsetMs > 0`, so `saveResult` keeps its last value during demo time. A save failure from before the jump stays shown; a pause alone never sets `ok: false` (Requirement 1.5).
- Scene_Ghosts are `<button>` elements with an `aria-label`, so they count as Tab-reachable elements in Requirement 3.1.
- `<main>` has `pb-[calc(7rem+env(safe-area-inset-bottom))]`; the Add_Button (`ADD_BUTTON` in `src/ui/classes.ts`) is `fixed`, `size-16` (4rem), at `bottom-[calc(1rem+env(safe-area-inset-bottom))]`. At the maximum scroll offset the last Task_Card ends 7rem above the viewport bottom and the button's top edge is 5rem above it, so 2rem stays clear (D10).
- The head flames (`src/ui/HeadFlame.tsx`) are `<ellipse>` elements inside a gooey mask group. The `requestAnimationFrame` loop rewrites their `transform` attribute; no flame `<path>` has a changing `d` (D12).

## Architecture

```mermaid
flowchart TD
  ctx["State_Context (useAppState)"] -->|"loadResult.kind, backupKey, saveResult.ok"| notice["StorageNotice.tsx"]
  notice -->|plain values| sn["storage-notice.ts (pure)"]
  ctx -->|"ghosts, state.tasks, loadResult"| ann["OverdueAnnouncer.tsx (ref: previous ids + load key)"]
  ann -->|"previous Set, current Map id to title"| oa["overdue-announcement.ts (pure)"]
  ctx -->|demoOffsetMs| pill["DemoPill (DemoTimeControl.tsx)"]
  app["App.tsx"] --> header["header row: h1 + DemoPill"]
  app --> notice
  app --> ann
```

Files:

| File | Change |
|---|---|
| `src/ui/storage-notice.ts` | New. Pure; no imports at all (D1, D8). |
| `src/ui/overdue-announcement.ts` | New. Pure; imports only `type TaskId` from `../domain/index.ts`. |
| `src/ui/StorageNotice.tsx` | New. Reads `loadResult` and `saveResult`, renders the live region and the notice (D15). |
| `src/ui/OverdueAnnouncer.tsx` | New. Reads `ghosts`, `state.tasks` and `loadResult`, renders the hidden live region (D15). |
| `src/ui/DemoTimeControl.tsx` | Exports `DemoPill`; `DemoTimeControl` renders only the panel and returns null while it is closed (D9). |
| `src/App.tsx` | Header row with `h1` and `DemoPill`, the `DemoPill` line marked `DEMO-ONLY (GT-06 D1)`; `<StorageNotice />` and `<OverdueAnnouncer />` directly below it, above `GraveyardScene`. |
| `src/ui/DemoTimeControl.test.ts` | `renderControl` also renders `DemoPill`, so the badge tests still find the pill. |
| `src/App.test.ts` | New describe blocks for Requirement 4.2. |
| `src/ui/ui-scan.test.ts` | Adds the two helpers to `PURE_MODULES`, all four new files to `KNOWN_PRODUCTION_MODULES`, and `'../App.tsx'` to both `demoSources` (the `import.meta.glob` list) and `DEMO_MODULES` (D18). |
| `src/ui/storage-notice.test.ts`, `src/ui/storage-notice.property.test.ts`, `src/ui/overdue-announcement.test.ts`, `src/ui/overdue-announcement.property.test.ts` | New tests (Requirement 4.1). |

## Components and Interfaces

### storage-notice.ts

```ts
export type NoticeLoadKind = 'loaded' | 'empty' | 'recovered' | 'unavailable'

export const UNAVAILABLE_TEXT =
  "This browser isn't letting us save, so your changes will be lost when you close the page."
export const RECOVERED_NO_BACKUP_TEXT =
  "We couldn't read your saved tasks, so nothing will be saved in this session to keep them safe."
export const SAVE_FAILED_TEXT =
  "We couldn't save your latest change. We'll try again with your next one."
export function recoveredText(backupKey: string): string
// `We couldn't read your saved tasks, so we kept a copy under "${backupKey}" and started a fresh list.`

/** The one notice to show, or '' when no case holds (1.1 to 1.6, 1.8). */
export function storageNoticeText(
  loadKind: NoticeLoadKind,
  backupKey: string | null,
  saveFailed: boolean,
): string
```

Priority, first match wins (1.6, D2): `unavailable` → `UNAVAILABLE_TEXT`; `recovered` with null key → `RECOVERED_NO_BACKUP_TEXT`; `saveFailed` → `SAVE_FAILED_TEXT`; `recovered` with a string key → `recoveredText(key)`; otherwise `''`. `backupKey` is ignored unless `loadKind` is `recovered`.

### overdue-announcement.ts

```ts
import type { TaskId } from '../domain/index.ts'

/**
 * `previous`: the Overdue_Set of the previous render.
 * `current`: the current Overdue_Set, each id mapped to its task title.
 * '' when no id of `current` is missing from `previous` (2.3);
 * `${title} is now overdue` for one new id; `${n} tasks are now overdue` for n >= 2 (2.1).
 */
export function overdueAnnouncementText(
  previous: ReadonlySet<TaskId>,
  current: ReadonlyMap<TaskId, string>,
): string
```

A map is both the current set and the title lookup, so a lookup can never miss (D17).

### StorageNotice.tsx

```tsx
const { loadResult, saveResult } = useAppState()
const text = storageNoticeText(
  loadResult.kind,
  loadResult.kind === 'recovered' ? loadResult.backupKey : null,
  saveResult !== null && !saveResult.ok,
)
<div role="status" data-slot="storage-notice">
  {text !== '' && <p className={NOTICE}>{text}</p>}
</div>
```

- The `role="status"` wrapper (polite) is always in the page, so a later save failure is announced; it has no padding or margin, so with no text it takes no space (1.7, 1.8).
- `NOTICE`: `mt-3 rounded-2xl border border-[#C9B6FF] bg-[#2B2257] px-4 py-3 text-sm text-[#EDE7FF] [overflow-wrap:anywhere]`. Text `#EDE7FF` on `#2B2257` has a contrast of about 11.9:1 (WCAG relative luminance 0.824 and 0.0235). `overflow-wrap:anywhere` lets the long backup key wrap inside 360 px instead of scrolling or being clipped (D16).
- No button, no timer: the notice ends when its case ends (D4).

### OverdueAnnouncer.tsx

```tsx
const { ghosts, state, loadResult } = useAppState()
const previousRef = useRef<{ ids: ReadonlySet<TaskId>; loadKey: unknown } | null>(null)
const [said, setSaid] = useState<{ text: string; token: number }>({ text: '', token: 0 })

useEffect(() => {
  const titleById = new Map(state.tasks.map((task) => [task.id, task.title]))
  const current = new Map<TaskId, string>()
  for (const ghost of ghosts) {
    const title = titleById.get(ghost.taskId)
    if (title !== undefined) current.set(ghost.taskId, title)
  }
  const previous = previousRef.current
  previousRef.current = { ids: new Set(current.keys()), loadKey: loadResult }
  // First render or a new Load_Result: take this set as the baseline (2.2).
  if (previous === null || !Object.is(previous.loadKey, loadResult)) return
  const text = overdueAnnouncementText(previous.ids, current)
  if (text !== '') setSaid((old) => ({ text, token: old.token + 1 }))
}, [ghosts, state.tasks, loadResult])

<p role="status" className="sr-only" data-slot="overdue-announcer">
  <span key={said.token}>{said.text}</span>
</p>
```

- Present from the first render with empty text (2.5). The title is a React text child, so markup in a title stays text (2.4).
- The keyed `<span>` makes a repeated identical message a new node, so screen readers say it again (D11).
- Under StrictMode the effect runs twice on mount; the second run sees the same ids and announces nothing.

### DemoPill and the header row

```tsx
// DemoTimeControl.tsx
export function DemoPill(): JSX.Element | null   // "Demo time" span while demoOffsetMs > 0

// App.tsx
<header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
  <h1 className="text-3xl font-bold">Ghost Tasks</h1>
  {/* DEMO-ONLY (GT-06 D1): badge while demo time is on. */}
  <DemoPill />
</header>
<StorageNotice />
<OverdueAnnouncer />
<GraveyardScene … />
```

The `h1` becomes a flex item with the width of its text, and flex items never overlap, so the pill overlaps neither the heading nor any later element at any scroll offset or viewport height (3.1, D9). The pill keeps its classes (`#C9B6FF` background, `#171230` text). The open panel keeps `fixed top-2 right-2 z-50`; Requirement 3.1 covers only the closed panel.

### Add_Button

No change (3.2, 3.3, D10). The box script checks it; if it fails, the fix is a larger `pb-` on `<main>`.

## Data Models

No stored or State_Context data changes. New UI-only shapes:

- `NoticeLoadKind`: the four Load_Result kinds as a local union; `loadResult.kind` is assignable to it, and a new storage kind would fail type checking in `StorageNotice.tsx`.
- Overdue_Set: `ReadonlySet<TaskId>` (previous) and `ReadonlyMap<TaskId, string>` (current, id to title).
- Announcer state: `{ text: string; token: number }`; `token` only grows.
- Announcer ref: `{ ids: ReadonlySet<TaskId>; loadKey: unknown }`, compared with `Object.is` like `loadKey` in `energy-display.ts`.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Only the two pure helpers get properties. Layout (Requirement 3) needs a real browser and is checked by the scripts below; the baseline rule (2.2) and the demo pause (1.5) depend on the provider and are component examples.

### Property 1: Silence exactly when nothing is new

For any set `previous` of task ids and any map `current` from task ids to titles, `overdueAnnouncementText(previous, current)` is `''` if and only if every key of `current` is in `previous`.

**Validates: Requirements 2.3, 4.1**

### Property 2: One new id names its task

For any `previous` and `current` where exactly one key `k` of `current` is not in `previous`, and any title string (including markup and quotes), the text is `` `${current.get(k)} is now overdue` ``.

**Validates: Requirements 2.1, 4.1**

### Property 3: Two or more new ids give the count

For any `previous` and `current` where `n >= 2` keys of `current` are not in `previous`, the text is `` `${n} tasks are now overdue` ``, whatever the titles and however many ids were removed.

**Validates: Requirements 2.1, 4.1**

### Property 4: The highest-priority notice, with the full key

For any load kind, any backup key (null or any string, including long keys, quotes and markup) and any `saveFailed`, `storageNoticeText` returns the text of the first holding case in the order unavailable, recovered with null key, save failed, recovered with a string key, or `''` when none holds; when it returns the recovered text, that text contains the backup key unchanged.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.6, 1.8**

## Error Handling

- Both helpers are total: every input combination gives a defined string, and `''` means "show nothing". A Load_Result kind other than `recovered` ignores `backupKey`.
- `OverdueAnnouncer` skips a ghost whose task is missing from `state.tasks`. This cannot happen, because `ghosts` derives from the same `state.tasks`, but it keeps the map free of `undefined`.
- Neither component catches errors or writes storage; the Storage_Notice only reports what the provider already decided.
- Browser checks: if the dev server or Edge cannot start, follow step 9 of the GT-07 "Visual check procedure". If a script exits non-zero or a screenshot breaks a rule, run at most two fix rounds, then stop before the commit and ask (4.7).

## Testing Strategy

### Unit and property tests

- Property tests use fast-check with `{ numRuns: 100 }` or more, one test per property, each tagged with a comment `Feature: mobile-accessibility, Property <n>: <title>`. Ids come from `fc.uniqueArray` of task-id strings; titles from `fc.string()`, plus fixed samples with `<b>` and quotes.
- `overdue-announcement.property.test.ts`: Properties 1 to 3. `storage-notice.property.test.ts`: Property 4, comparing with a priority table written in the test.
- `storage-notice.test.ts`: one example per criterion 1.1 to 1.4 and 1.8, the priority pairs of 1.6, and a real-shaped key `ghost-tasks:corrupt:2026-10-31T12:00:00.000+09:00` shown in full.
- `overdue-announcement.test.ts`: one new id, three new ids, only removals, an unchanged set.
- `ui-scan.test.ts` enforces purity and imports for the two helpers (4.1).
- `ui-scan.test.ts` lists `'../App.tsx'` in `demoSources` and `DEMO_MODULES`, so "reads every demo-only file" still passes and "carries the demo-only marker" fails unless `App.tsx` contains `DEMO-ONLY (GT-06 D1)` (D18).

### Component tests (`src/App.test.ts`, Requirement 4.2)

Rendered with `StateProvider`, a fake clock and a storage object, plus `DemoTimeControl` where demo time is needed, as `renderWithDemoControl` does today.

| Case | Setup | Expect |
|---|---|---|
| Recovered, key | `ghost-tasks:v1` holds `{not json` | Recovered text with the key found under `ghost-tasks:corrupt:`; the `<p>` sits after the `h1` and before the scene in document order, inside `role="status"`, with no button |
| Recovered, null key | `getItem` returns `{not json`, `setItem` throws | `RECOVERED_NO_BACKUP_TEXT` |
| Unavailable | `getItem` throws | `UNAVAILABLE_TEXT` |
| Save failed | `setItem` throws after load; add a task | `SAVE_FAILED_TEXT`; after `setItem` works again and another task is added, no notice |
| Priority | Recovered with key, then a failing save | `SAVE_FAILED_TEXT` only |
| Demo pause | "+1 hour", then add a task | No notice |
| Normal | Empty storage | Region present and empty |
| Announce | Task due in 1 day; open the panel; "+3 days" | Announcer text `<title> is now overdue`; a MutationObserver on the region saw exactly one added text node |
| Back to real time | Then "Back to real time" | No further mutation |
| First render | Mount at T, add a task due T + 1 h, unmount; mount at T + 5 h with the same storage | Region present, empty |
| Literal title | Title `<b>x</b>` turned overdue by "+3 days" | `textContent` contains `<b>x</b>`; the region has no `b` element |

### Browser checks (Requirements 4.3 to 4.6)

One PowerShell script, `%TEMP%\gt09-check.ps1`, outside the repository, drives the installed `msedge.exe` over the DevTools protocol with `System.Net.WebSockets.ClientWebSocket`. It follows steps 1 to 3, 8 and 9 of the GT-07 "Visual check procedure" (`.kiro/specs/graveyard-ghosts/tasks.md`) with `gt09-` temp names (D13). Every mode uses a fresh user-data-dir, `Emulation.setDeviceMetricsOverride` width 360, `mobile` true, and prints its findings before it exits with 0 or 1.

**Seed (D14).** Navigate to `<Local URL>?debug=1`, which turns Demo_Mode on; press Escape to close the panel. For each task: click "Add task", type the title with `Input.insertText` (focus starts in Title), set Due with the native `value` setter on the `datetime-local` input followed by `input` and `change` events, tick "Allow past due time (demo)" for past times, click Save. Tasks: "Read chapter 3" due now − 2 h (Wisp), "Lab report" now − 30 h (Phantom), "Essay draft" now − 100 h (Wraith), and three tasks due in 1, 2 and 3 days. Then navigate to `<Local URL>`; the saved tasks load and Demo_Mode is off. The script prints the Scene_Ghost `aria-label`s, which name each task's overdue time.

| Mode | Steps | Exit 0 only if |
|---|---|---|
| `tab` (4.3) | Seed; height 800; check `document.activeElement === document.body`; press Tab with `Input.dispatchKeyEvent` (key `Tab`, code 9) up to 200 times; stop when focus is on `body` or on an element already in a page-side `WeakSet`; print `n. <role> "<name>"` from `Accessibility.getPartialAXTree({ objectId, fetchRelatives: false })` | Every name is non-empty, and the Add_Button and every focusable control inside every Task_Card were printed |
| `motion` (4.4) | Seed; `Emulation.setEmulatedMedia` with `prefers-reduced-motion` `reduce` (`-Full`: `no-preference`); load, `document.fonts.ready`, wait 1 s; print every `document.getAnimations()` entry with its target (tag, `data-slot` or `data-part`, class) and the keyframe property names; take two snapshots 500 ms apart, each a list of `<index> <tag> transform=<value>` for every element on the page with a `transform` attribute and `<index> path d=<value>` for every `path` element, where `<index>` is the element's position in `document.querySelectorAll('*')`; print both snapshot sizes and every entry added, removed or changed between them (D12) | Reduced: every entry animates only `opacity` and the two snapshots are identical. `-Full`: the snapshots differ |
| `boxes` (4.5) | Seed; for heights 640 and 800: `?debug=1`, "+1 hour", Escape, confirm the "Demo time" span is visible and the panel is gone; in the page, for every scroll offset 0 to max in 1 px steps, intersect the pill's rect with the `h1` and every visible Tab-reachable element outside the pill; compare the Add_Button rect at 0 and at max; at max, intersect it with every focusable inside every Task_Card. Print the max offset, the boxes at 0 and at max, the offsets checked and every intersection | No intersection has an area > 0; the Add_Button moved at most 1 px, its bottom is ≤ `innerHeight` and its centre is within 1 px of `innerWidth / 2` |
| `shots` (4.6) | Height 640, `deviceScaleFactor` 2, PNGs to `%TEMP%\gt09-shots`. `01-notice-recovered`: fresh profile, set `ghost-tasks:v1` to `{not json`, reload. `02-notice-unavailable`: `Page.addScriptToEvaluateOnNewDocument` makes `Storage.prototype.getItem` throw a `SecurityError`, then load. `03-demo-pill-top` and `04-bottom`: seed, `?debug=1`, "+1 hour", Escape, then scroll 0 and scroll max. For 01 and 02 also print the notice text and `scrollWidth <= clientWidth` for the root and the notice (1.7) | The four PNGs exist and both width checks are true |

"Focusable" means `button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])`, not disabled, not inside `[inert]`, with a non-zero rect. The seed, the storage override and the corrupt write live only in the script, so no source file changes for them.

### Commands and commit

`npm test`, `npm run build`, `npm run lint`, and `npm run dev` answering HTTP 200 at `/` (then stopped), all with output shown. `git status --short` shows no path under `src/domain/`, `src/storage/` or `src/state/`, and `package.json` is unchanged. One commit "GT-09: add storage notices, overdue announcements and 360 px layout fixes", files staged by path, including `.kiro/specs/mobile-accessibility/` (`.config.kiro`, `requirements.md`, `design.md`, `tasks.md`). No push.

## Decisions

- D9: the Demo_Pill moves into a header row beside the `h1`, exported as `DemoPill` from `DemoTimeControl.tsx`; the panel stays a fixed overlay, because flex items cannot overlap at any scroll offset or height, the demo code stays in one file, and Requirement 3.1 covers only the closed panel (decided by Kiro).
- D10: the Add_Button and the `<main>` bottom padding stay as they are, because the 7rem padding already leaves 2rem between the last card and the button at the maximum scroll offset; the box script proves it, and the padding grows only if the script fails (decided by Kiro).
- D11: the Overdue_Announcer puts its text in a `<span>` keyed by a counter, because a repeated identical message (the same title twice) would otherwise not change the DOM and would not be read again (decided by Kiro).
- D12: the motion mode snapshots the `transform` attribute of every element and the `d` attribute of every `path` element, twice 500 ms apart, and prints both snapshot sizes and their differences, because the requestAnimationFrame-driven motion (flame tongues, body sway, core pulse, blink) writes these attributes, `document.getAnimations()` does not list it, and a page-wide snapshot depends on no single selector; the `document.getAnimations()` opacity-only check stays, and the second run without reduced motion must show differences, which proves the snapshot sees the motion (Requirement 4.4, D7) (decided with the developer).
- D13: the browser checks are one PowerShell script in `%TEMP%` using the DevTools protocol over `ClientWebSocket`, as in GT-07, because it needs no dependency and adds no file to lint or ship (decided by Kiro).
- D14: test tasks are created through the app's own form in Demo_Mode, the recovered state by writing `{not json` to `ghost-tasks:v1`, and the unavailable state by making `Storage.prototype.getItem` throw before load, because the seed then always passes storage validation and no source file changes (decided by Kiro).
- D15: `StorageNotice.tsx` and `OverdueAnnouncer.tsx` each read the State_Context themselves, as `StatusRow` does, so `App.tsx` only places them and its import rule (`./ui/<Component>.tsx`) holds (decided by Kiro).
- D16: the notice uses body text `#EDE7FF` on card `#2B2257` (about 11.9:1) with a 1 px lavender `#C9B6FF` border, not blush, because blush means "overdue" in ui-style.md; `overflow-wrap:anywhere` keeps the full backup key inside 360 px (decided by Kiro).
- D17: `overdueAnnouncementText` takes the current Overdue_Set as a map from id to title, because one value then serves as both set and title lookup and a lookup cannot miss (decided by Kiro).
- D18: `src/ui/ui-scan.test.ts` adds `'../App.tsx'` to `demoSources` and `DEMO_MODULES`, and the `DemoPill` line in `App.tsx` carries the `DEMO-ONLY (GT-06 D1)` marker, because App.tsx renders the demo-only DemoPill, so the DEMO-ONLY marker rule must cover it (developer request).

## Notes for review

- D9 changes what judges see in demo time: the "Demo time" pill sits on the heading row instead of floating at the top right. With demo time off, nothing changes.
- D10 expects no Add_Button change. If the box script finds an overlap, the fix is a larger bottom padding on `<main>`.
- The seed uses the demo-only "Allow past due time (demo)" checkbox, so the browser checks depend on that GT-06 demo path staying in place.
