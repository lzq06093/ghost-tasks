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

function renderApp(storage: MemoryStorage = memoryStorage()): HTMLElement {
  mounted = mount(createElement(StateProvider, { clock: fakeClock, storage }, createElement(App)))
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

  /** App with the DemoTimeControl beside it, as in main.tsx. */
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
