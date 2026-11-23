import { act, createElement } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  DAY_MS,
  HOUR_MS,
  addTask,
  completeTask,
  createInitialState,
  deriveGhosts,
} from './domain/index.ts'
import type { AppState, NewTaskInput } from './domain/index.ts'
import { StateProvider, instantToLocalInput, toLocalInstant } from './state/index.ts'
import type { ClockSource } from './state/index.ts'
import { memoryStorage, mount } from './state/test-support.ts'
import type { MemoryStorage, Mounted } from './state/test-support.ts'
import { DemoTimeControl } from './ui/DemoTimeControl.tsx'
import { buttonNamed, installDialogPolyfill, pressEscape, typeInto } from './ui/test-dom.ts'
import App from './App.tsx'

// A fixed time years away from the system time, so a stray Date.now() read shows up.
const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const NOW = toLocalInstant(FAKE_MS)
const fakeClock: ClockSource = { now: () => FAKE_MS }
const STORAGE_KEY = 'ghost-tasks:v1'

let mounted: Mounted | null = null

// ---------------------------------------------------------------------------
// Shared helpers (also used by the GT-06 task 6.2 cases).

/** Input for the domain addTask, due `offsetMs` after FAKE_MS. */
function input(id: string, title: string, offsetMs: number): NewTaskInput {
  return { id, title, subject: 'Biology', dueAt: toLocalInstant(FAKE_MS + offsetMs) }
}

/**
 * Builds a stored state with domain functions. `earlier` tasks are added one
 * day before App_Now, so their due time may already have passed (haunted).
 */
function buildState(options: {
  readonly earlier?: readonly NewTaskInput[]
  readonly current?: readonly NewTaskInput[]
  readonly completedIds?: readonly string[]
}): AppState {
  const before = toLocalInstant(FAKE_MS - DAY_MS)
  let state = createInitialState(before)
  for (const item of options.earlier ?? []) state = addTask(state, item, before)
  for (const item of options.current ?? []) state = addTask(state, item, NOW)
  for (const id of options.completedIds ?? []) state = completeTask(state, id, NOW)
  return state
}

function seeded(state: AppState): MemoryStorage {
  return memoryStorage([[STORAGE_KEY, JSON.stringify(state)]])
}

function renderApp(storage: MemoryStorage = memoryStorage(), clock: ClockSource = fakeClock): HTMLElement {
  mounted = mount(createElement(StateProvider, { clock, storage }, createElement(App)))
  return mounted.container
}

/** DEMO-ONLY (GT-06 D1): App with the DemoTimeControl beside it, as in main.tsx. */
function renderWithDemoControl(storage: MemoryStorage = memoryStorage()): HTMLElement {
  mounted = mount(
    createElement(
      StateProvider,
      { clock: fakeClock, storage },
      createElement(App),
      createElement(DemoTimeControl),
    ),
  )
  return mounted.container
}

function click(element: HTMLElement): void {
  act(() => {
    element.click()
  })
}

/** Cards of the open list (the list directly under the section, not the Done_Group). */
function openCards(root: HTMLElement): HTMLLIElement[] {
  return Array.from(root.querySelectorAll<HTMLLIElement>('section > ul > li'))
}

/** Title of a card: its first paragraph. */
function cardTitle(card: HTMLElement): string {
  return card.querySelector('p')?.textContent ?? ''
}

function doneGroup(root: HTMLElement): HTMLDetailsElement | null {
  return root.querySelector('details')
}

function openDialog(root: HTMLElement): HTMLDialogElement | null {
  return root.querySelector<HTMLDialogElement>('dialog[open]')
}

function heading(root: HTMLElement): HTMLHeadingElement {
  const found = root.querySelector<HTMLHeadingElement>('#task-list-heading')
  if (found === null) throw new Error('no Task_List heading')
  return found
}

/** The input labelled `label` inside `root`. */
function field(root: HTMLElement, label: string): HTMLInputElement {
  const labelElement = Array.from(root.querySelectorAll('label')).find(
    (element) => element.textContent === label,
  )
  const input =
    labelElement === undefined
      ? null
      : root.querySelector<HTMLInputElement>(`[id="${labelElement.htmlFor}"]`)
  if (input === null) throw new Error(`no field labelled "${label}"`)
  return input
}

beforeAll(() => {
  installDialogPolyfill()
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.replaceChildren()
})

// ---------------------------------------------------------------------------

describe('Task_Screen list and empty states (1.1, 2.1, 2.2, 4.1, 4.2)', () => {
  it('shows the heading and sorts open tasks by due moment, completed tasks in a closed Done_Group', () => {
    const state = buildState({
      // Due one hour before App_Now: haunted at App_Now.
      earlier: [input('haunted', 'Essay draft', -HOUR_MS)],
      current: [
        input('later', 'Read chapter 4', 2 * DAY_MS),
        input('soon', 'Lab report', HOUR_MS),
        input('finished', 'Flash cards', 3 * DAY_MS),
      ],
      completedIds: ['finished'],
    })
    const root = renderApp(seeded(state))

    expect(root.querySelector('h1')?.textContent).toBe('Ghost Tasks')
    expect(openCards(root).map(cardTitle)).toStrictEqual(['Essay draft', 'Lab report', 'Read chapter 4'])
    expect(openCards(root)[0].textContent).toContain('1 hour overdue')

    const done = doneGroup(root)
    expect(done).not.toBeNull()
    expect(done?.open).toBe(false)
    expect(done?.querySelector('summary')?.textContent).toBe('Done (1)')
    const doneCards = Array.from(done?.querySelectorAll('li') ?? [])
    expect(doneCards.map(cardTitle)).toStrictEqual(['Flash cards'])
    expect(doneCards[0].textContent).toContain('Done on time')
  })

  it('shows the empty texts when there is no task (4.1)', () => {
    const root = renderApp()

    expect(root.textContent).toContain('No tasks yet. The graveyard is quiet tonight.')
    expect(root.textContent).toContain('Press + to add your first study task.')
    expect(openCards(root)).toHaveLength(0)
    expect(doneGroup(root)).toBeNull()
  })

  it('shows "All clear! No open tasks." when every task is completed (4.2)', () => {
    const state = buildState({
      current: [input('finished', 'Flash cards', DAY_MS)],
      completedIds: ['finished'],
    })
    const root = renderApp(seeded(state))

    expect(root.textContent).toContain('All clear! No open tasks.')
    expect(root.textContent).not.toContain('No tasks yet.')
    expect(doneGroup(root)?.querySelector('summary')?.textContent).toBe('Done (1)')
  })
})

describe('Task_Screen add form (5.1, 5.3, 5.4, 7.2, 10.2, 10.3)', () => {
  it('shows the title message with aria-invalid, then a valid add closes the form and lists the task', () => {
    const root = renderApp()
    const addButton = buttonNamed(root, 'Add task')
    click(addButton)

    const dialog = openDialog(root)
    expect(dialog).not.toBeNull()
    const title = field(root, 'Title')
    expect(document.activeElement).toBe(title)

    // Empty title: the form stays open and the message is linked to the field.
    click(buttonNamed(root, 'Save'))
    expect(openDialog(root)).toBe(dialog)
    expect(root.textContent).toContain('Give your task a title.')
    expect(title.getAttribute('aria-invalid')).toBe('true')
    const messageId = title.getAttribute('aria-describedby') ?? ''
    expect(document.getElementById(messageId)?.textContent).toBe('Give your task a title.')
    expect(document.activeElement).toBe(title)

    // A valid title with the default due time (next full hour) is accepted.
    typeInto(title, 'Lab report')
    click(buttonNamed(root, 'Save'))

    expect(openDialog(root)).toBeNull()
    const cards = openCards(root)
    expect(cards.map(cardTitle)).toStrictEqual(['Lab report'])
    expect(cards[0].textContent).toContain('Due in')
    // Focus returns to the opener (10.3).
    expect(document.activeElement).toBe(addButton)
  })
})

describe('Task_Screen complete (8.4, 8.5)', () => {
  it('moves the task to the Done_Group with "Done on time" and focuses the heading', () => {
    const state = buildState({ current: [input('essay', 'Essay draft', DAY_MS)] })
    const root = renderApp(seeded(state))

    click(buttonNamed(root, 'Complete Essay draft'))

    expect(openCards(root)).toHaveLength(0)
    expect(root.textContent).toContain('All clear! No open tasks.')
    const doneCards = Array.from(doneGroup(root)?.querySelectorAll('li') ?? [])
    expect(doneCards.map(cardTitle)).toStrictEqual(['Essay draft'])
    expect(doneCards[0].textContent).toContain('Done on time')
    expect(document.activeElement).toBe(heading(root))
  })
})

// ---------------------------------------------------------------------------
// GT-06 task 6.2: edit of a haunted task, delete, and the demo checkbox.

/** The AppState last saved to `storage`; the provider saves after every change. */
function storedState(storage: MemoryStorage): AppState {
  const text = storage.peek(STORAGE_KEY)
  if (text === null) throw new Error('nothing saved')
  // The stored text is the AppState itself (storage/save.ts writes JSON.stringify(state)).
  return JSON.parse(text) as AppState
}

describe('Task_Screen edit of a haunted task (6.4, 10.3)', () => {
  it('disables Due with the note, saves a title change and keeps dueAt', () => {
    const haunted = input('haunted', 'Essay draft', -HOUR_MS)
    const storage = seeded(buildState({ earlier: [haunted] }))
    const root = renderApp(storage)

    const editButton = buttonNamed(root, 'Edit Essay draft')
    click(editButton)

    const dialog = openDialog(root)
    expect(dialog).not.toBeNull()
    const title = field(root, 'Title')
    expect(document.activeElement).toBe(title)
    expect(title.value).toBe('Essay draft')

    // Due is locked and explained; the note is linked to the field.
    const due = field(root, 'Due')
    expect(due.disabled).toBe(true)
    expect(due.value).toBe(instantToLocalInput(haunted.dueAt))
    expect(root.textContent).toContain('Overdue tasks keep their due time.')
    const noteIds = (due.getAttribute('aria-describedby') ?? '').split(' ')
    const notes = noteIds.map((id) => document.getElementById(id)?.textContent)
    expect(notes).toContain('Overdue tasks keep their due time.')

    typeInto(title, 'Essay final')
    click(buttonNamed(root, 'Save'))

    // A patch with dueAt would be rejected by the domain for a haunted task
    // (domain D13), so an accepted save with an unchanged dueAt shows the
    // patch held only the title.
    expect(openDialog(root)).toBeNull()
    expect(root.textContent).not.toContain('Could not save.')
    const cards = openCards(root)
    expect(cards.map(cardTitle)).toStrictEqual(['Essay final'])
    expect(cards[0].textContent).toContain('1 hour overdue')

    const saved = storedState(storage).tasks.find((task) => task.id === 'haunted')
    expect(saved?.title).toBe('Essay final')
    expect(saved?.dueAt).toBe(haunted.dueAt)

    // Focus returns to the Edit button that opened the form (10.3).
    expect(document.activeElement).toBe(buttonNamed(root, 'Edit Essay final'))
  })
})

describe('Task_Screen delete (8.1, 8.2, 8.3, 8.5, 10.2, 10.3)', () => {
  it('names the task, focuses Cancel, and keeps the task on Cancel and on Escape', () => {
    const storage = seeded(buildState({ current: [input('essay', 'Essay draft', DAY_MS)] }))
    const root = renderApp(storage)
    const savesBefore = storage.setItemCalls

    // Cancel.
    const deleteButton = buttonNamed(root, 'Delete Essay draft')
    click(deleteButton)
    const dialog = openDialog(root)
    expect(dialog).not.toBeNull()
    const text = '\u201CEssay draft\u201D'
    expect(dialog?.textContent).toContain(`Delete ${text}? This cannot be undone.`)
    const labelId = dialog?.getAttribute('aria-labelledby') ?? ''
    expect(document.getElementById(labelId)?.textContent).toBe(
      `Delete ${text}? This cannot be undone.`,
    )
    expect(document.activeElement).toBe(buttonNamed(root, 'Cancel'))

    click(buttonNamed(root, 'Cancel'))
    expect(openDialog(root)).toBeNull()
    expect(openCards(root).map(cardTitle)).toStrictEqual(['Essay draft'])
    expect(document.activeElement).toBe(deleteButton)

    // Escape.
    click(deleteButton)
    const second = openDialog(root)
    if (second === null) throw new Error('Delete_Dialog did not open again')
    pressEscape(second)
    expect(openDialog(root)).toBeNull()
    expect(openCards(root).map(cardTitle)).toStrictEqual(['Essay draft'])
    expect(document.activeElement).toBe(deleteButton)

    // No data changed, so nothing was saved.
    expect(storage.setItemCalls).toBe(savesBefore)
    expect(storedState(storage).tasks.map((task) => task.id)).toStrictEqual(['essay'])
  })

  it('removes the task on Delete and focuses the Task_List heading', () => {
    const storage = seeded(buildState({ current: [input('essay', 'Essay draft', DAY_MS)] }))
    const root = renderApp(storage)

    click(buttonNamed(root, 'Delete Essay draft'))
    click(buttonNamed(root, 'Delete'))

    expect(openDialog(root)).toBeNull()
    expect(openCards(root)).toHaveLength(0)
    expect(root.textContent).toContain('No tasks yet. The graveyard is quiet tonight.')
    expect(storedState(storage).tasks).toHaveLength(0)
    expect(document.activeElement).toBe(heading(root))
  })
})

// DEMO-ONLY (GT-06 D1): the "Allow past due time (demo)" checkbox and Backdated_Add.
describe('Task_Screen demo past-due checkbox (9.1, 9.2, 9.3), DEMO-ONLY (GT-06 D1)', () => {
  const DEMO_LABEL = 'Allow past due time (demo)'

  function hasDemoCheckbox(root: HTMLElement): boolean {
    return Array.from(root.querySelectorAll('label')).some(
      (label) => label.textContent === DEMO_LABEL,
    )
  }

  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('is absent from the add form outside Demo_Mode', () => {
    window.history.replaceState(null, '', '/')
    const root = renderWithDemoControl()

    click(buttonNamed(root, 'Add task'))
    expect(openDialog(root)).not.toBeNull()
    expect(hasDemoCheckbox(root)).toBe(false)
  })

  it('with ?debug=1 shows it unchecked, and a backdated add creates a ghost', () => {
    window.history.replaceState(null, '', '/?debug=1')
    const storage = memoryStorage()
    const root = renderWithDemoControl(storage)
    // The demo panel is open, which turns Demo_Mode on (D3).
    expect(root.querySelector('[aria-label="Demo time control"]')).not.toBeNull()

    click(buttonNamed(root, 'Add task'))
    const checkbox = field(root, DEMO_LABEL)
    expect(checkbox.type).toBe('checkbox')
    expect(checkbox.checked).toBe(false)

    // Due one day before App_Now, accepted only through the checked checkbox.
    const pastDue = instantToLocalInput(toLocalInstant(FAKE_MS - DAY_MS))
    if (pastDue === null) throw new Error('no local input for the past due time')
    typeInto(field(root, 'Title'), 'Old essay')
    typeInto(field(root, 'Due'), pastDue)
    click(checkbox)
    expect(checkbox.checked).toBe(true)
    click(buttonNamed(root, 'Save'))

    expect(openDialog(root)).toBeNull()
    expect(root.textContent).not.toContain('Pick a due time that is not in the past.')
    const cards = openCards(root)
    expect(cards.map(cardTitle)).toStrictEqual(['Old essay'])
    expect(cards[0].textContent).toContain('1 day overdue')

    // The saved task is a ghost at App_Now.
    const state = storedState(storage)
    expect(state.tasks).toHaveLength(1)
    const ghosts = deriveGhosts(state.tasks, NOW)
    expect(ghosts.map((ghost) => ghost.taskId)).toStrictEqual([state.tasks[0].id])
  })

  it('is absent from the edit form even in Demo_Mode (9.2)', () => {
    window.history.replaceState(null, '', '/?debug=1')
    const storage = seeded(buildState({ current: [input('essay', 'Essay draft', DAY_MS)] }))
    const root = renderWithDemoControl(storage)

    click(buttonNamed(root, 'Edit Essay draft'))
    expect(openDialog(root)).not.toBeNull()
    expect(hasDemoCheckbox(root)).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// GT-08 task 2.3: the Status_Row in its slot and the Scene_Brightness dim.

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** Turns Reduced_Motion on: src/ui/motion.ts reads this media query. */
function stubReducedMotion(): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    const list = {
      matches: query === REDUCED_MOTION_QUERY,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }
    // Only the members the app reads are provided.
    return list as unknown as MediaQueryList
  })
}

function sceneRoot(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('main > [role="group"]')
  if (found === null) throw new Error('no Graveyard_Scene')
  return found
}

function statusRow(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-slot="status-row"]')
  if (found === null) throw new Error('no Status_Row')
  return found
}

/** The element carries no filter and no dim style of its own (4.2). */
function expectUndimmed(element: Element): void {
  const style = (element as HTMLElement).style
  expect(style.filter).toBe('')
  expect(style.opacity).toBe('')
  expect(element.getAttribute('filter')).toBeNull()
  expect(element.getAttribute('class') ?? '').not.toMatch(/\b(brightness|grayscale)-/)
}

/** Soul_Energy 0 with one haunted task, so the scene shows one ghost. */
function zeroEnergyStorage(): MemoryStorage {
  const state = buildState({ earlier: [input('haunted', 'Essay draft', -HOUR_MS)] })
  return seeded({ ...state, soulEnergy: 0 })
}

describe('Status_Row and Scene_Brightness (GT-08 1.1, 4.1, 4.2, 4.3, 6.3)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fills the status-row slot between the scene and the Task_List, with nothing aria-hidden (1.1)', () => {
    const root = renderApp()
    const row = statusRow(root)

    expect(root.querySelectorAll('[data-slot="status-row"]')).toHaveLength(1)
    expect(row.previousElementSibling).toBe(sceneRoot(root))
    expect(row.compareDocumentPosition(heading(root)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(row.textContent).toContain('Soul Energy')
    expect(row.querySelector('[role="meter"]')).not.toBeNull()
    expect(row.querySelector('[role="status"]')).not.toBeNull()

    expect(row.closest('[aria-hidden]')).toBeNull()
    expect(row.querySelector('[aria-hidden]')).toBeNull()
  })

  it.each([
    { reduced: false, mode: 'full motion' },
    { reduced: true, mode: 'Reduced_Motion' },
  ])('at Soul_Energy 0 dims only the backdrop, opacity 0.5 over 600 ms, in $mode (4.1, 4.2, 4.3, 6.3)', ({ reduced }) => {
    if (reduced) stubReducedMotion()
    const root = renderApp(zeroEnergyStorage())
    const scene = sceneRoot(root)
    if (reduced) expect(scene.dataset.mode).toBe('reduced')
    else expect(scene.dataset.mode).not.toBe('reduced')

    const row = statusRow(root)
    expect(row.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')).toBe('0')

    // The dim rect is the backdrop SVG's own child, not an overlay on the scene.
    const backdrop = scene.querySelector<SVGSVGElement>(':scope > svg')
    if (backdrop === null) throw new Error('no backdrop SVG')
    expect(backdrop.getAttribute('aria-hidden')).toBe('true')
    const dim = root.querySelectorAll<SVGRectElement>('[data-part="backdrop-dim"]')
    expect(dim).toHaveLength(1)
    expect(dim[0].parentElement).toBe(backdrop)
    expect(dim[0].style.opacity).toBe('0.5')
    expect(dim[0].style.transition).toContain('opacity')
    expect(dim[0].style.transition).toContain('600ms')

    // The ghost is drawn outside the backdrop, so the dim never covers it.
    const ghost = scene.querySelector<HTMLButtonElement>('button[aria-label]')
    if (ghost === null) throw new Error('no Scene_Ghost')
    expect(backdrop.contains(ghost)).toBe(false)

    const taskList = heading(root).closest('section')
    if (taskList === null) throw new Error('no Task_List section')
    for (const element of [scene, ghost, ghost.parentElement, row, taskList]) {
      if (element === null) throw new Error('missing element')
      expectUndimmed(element)
    }
  })
})

// ---------------------------------------------------------------------------
// GT-09 task 2.3: the Storage_Notice and the Overdue_Announcer
// (mobile-accessibility Requirements 1, 2 and 4.2).

// The notice texts of Requirement 1, written out here rather than imported,
// so the test checks the components against the requirement itself.
const UNAVAILABLE_NOTICE =
  "This browser isn't letting us save, so your changes will be lost when you close the page."
const RECOVERED_NO_BACKUP_NOTICE =
  "We couldn't read your saved tasks, so nothing will be saved in this session to keep them safe."
const SAVE_FAILED_NOTICE = "We couldn't save your latest change. We'll try again with your next one."

const DEMO_NOT_SAVED =
  "Demo time: changes aren't saved. Back to real time or a reload returns to your saved tasks."
function recoveredNotice(backupKey: string): string {
  return `We couldn't read your saved tasks, so we kept a copy under "${backupKey}" and started a fresh list.`
}

const CORRUPT_TEXT = '{not json'
/** The first Backup_Candidate at App_Now, where load backs up unreadable text. */
const BACKUP_KEY = `ghost-tasks:corrupt:${NOW}`

/** A MemoryStorage whose setItem throws a quota error while `failSet` is true. */
interface SwitchableStorage extends MemoryStorage {
  failSet: boolean
}

function switchableStorage(entries: Iterable<readonly [string, string]> = []): SwitchableStorage {
  const base = memoryStorage(entries)
  const storage: SwitchableStorage = {
    failSet: false,
    get getItemCalls(): number {
      return base.getItemCalls
    },
    get setItemCalls(): number {
      return base.setItemCalls
    },
    getItem: (key) => base.getItem(key),
    setItem(key, value): void {
      if (storage.failSet) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      }
      base.setItem(key, value)
    },
    removeItem: (key) => base.removeItem(key),
    peek: (key) => base.peek(key),
  }
  return storage
}

function storageNotice(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-slot="storage-notice"]')
  if (found === null) throw new Error('no Storage_Notice region')
  return found
}

function announcer(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-slot="overdue-announcer"]')
  if (found === null) throw new Error('no Overdue_Announcer region')
  return found
}

/** The `aria-label` of every Scene_Ghost. */
function ghostLabels(root: HTMLElement): string[] {
  return Array.from(sceneRoot(root).querySelectorAll('button[aria-label]')).map(
    (button) => button.getAttribute('aria-label') ?? '',
  )
}

/** True when `later` comes after `earlier` in document order. */
function follows(earlier: Node, later: Node): boolean {
  return (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

/** The datetime-local value for `ms` in the local time zone. */
function localInput(ms: number): string {
  const value = instantToLocalInput(toLocalInstant(ms))
  if (value === null) throw new Error('no local input value')
  return value
}

/** Adds a task through the add form; Due keeps its default unless `due` is given. */
function addThroughForm(root: HTMLElement, title: string, due?: string): void {
  click(buttonNamed(root, 'Add task'))
  typeInto(field(root, 'Title'), title)
  if (due !== undefined) typeInto(field(root, 'Due'), due)
  click(buttonNamed(root, 'Save'))
  if (openDialog(root) !== null) throw new Error(`the add form for "${title}" stayed open`)
}

/** Collects the mutation records of `target` and its subtree. */
interface MutationRecorder {
  /** Every record since the last call, delivered or still queued. */
  take(): MutationRecord[]
}

const observers: MutationObserver[] = []

function recordMutations(target: Node): MutationRecorder {
  const seen: MutationRecord[] = []
  const observer = new MutationObserver((records) => {
    seen.push(...records)
  })
  observer.observe(target, { childList: true, subtree: true, characterData: true, attributes: true })
  observers.push(observer)
  return {
    take(): MutationRecord[] {
      seen.push(...observer.takeRecords())
      return seen.splice(0)
    },
  }
}

/** Text nodes the records added, directly or inside an added element, each once. */
function addedTextNodes(records: readonly MutationRecord[]): Text[] {
  const found = new Set<Text>()
  for (const record of records) {
    for (const node of Array.from(record.addedNodes)) {
      if (node instanceof Text) {
        found.add(node)
        continue
      }
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
      for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
        if (text instanceof Text) found.add(text)
      }
    }
  }
  return Array.from(found)
}

describe('Storage_Notice (GT-09 1.1 to 1.8, 4.2)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
  })

  it('recovered with a key: shows the full key below the heading, above the scene, in a polite region with no button (1.1, 1.7)', () => {
    const storage = memoryStorage([[STORAGE_KEY, CORRUPT_TEXT]])
    const root = renderApp(storage)

    // The unreadable text was kept under the key the notice names.
    expect(storage.peek(BACKUP_KEY)).toBe(CORRUPT_TEXT)

    const region = storageNotice(root)
    const paragraphs = region.querySelectorAll('p')
    expect(paragraphs).toHaveLength(1)
    const notice = paragraphs[0]
    expect(notice.textContent).toBe(recoveredNotice(BACKUP_KEY))
    expect(region.textContent).toBe(recoveredNotice(BACKUP_KEY))

    // Inside the polite live region, with no dismiss control (1.7, D4).
    expect(region.getAttribute('role')).toBe('status')
    expect(notice.closest('[role="status"]')).toBe(region)
    expect(region.querySelector('button')).toBeNull()

    // In the page flow, directly below the heading row and above the scene (1.7, D3).
    const h1 = root.querySelector('h1')
    if (h1 === null) throw new Error('no page heading')
    expect(region.previousElementSibling).toBe(h1.closest('header'))
    expect(follows(h1, notice)).toBe(true)
    expect(follows(notice, sceneRoot(root))).toBe(true)
    for (const element of [region, notice]) {
      expect(element.className).not.toMatch(/\b(fixed|absolute|sticky)\b/)
    }
  })

  it('recovered with a null key: no backup could be written, so nothing will be saved (1.2)', () => {
    // getItem finds the unreadable text and every setItem throws, so load
    // cannot write the backup and turns saving off.
    const storage = switchableStorage([[STORAGE_KEY, CORRUPT_TEXT]])
    storage.failSet = true
    const root = renderApp(storage)

    expect(storage.peek(STORAGE_KEY)).toBe(CORRUPT_TEXT)
    expect(storageNotice(root).textContent).toBe(RECOVERED_NO_BACKUP_NOTICE)
  })

  it('unavailable: getItem throws (1.3)', () => {
    const root = renderApp(memoryStorage([], { failGet: true }))

    expect(storageNotice(root).textContent).toBe(UNAVAILABLE_NOTICE)
  })

  it('save failed: shows the save-failure notice, and the next successful save removes it (1.4, 1.8)', () => {
    const storage = switchableStorage()
    const root = renderApp(storage)
    expect(storageNotice(root).textContent).toBe('')

    storage.failSet = true
    addThroughForm(root, 'Lab report')
    expect(storageNotice(root).textContent).toBe(SAVE_FAILED_NOTICE)

    storage.failSet = false
    addThroughForm(root, 'Essay draft')
    const region = storageNotice(root)
    expect(region.textContent).toBe('')
    expect(region.querySelector('p')).toBeNull()
    expect(storedState(storage).tasks.map((task) => task.title).sort()).toStrictEqual([
      'Essay draft',
      'Lab report',
    ])
  })

  it('priority: a failing save after a recovery with a key shows only the save-failure notice (1.6)', () => {
    const storage = switchableStorage([[STORAGE_KEY, CORRUPT_TEXT]])
    const root = renderApp(storage)
    expect(storageNotice(root).textContent).toBe(recoveredNotice(BACKUP_KEY))

    storage.failSet = true
    addThroughForm(root, 'Lab report')

    const region = storageNotice(root)
    expect(region.querySelectorAll('p')).toHaveLength(1)
    expect(region.textContent).toBe(SAVE_FAILED_NOTICE)
  })

  it('demo pause: "+1 hour" then an add saves nothing and shows no save-failure notice (1.5, 1.9), DEMO-ONLY (GT-06 D1)', () => {
    window.history.replaceState(null, '', '/?debug=1')
    const storage = memoryStorage()
    const root = renderWithDemoControl(storage)

    click(buttonNamed(root, '+1 hour'))
    const savesBefore = storage.setItemCalls
    addThroughForm(root, 'Lab report')

    // Saving is paused in demo time, so the add was not written.
    expect(openCards(root).map(cardTitle)).toStrictEqual(['Lab report'])
    expect(storage.setItemCalls).toBe(savesBefore)
    // Only the demo-time text shows, never the save-failure text.
    const region = storageNotice(root)
    expect(region.textContent).toBe(DEMO_NOT_SAVED)
    expect(region.textContent).not.toContain(SAVE_FAILED_NOTICE)
    expect(region.querySelectorAll('p')).toHaveLength(1)
  })
  it('demo time shows the not-saved text and Back to real time clears it (1.9), DEMO-ONLY (GT-06 D1)', () => {
    window.history.replaceState(null, '', '/?debug=1')
    const root = renderWithDemoControl()
    expect(storageNotice(root).textContent).toBe('')
    click(buttonNamed(root, '+1 hour'))
    expect(storageNotice(root).textContent).toBe(DEMO_NOT_SAVED)
    click(buttonNamed(root, 'Back to real time'))
    expect(storageNotice(root).textContent).toBe('')
  })

  it.each([
    { kind: 'empty', storage: (): MemoryStorage => memoryStorage() },
    {
      kind: 'loaded',
      storage: (): MemoryStorage => seeded(buildState({ current: [input('essay', 'Essay draft', DAY_MS)] })),
    },
  ])('normal ($kind storage): the region is present and empty (1.8)', ({ storage }) => {
    const root = renderApp(storage())

    const region = storageNotice(root)
    expect(region.getAttribute('role')).toBe('status')
    expect(region.textContent).toBe('')
    expect(region.childElementCount).toBe(0)
  })
})

// DEMO-ONLY (GT-06 D1): the jumps use the demo time control.
describe('Overdue_Announcer (GT-09 2.1, 2.2, 2.4, 2.5, 4.2)', () => {
  afterEach(() => {
    for (const observer of observers.splice(0)) observer.disconnect()
    window.history.replaceState(null, '', '/')
  })

  interface Jump {
    readonly root: HTMLElement
    readonly region: HTMLElement
    readonly recorder: MutationRecorder
    /** Text nodes the "+3 days" jump added to the region. */
    readonly added: readonly Text[]
  }

  /**
   * A task titled `title` due in one day, then "+3 days": it turns overdue.
   * `hauntedTitle` adds a task that is already overdue at real time.
   */
  function jumpThreeDays(title: string, hauntedTitle?: string): Jump {
    window.history.replaceState(null, '', '/?debug=1')
    const earlier = hauntedTitle === undefined ? [] : [input('haunted', hauntedTitle, -HOUR_MS)]
    const storage = seeded(buildState({ earlier, current: [input('task', title, DAY_MS)] }))
    const root = renderWithDemoControl(storage)
    const region = announcer(root)
    expect(region.textContent).toBe('')
    expect(ghostLabels(root)).toHaveLength(earlier.length)

    const recorder = recordMutations(region)
    click(buttonNamed(root, '+3 days'))
    const labels = ghostLabels(root)
    expect(labels).toContain(`${title}, 2 days overdue`)
    expect(labels).toHaveLength(earlier.length + 1)
    return { root, region, recorder, added: addedTextNodes(recorder.take()) }
  }

  it('announce: "+3 days" says "<title> is now overdue" with exactly one added text node (2.1, 2.5)', () => {
    const { region, added } = jumpThreeDays('Essay draft')

    expect(region.getAttribute('role')).toBe('status')
    expect(region.textContent).toBe('Essay draft is now overdue')
    expect(added).toHaveLength(1)
    expect(added[0].data).toBe('Essay draft is now overdue')
  })

  it('Back to real time: a new Load_Result is a new baseline, with no further mutation (2.2)', () => {
    const { root, region, recorder, added } = jumpThreeDays('Essay draft', 'Lab report')
    // "Lab report" was already overdue, so only the new ghost is named.
    expect(region.textContent).toBe('Essay draft is now overdue')
    expect(added).toHaveLength(1)

    // Delete the already-overdue task in demo time; demo changes are not saved.
    click(buttonNamed(root, 'Delete Lab report'))
    click(buttonNamed(root, 'Delete'))
    expect(ghostLabels(root)).toStrictEqual(['Essay draft, 2 days overdue'])
    expect(recorder.take()).toStrictEqual([])

    click(buttonNamed(root, 'Back to real time'))

    // The reload brings "Lab report" back as a ghost that the previous render
    // did not have; only the new-baseline rule keeps the region silent.
    expect(Array.from(root.querySelectorAll('span')).some((span) => span.textContent === 'Demo time')).toBe(false)
    expect(ghostLabels(root)).toStrictEqual(['Lab report, 1 hour overdue'])
    expect(recorder.take()).toStrictEqual([])
    expect(region.textContent).toBe('Essay draft is now overdue')
  })

  it('first render with an overdue task already saved: the region is present and empty (2.2, 2.5)', () => {
    const storage = memoryStorage()
    const first = renderApp(storage)
    addThroughForm(first, 'Essay draft', localInput(FAKE_MS + HOUR_MS))
    expect(storedState(storage).tasks.map((task) => task.title)).toStrictEqual(['Essay draft'])
    mounted?.unmount()
    mounted = null

    const later: ClockSource = { now: () => FAKE_MS + 5 * HOUR_MS }
    const root = renderApp(storage, later)

    // The task is a ghost from the first render on, and nothing was said.
    expect(ghostLabels(root)).toStrictEqual(['Essay draft, 4 hours overdue'])
    const region = announcer(root)
    expect(region.getAttribute('role')).toBe('status')
    expect(region.textContent).toBe('')
  })

  it('literal title: "<b>x</b>" is read as text and creates no element (2.4)', () => {
    const { region, added } = jumpThreeDays('<b>x</b>')

    expect(region.textContent).toBe('<b>x</b> is now overdue')
    expect(region.querySelector('b')).toBeNull()
    expect(added).toHaveLength(1)
  })
})
