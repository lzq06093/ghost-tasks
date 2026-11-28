# Design Document: Task List (GT-06)

## Overview

GT-06 replaces the placeholder `App.tsx` with the Task_Screen: heading, two empty slots for GT-07 and GT-08, the Task_List with a Done_Group, a fixed round Add_Button, a Task_Form and a Delete_Dialog, both native modal `<dialog>` elements. Pure helpers in `src/ui/` sort tasks, write the Status_Text and turn form values into domain input. The state layer gains the Demo_Mode flag (D3), `addTaskBackdated` (D1, D12) and two `datetime-local` helpers. Domain and storage do not change. No dependency is added.

Facts checked in the repository:
- jsdom 31.0.0 (`node_modules/jsdom/lib/jsdom/living/nodes/HTMLDialogElement-impl.js`) is an empty class. It reflects `open` but has no `showModal`, `close` or `returnValue`, so tests need a polyfill (D20).
- `settleEnergy` returns the state unchanged when `now` is not later than `energyUpdatedAt`. So `addTask` with `now = dueAt` in the past never rewinds settlement, and the following `tick` charges only marks after the last settlement. No 24-Hour_Mark is charged twice.
- React 19 attaches `close` and `cancel` listeners directly to `<dialog>`, so `onClose` works with native Escape and with `dialog.close()`.

## Architecture

```mermaid
flowchart TD
  main[main.tsx] --> SP[StateProvider]
  SP --> App[App.tsx: Task_Screen]
  SP --> DTC[DemoTimeControl]
  App --> TL[ui/TaskList] --> TC[ui/TaskCard]
  App --> TF[ui/TaskForm] --> M[ui/Modal]
  App --> DD[ui/DeleteDialog] --> M
  TL & TC & TF --> H[ui/order, ui/format, ui/form-logic, ui/messages]
  H --> D[domain/index.ts]
  TF & TC & TL & App & DTC --> S[state/index.ts]
```

`App.tsx` and every `src/ui/` file import only `react`, `./` siblings, `src/state/index.ts` and `src/domain/index.ts`. Tests may also import `src/state/test-support.ts`, `src/ui/test-dom.ts`, `src/domain/test-arbitraries.ts`, `vitest` and `fast-check`.

## Components and Interfaces

### State layer changes

`src/state/local-instant.ts` gains two exports, re-exported from `src/state/index.ts` (D14):

```ts
/** Local wall time 'YYYY-MM-DDTHH:MM' of a Valid_Instant in the host zone, or null. */
export function instantToLocalInput(instant: string): string | null
/** Next full local hour strictly after App_Now, as 'YYYY-MM-DDTHH:MM'; '' if now is invalid (D7). */
export function nextFullHourInput(now: string): string // new Date(ms); setMinutes(60, 0, 0)
```

`src/state/context.ts`, `StateContextValue` gains (each line marked `// DEMO-ONLY (GT-06 D1)`):

```ts
readonly demoMode: boolean               // D3: true from the first panel open until reload
enableDemoMode(): void                   // idempotent
addTaskBackdated(input: Omit<NewTaskInput, 'id'>): boolean
```

`src/state/provider.tsx` (marked `DEMO-ONLY (GT-06 D1)`): `const [demoMode, setDemoMode] = useState(false)`; `enableDemoMode = useCallback(() => setDemoMode(true), [])`. `addTaskBackdated` reads `now = appNowRef.current`, returns false for a `Z` dueAt (state D3) or an unparsable one, and calls `addTask(input)` when `parseInstant(dueAt) >= parseInstant(now)` (9.5). Otherwise it runs `ok = apply({ type: 'addTask', input: { ...input, id: crypto.randomUUID() }, now: input.dueAt })`, then `if (ok) apply({ type: 'tick', now })`, and returns `ok` (9.4). The reducer action list stays the same (D12).

`src/ui/DemoTimeControl.tsx`: the existing `open` effect calls `enableDemoMode()` when `open` is true, so both `?debug=1` and Alt+Shift+T set the flag (marked `DEMO-ONLY (GT-06 D1)`).

### Pure UI helpers

```ts
// src/ui/order.ts
export function compareTasks(a: Task, b: Task): number   // dueAt ms, then createdAt ms, then id (D4)
export interface TaskGroups { readonly open: readonly Task[]; readonly completed: readonly Task[] }
export function groupTasks(tasks: readonly Task[], now: string): TaskGroups // by taskStatus, each sorted

// src/ui/format.ts
export type StatusTone = 'normal' | 'overdue' | 'done'
export interface StatusLine { readonly text: string; readonly tone: StatusTone }
export function durationText(ms: number): string   // floor; "1 minute", "3 hours", "4 days" (D6)
export function statusLine(task: Task, now: string): StatusLine
export function dueLabel(dueAt: string, now: string): string // "Mon, Nov 16, 3:00 PM" (D15)

// src/ui/messages.ts
export type FormField = 'title' | 'subject' | 'due'
export const ERROR_MESSAGES: Readonly<Record<TaskInputError, string>>  // 7.1, uses the constants
export const ERROR_FIELD: Readonly<Record<TaskInputError, FormField>>
export const SAVE_FAILED_MESSAGE = 'Could not save. Please check the fields and try again.'
export const HAUNTED_DUE_NOTE = 'Overdue tasks keep their due time.'
export function fieldMessages(errors: readonly TaskInputError[]): Partial<Record<FormField, string>>

// src/ui/form-logic.ts
export interface FormValues { readonly title: string; readonly subject: string; readonly due: string }
export function valuesOf(task: Task): FormValues        // due = instantToLocalInput(dueAt) ?? ''
export function checkNew(values: FormValues, now: string, allowPast: boolean):
  { readonly input: Omit<NewTaskInput, 'id'>; readonly errors: TaskInputError[] }
export function checkEdit(task: Task, values: FormValues, now: string):
  { readonly patch: TaskPatch; readonly errors: TaskInputError[] }
```

`statusLine` parses `now` with `parseInstant` and calls `taskStatus(task, now)`. The user's example "Done" is replaced by "Done on time", because Requirement 3.4 fixes that text. `ERROR_MESSAGES['title-too-long']` is built as `` `Keep the title to ${TITLE_MAX_LENGTH} characters or fewer.` ``.

`checkNew` sets `dueAt = localInputToInstant(values.due) ?? ''`; an empty string makes `validateTaskInput` return `due-invalid`. It validates `{ ...input, id: '' }` (the id is not validated) and drops `due-in-past` when `allowPast` is true. `checkEdit` compares trimmed `title` and `subject` with the task. It adds `dueAt` only when the task is not `haunted` at `now` and `values.due !== instantToLocalInput(task.dueAt)`, then validates with `validateTaskPatch(patch, now)`.

### Components

| File | Props | Renders |
|---|---|---|
| `src/App.tsx` (default export `App`) | none | Layout below; holds `dialog: { kind: 'none' } \| { kind: 'add' } \| { kind: 'edit' \| 'delete'; taskId: TaskId }`, `openerRef`, `focusAfter: 'opener' \| 'heading'` ref, `headingRef` |
| `src/ui/TaskList.tsx` | `tasks`, `now`, `headingRef: RefObject<HTMLHeadingElement \| null>`, `onEdit(id, opener: HTMLElement)`, `onDelete(id, opener)`, `onComplete(id)` | `<h2 tabIndex={-1}>Tasks</h2>`, empty texts (4.1, 4.2), `<ul>` of open cards, `<details>` with `<summary>Done (n)</summary>` |
| `src/ui/TaskCard.tsx` | `task`, `now`, `onEdit`, `onDelete`, `onComplete` | `<li>` card: title, subject, `<time dateTime={dueAt}>{dueLabel}</time>`, Status_Text, buttons (3.5 to 3.7) |
| `src/ui/Modal.tsx` | `labelledBy: string`, `initialFocus: RefObject<HTMLElement \| null>`, `onClose(): void`, `dialogRef`, `children` | `<dialog aria-labelledby onClose>`; on mount `if (!el.open) el.showModal()` then `initialFocus.current?.focus()` |
| `src/ui/TaskForm.tsx` | `mode: { kind: 'add' } \| { kind: 'edit'; task: Task }`, `onClose(): void` | `<form noValidate>` with labelled Title, Subject, Due, demo checkbox, live messages, Save and Cancel |
| `src/ui/DeleteDialog.tsx` | `task`, `onDeleted(): void`, `onClose(): void` | Text of 8.1, Cancel (initial focus) and Delete |
| `src/ui/classes.ts` | none | Shared class strings `FOCUS_RING`, `PILL`, `CARD`, `INPUT` |

`App.tsx` layout inside the provider:

```tsx
<div className="min-h-dvh bg-[#171230] text-[#EDE7FF] font-sans">
  <main className="mx-auto w-full max-w-xl px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))]">
    <h1 className="text-3xl font-bold">Ghost Tasks</h1>
    <div data-slot="scene" aria-hidden="true" />        {/* GT-07 */}
    <div data-slot="status-row" aria-hidden="true" />   {/* GT-08 */}
    <TaskList ... />
  </main>
  <button type="button" aria-label="Add task" className={ADD_BUTTON}>+</button>
  {dialog} {/* TaskForm or DeleteDialog */}
</div>
```

The slots have no height, so nothing without meaning shows (D13). `index.html` gets `viewport-fit=cover` so `env(safe-area-inset-bottom)` applies on phones.

## Behaviour

- **Opening**: App stores `document.activeElement` in `openerRef`, sets `focusAfter = 'opener'` and `dialog`. Modal calls `showModal()`; the modal state makes the rest of the page inert, so the focus trap is native. Focus goes to Title (form) or Cancel (delete) (10.2).
- **Add form**: initial values `{ title: '', subject: '', due: nextFullHourInput(now) }`. On submit, `checkNew(values, now, allowPast)`. With errors, the form shows `fieldMessages` and focuses the first invalid field (D16). Without errors, it calls `addTaskBackdated` when the checkbox is checked, otherwise `addTask`. True closes the form; false shows `SAVE_FAILED_MESSAGE` (D8).
- **Edit form**: initial values `valuesOf(task)`. The task is read from `state.tasks` by id on each render; if it is gone, App closes the form. `haunted = taskStatus(task, now) === 'haunted'` on each render: Due is `disabled` with `HAUNTED_DUE_NOTE` linked by `aria-describedby`. `checkEdit` result: an empty patch closes (D9); errors show; otherwise `updateTask(task.id, patch)` closes on true, shows `SAVE_FAILED_MESSAGE` on false.
- **Demo checkbox**: rendered only when `mode.kind === 'add' && demoMode`; unchecked by default (9.1 to 9.3).
- **Delete**: Delete calls `deleteTask(id)`. App's `onDeleted` sets `focusAfter = 'heading'` before the dialog closes (8.3).
- **Complete**: the card button calls `completeTask(id)` once. On true, App focuses the heading (8.4, D11).
- **Closing**: Cancel and Save call `dialogRef.current.close()`; Escape closes natively. Each path fires `close`, and Modal's `onClose` calls the parent. App then sets `dialog = none` and focuses `headingRef` when `focusAfter` is `'heading'` or the opener is no longer connected, else the opener (10.3).
- **Messages**: each field has a message `<p id aria-live="polite">`, always rendered and empty when valid. The field gets `aria-invalid` and `aria-describedby` only while its message shows (7.2). `SAVE_FAILED_MESSAGE` sits in a polite region above the buttons.
- **Text**: user text is only React children; the delete text is `` `Delete \u201C${task.title}\u201D? This cannot be undone.` `` so the source stays ASCII (D17).

## Visual Specification

| Element | Classes |
|---|---|
| `FOCUS_RING` | `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C9B6FF]` on buttons, inputs, `summary`, the `h2` |
| `CARD` | `rounded-2xl bg-[#2B2257] p-4 shadow-md [overflow-wrap:anywhere]` |
| Title / subject / due / status | `font-semibold text-lg` / `text-sm text-[#A99FCB]` / `text-sm text-[#A99FCB]` / `text-sm font-semibold`, plus `text-[#FF9EB5]` when tone is `overdue` |
| `PILL` | `rounded-full bg-[#FF8A2B] px-4 min-h-11 text-sm font-semibold text-[#3A2028]` + `FOCUS_RING`; row `flex flex-wrap gap-2 mt-3` |
| `ADD_BUTTON` | `fixed left-1/2 -translate-x-1/2 bottom-[calc(1rem+env(safe-area-inset-bottom))] size-16 rounded-full bg-[#FF8A2B] text-4xl font-bold text-[#3A2028] shadow-lg` + `FOCUS_RING` |
| Dialog | `w-[min(100%-2rem,28rem)] rounded-2xl bg-[#2B2257] p-5 text-[#EDE7FF] backdrop:bg-[#171230]/80` |
| `INPUT` | `w-full rounded-xl border border-[#C9B6FF] bg-[#171230] px-3 min-h-11 text-[#EDE7FF] [color-scheme:dark] disabled:opacity-60` + `FOCUS_RING` |
| Done group | `mt-6 border-t border-[#43377F] pt-4`; summary `cursor-pointer font-semibold min-h-11` |

The list ends 7rem above the bottom edge, so the 64 px Add_Button never covers the last card (1.4). One column at 360 px; `max-w-xl` centres it on wider screens (1.3).

Contrast, computed with the WCAG 2 relative-luminance formula:

| Foreground on background | Ratio | Use |
|---|---|---|
| #EDE7FF on #171230 / #2B2257 | 14.99 / 11.89 | body text on page / card |
| #A99FCB on #171230 / #2B2257 | 7.30 / 5.79 | secondary text; passes, so #A99FCB stays |
| #FF9EB5 on #2B2257 / #171230 | 7.36 / 9.27 | overdue text, error messages |
| #3A2028 on #FF8A2B | 6.30 | button labels |
| #C9B6FF on #171230 / #2B2257 | 9.97 / 7.91 | focus ring, input border (3:1 needed) |
| #FF8A2B on #2B2257 / #171230 | 6.07 / 7.65 | button shape against card / page |

The #43377F divider is 1.42:1 on #2B2257; it is decorative and carries no information.

## Data Models

No stored data changes. `FormValues` holds raw input strings. `TaskGroups`, `StatusLine` and the dialog union in App are derived each render and never stored.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Reflection: the Done_Group order joins the open-list order (2.1, 2.2); the three Status_Text rules form one model check (3.2 to 3.4); the unchanged edit and the haunted rule are cases of patch exactness (6.2 to 6.4); demo skipping and code-point lengths are cases of matching domain validation (5.2, 7.3, 9.3).

### Property 1: Grouping and order

For any list of tasks and any valid `now`, `groupTasks` returns every input task exactly once, `open` holds exactly the tasks whose `taskStatus` is `active` or `haunted`, and both groups are ordered by (dueAt ms, createdAt ms, id) ascending.

**Validates: Requirements 2.1, 2.2**

### Property 2: Status text model

For any task and any valid `now`, `statusLine` equals a reference model: `active` gives "Due now" when `dueMs - nowMs < MINUTE_MS`, else "Due in " + `durationText(dueMs - nowMs)`; `haunted` gives `durationText(max(MINUTE_MS, nowMs - dueMs))` + " overdue" with tone `overdue`; `done` and `exorcised` give "Done on time" and "Done late (exorcised)". `durationText` uses floor minutes under an hour, hours under a day, days otherwise, singular for 1.

**Validates: Requirements 3.2, 3.3, 3.4**

### Property 3: Local input round trip

For any 'YYYY-MM-DDTHH:MM' string `v` with `localInputToInstant(v) !== null`, `instantToLocalInput(localInputToInstant(v))` equals `v`.

**Validates: Requirements 6.1**

### Property 4: Next full hour

For any valid `now`, `nextFullHourInput(now)` ends in ":00", converts with `localInputToInstant` to an instant later than `now`, and no full local hour lies strictly between.

**Validates: Requirements 5.1**

### Property 5: New-task check matches domain validation

For any form values (titles and subjects from `arbTitle`/`arbSubject`, due strings valid or not), any valid `now` and any `allowPast`, `checkNew` returns the raw title and subject (the domain trims them), `dueAt = localInputToInstant(due) ?? ''`, and errors equal to `validateTaskInput({ ...input, id: '' }, now)` with `due-in-past` removed exactly when `allowPast` is true.

**Validates: Requirements 5.2, 7.3, 9.3**

### Property 6: Edit patch holds exactly the changed fields

For any open task, any form values and any valid `now`, the keys of `checkEdit(...).patch` are exactly the fields whose trimmed value (or due string) differs from `valuesOf(task)`, with `dueAt` never present when the task is `haunted` at `now`; `checkEdit(task, valuesOf(task), now).patch` is `{}`; errors equal `validateTaskPatch(patch, now)`.

**Validates: Requirements 6.2, 6.3, 6.4**

## Error Handling

- **Action returns false** after validation passed (clock passed the due time, duplicate id): the form stays open with `SAVE_FAILED_MESSAGE` (D8).
- **Edited or deleted task vanished** (another tab cannot change state in this app, but `backToRealTime` can reload): App closes the dialog and focuses the heading.
- **Unparsable stored dates** cannot reach the UI; storage validation guarantees Valid_Instants. Helpers still fall back (`?? 0` in sorting, `''` from `nextFullHourInput`) instead of throwing.
- **Demo dueAt with "Z"** or unparsable: `addTaskBackdated` returns false and the form shows `SAVE_FAILED_MESSAGE`.
- **Escape while a dialog is open** also reaches the DemoTimeControl window listener and closes its panel. Demo_Mode stays true (D3), so the checkbox remains.
- **StrictMode** re-runs the Modal effect; the `!el.open` guard avoids a second `showModal()`.

## Testing Strategy

PBT applies to the pure helpers (Properties 1 to 6), with fast-check, `NUM_RUNS` (100) per property, one test per property, tagged `// Feature: task-list, Property <n>: <title>`. Components get a few example tests, built with `React.createElement` and `mount` from `src/state/test-support.ts`, a fake `ClockSource`, and `memoryStorage` seeded with `JSON.stringify(state)` under `'ghost-tasks:v1'`, where `state` comes from domain functions.

`src/ui/test-dom.ts` (test-only, D20) exports `installDialogPolyfill()` (adds `showModal`, `close`, `returnValue` to `HTMLDialogElement.prototype` only when `showModal` is missing; `close` removes `open` and dispatches `close`), `pressEscape(dialog)` (dispatches a cancelable `cancel`, then `close()` unless prevented), `typeInto(input, value)` (native value setter plus a bubbling `input` event) and `buttonNamed(root, name)`.

| File | Cases |
|---|---|
| `src/state/local-instant.test.ts` (extend) | `instantToLocalInput` of a known instant; `nextFullHourInput` at 15:20 gives 16:00 and at 15:00 gives 16:00 |
| `src/state/local-instant.property.test.ts` (new) | Properties 3, 4 |
| `src/state/provider.test.ts` (extend, `DEMO-ONLY (GT-06 D1)`) | backdated add 2 days in the past creates one ghost of kind `phantom`, `createdAt === dueAt`; a future dueAt behaves as `addTask`; `enableDemoMode` sets `demoMode` |
| `src/ui/order.property.test.ts` | Property 1 |
| `src/ui/format.test.ts` / `format.property.test.ts` | "Due now", "Due in 1 hour", "4 days overdue", both Done texts / Property 2 |
| `src/ui/form-logic.test.ts` / `form-logic.property.test.ts` | the five messages with 80 and 40 / Properties 5, 6 |
| `src/App.test.ts` | order with completed task in a closed Done_Group; both empty texts; add with empty title shows "Give your task a title." with `aria-invalid`, then a valid add closes and lists it; edit of a haunted task: Due disabled, note shown, title change saved with `dueAt` unchanged; delete: Cancel keeps, Delete removes and focuses the heading; Complete shows "Done on time"; checkbox absent without debug, present with `?debug=1` and `DemoTimeControl` mounted |
| `src/ui/ui-scan.test.ts` | via `import.meta.glob` raw: `src/ui/` imports only allowed specifiers, no `dangerouslySetInnerHTML`, no non-test file imports `test-dom.ts`; each `DEMO-ONLY (GT-06 D1)` file carries the marker |

## Delivery

1. `npm test`, `npm run build`, `npm run lint`, each with output shown.
2. `npm run dev` in the background; HTTP 200 on the root; headless Edge (`msedge --headless --window-size=360,800 --dump-dom` and `--screenshot`) once with empty storage (empty-state text present) and once after adding a task with `?debug=1` through a seeded profile or a demo step, checking one Task_Card; then stop the server.
3. One local commit "GT-06: add task list, forms and demo past-due option" with files staged by name: changed and new files under `src/`, `index.html`, `.kiro/specs/state-clock/tasks.md`, `.kiro/specs/state-clock/tasks.meta.json`, `.kiro/specs/state-clock/.config.kiro`, `.kiro/specs/task-list/.config.kiro`, `requirements.md`, `design.md`, `tasks.md` and `tasks.meta.json`. No push.

## Decisions

- D13: the scene and status-row slots are empty `div`s with no height, so no meaningless decoration shows before GT-07 and GT-08.
- D14: `instantToLocalInput` and `nextFullHourInput` live in `src/state/local-instant.ts`, because host-zone conversion already lives there and Property 3 needs both directions together.
- D15: `dueLabel` uses `Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })`, adding `year` when the due year differs from App_Now's local year.
- D16: a failed submit focuses the first invalid field, so keyboard users land on the problem.
- D17: curly quotes in the delete text are `\u201C` and `\u201D` escapes, so source files stay ASCII.
- D18: `statusLine` takes App_Now as a Local_Instant instead of `nowMs`, because `taskStatus` takes an instant and the roadmap forbids "Z" instants for `now`.
- D19: every button, Cancel included, uses the one pumpkin pill style, because ui-style.md defines only that style.
  - **Change 2026-11-28 (developer).** GT-10d adds a secondary outline pill (`SECONDARY_PILL`: transparent, 2 px #C9B6FF border, #EDE7FF text, #43377F on hover and press) to ui-style.md. The Task_Card's Edit and Delete, the Task_Form's Cancel and the Delete_Dialog's Cancel use it; the Add_Button, Save and the dialog's Delete keep the pumpkin pill.
- D20: the dialog polyfill lives in `src/ui/test-dom.ts`, installs only when `showModal` is missing, and is imported only by tests (checked by the scan test).
- D21: `checkNew` validates `{ ...input, id: '' }`, because `validateTaskInput` ignores the id and the provider makes it.
- D22: inputs get a lavender #C9B6FF border, because the #43377F divider is 1.42:1 and form fields need 3:1 against the dialog.

## Notes for review

- D18 departs from the brief's "takes nowMs". The done text is "Done on time", as Requirement 3.4 fixes, not the brief's "Done".
- D19: judges see pumpkin Cancel buttons; a lavender outline style would need approval as a ui-style addition.
  - **Change 2026-11-28 (developer).** Approved and shipped in GT-10d; see D19 above.
- D15: dates follow `en-US` order even for users in other locales, because all UI text is English.
- Escape in a dialog also closes the demo panel (Error Handling); harmless, but visible in a demo.
- The headless Edge check with a task needs either seeded storage in a temporary profile or a demo step; the tasks document will pick one.
