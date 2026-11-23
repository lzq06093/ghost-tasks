// Component tests of the GT-10 Empty_State (visual-polish Requirements 5.17,
// 6.2 to 6.5, 6.8 and 9.4; tasks.md 6.3; the design's `EmptyState.test.ts`
// table): the Empty_State inside the empty Graveyard_Scene, the First_Run_Hint,
// the Task_List that keeps only its heading, the empty-scene height, and the
// Fog_Hint that never shows together with the First_Run_Hint.
// Rendered as scene-polish.test.ts does: StateProvider with the fake clock and
// memory storage. The helpers are copies of the scene-polish.test.ts helpers,
// so no test file imports another (D34).

import { act, createElement } from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { HOUR_MS, addTask, createInitialState } from '../domain/index.ts'
import type { AppState, DayRecord, NewTaskInput } from '../domain/index.ts'
import { StateProvider, instantToLocalInput, toLocalInstant } from '../state/index.ts'
import type { ClockSource } from '../state/index.ts'
import { memoryStorage, mount } from '../state/test-support.ts'
import type { MemoryStorage, Mounted } from '../state/test-support.ts'
import App from '../App.tsx'
import { buttonNamed, installDialogPolyfill, typeInto } from './test-dom.ts'

// A fixed time years away from the system time, so a stray Date.now() read shows up.
const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const NOW = toLocalInstant(FAKE_MS)
const fakeClock: ClockSource = { now: () => FAKE_MS }
const STORAGE_KEY = 'ghost-tasks:v1'

// The literals of the GT-06 texts, 6.4 and 5.9, written out instead of imported.
const EMPTY_TEXT = 'No tasks yet. The graveyard is quiet tonight.'
const ADD_TEXT = 'Press + to add your first study task.'
const FIRST_RUN_HINT =
  'If a task passes its due time, it rises here as a ghost. Complete the task to set its ghost free.'
const FOG_HINT = 'Fog gathers when a task is due within a day.'

let mounted: Mounted | null = null

/** Input for the domain addTask, due `offsetMs` after FAKE_MS. */
function input(id: string, title: string, offsetMs: number): NewTaskInput {
  return { id, title, subject: 'Biology', dueAt: toLocalInstant(FAKE_MS + offsetMs) }
}

/**
 * Tasks added five days before App_Now, in list order, with `history` and
 * `energyUpdatedAt` at App_Now, so the start-up settlement records nothing
 * and the stored history is exactly `history`.
 */
function buildState(items: readonly NewTaskInput[], history: readonly DayRecord[] = []): AppState {
  const before = toLocalInstant(FAKE_MS - 5 * 24 * HOUR_MS)
  let state = createInitialState(before)
  for (const item of items) state = addTask(state, item, before)
  return { ...state, history, energyUpdatedAt: NOW }
}

function seeded(state: AppState): MemoryStorage {
  return memoryStorage([[STORAGE_KEY, JSON.stringify(state)]])
}

function renderApp(storage: MemoryStorage): HTMLElement {
  mounted = mount(createElement(StateProvider, { clock: fakeClock, storage }, createElement(App)))
  return mounted.container
}

function click(element: HTMLElement): void {
  act(() => {
    element.click()
  })
}

function scene(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[role="group"][aria-label^="Graveyard"]')
  if (found === null) throw new Error('no Graveyard_Scene')
  return found
}

function emptyState(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>('[data-part="empty-state"]')
}

function firstRunHint(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>('[data-part="first-run-hint"]')
}

function fogHint(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>('[data-part="fog-hint"]')
}

function taskList(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('section[aria-labelledby="task-list-heading"]')
  if (found === null) throw new Error('no Task_List')
  return found
}

/** Texts of the `p` elements under `element`. */
function paragraphs(element: HTMLElement): string[] {
  return Array.from(element.querySelectorAll('p'), (p) => p.textContent ?? '')
}

/** The input labelled `label` inside `root`. */
function field(root: HTMLElement, label: string): HTMLInputElement {
  const labelElement = Array.from(root.querySelectorAll('label')).find((element) => element.textContent === label)
  const found =
    labelElement === undefined ? null : root.querySelector<HTMLInputElement>(`[id="${labelElement.htmlFor}"]`)
  if (found === null) throw new Error(`no field labelled "${label}"`)
  return found
}

beforeAll(() => {
  installDialogPolyfill()
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  document.body.replaceChildren()
})

describe('Empty_State (Requirement 6)', () => {
  it('shows the GT-06 texts, the First_Run_Hint and still hidden art inside the 320 px scene on First_Run (6.2, 6.4, 6.5)', () => {
    const root = renderApp(memoryStorage())
    const panel = emptyState(root)
    if (panel === null) throw new Error('no Empty_State')
    expect(panel.closest('[role="group"]')).toBe(scene(root))
    expect(paragraphs(panel)).toStrictEqual([EMPTY_TEXT, ADD_TEXT, FIRST_RUN_HINT])
    expect(firstRunHint(root)?.textContent).toBe(FIRST_RUN_HINT)

    const art = panel.querySelectorAll('svg')
    expect(art).toHaveLength(1)
    const svg = art[0]
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    const animated = [svg, ...Array.from(svg.querySelectorAll('*'))].filter((element) =>
      Array.from(element.classList).some((name) => name.startsWith('gt-')),
    )
    expect(animated).toStrictEqual([])
    expect(svg.querySelector('animate')).toBeNull()
    expect(svg.querySelector('[data-tier]')).toBeNull()

    expect(scene(root).style.height).toBe('320px')
  })

  it('keeps only the "Tasks" heading in the Task_List (6.3)', () => {
    const root = renderApp(memoryStorage())
    const list = taskList(root)
    const heading = list.querySelector('#task-list-heading')
    expect(heading?.textContent).toBe('Tasks')
    expect(list.textContent).not.toContain(EMPTY_TEXT)
    expect(list.textContent).not.toContain(ADD_TEXT)
    expect(list.textContent).toBe('Tasks')
  })

  it('shows both texts without the First_Run_Hint when history exists (6.2)', () => {
    const history: DayRecord[] = [{ date: '2031-03-13', onTime: 1, late: 0, newGhosts: 0 }]
    const root = renderApp(seeded(buildState([], history)))
    const panel = emptyState(root)
    if (panel === null) throw new Error('no Empty_State')
    expect(paragraphs(panel)).toStrictEqual([EMPTY_TEXT, ADD_TEXT])
    expect(firstRunHint(root)).toBeNull()
  })

  it('is gone once a task exists, and the scene is back at 240 px (6.8)', () => {
    const root = renderApp(memoryStorage())
    expect(emptyState(root)).not.toBeNull()

    const due = instantToLocalInput(toLocalInstant(FAKE_MS + 30 * HOUR_MS))
    if (due === null) throw new Error('no local input for the due time')
    click(buttonNamed(root, 'Add task'))
    typeInto(field(root, 'Title'), 'Essay draft')
    typeInto(field(root, 'Due'), due)
    click(buttonNamed(root, 'Save'))
    expect(root.querySelector('dialog[open]')).toBeNull()

    expect(emptyState(root)).toBeNull()
    expect(firstRunHint(root)).toBeNull()
    expect(root.textContent).not.toContain(FIRST_RUN_HINT)
    expect(scene(root).style.height).toBe('240px')
  })
})

describe('Never both hints (Requirement 5.17)', () => {
  it('(a) shows the First_Run_Hint and no Fog_Hint with empty storage', () => {
    const root = renderApp(memoryStorage())
    expect(firstRunHint(root)?.textContent).toBe(FIRST_RUN_HINT)
    expect(fogHint(root)).toBeNull()
    expect(root.textContent).not.toContain(FOG_HINT)
  })

  it('(b) shows the Fog_Hint and no First_Run_Hint with one task due in 2 h and no history', () => {
    const root = renderApp(seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)])))
    expect(fogHint(root)?.textContent).toBe(FOG_HINT + ' Dismiss')
    expect(firstRunHint(root)).toBeNull()
    expect(root.textContent).not.toContain(FIRST_RUN_HINT)
  })
})
