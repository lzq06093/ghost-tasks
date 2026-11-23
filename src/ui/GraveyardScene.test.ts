// Component tests of the Graveyard_Scene inside App (GT-07 design "Testing
// Strategy", Requirement 11.3), with a fake clock and memory storage as in
// App.test.ts. The Leaving_Ghost and tier change cases also use Vitest's
// fake timers for the exit and crossfade timers.

import { act, createElement } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DAY_MS, HOUR_MS, addTask, createInitialState, deriveGhosts } from '../domain/index.ts'
import type { AppState, NewTaskInput } from '../domain/index.ts'
import { StateProvider, toLocalInstant } from '../state/index.ts'
import type { ClockSource } from '../state/index.ts'
import { memoryStorage, mount } from '../state/test-support.ts'
import type { MemoryStorage, Mounted } from '../state/test-support.ts'
import App from '../App.tsx'
import { CARD, CARD_HIGHLIGHTED } from './classes.ts'
import { DemoTimeControl } from './DemoTimeControl.tsx'
import { animationSubscriberCount } from './flame-loop.ts'
import { buttonNamed, installDialogPolyfill } from './test-dom.ts'

// A fixed time years away from the system time, so a stray Date.now() read shows up.
const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const NOW = toLocalInstant(FAKE_MS)
const fakeClock: ClockSource = { now: () => FAKE_MS }
const STORAGE_KEY = 'ghost-tasks:v1'

let mounted: Mounted | null = null

/** Input for the domain addTask, due `offsetMs` after FAKE_MS. */
function input(id: string, title: string, offsetMs: number): NewTaskInput {
  return { id, title, subject: 'Biology', dueAt: toLocalInstant(FAKE_MS + offsetMs) }
}

/** Tasks added five days before App_Now, in list order, so they may be overdue by now. */
function buildState(items: readonly NewTaskInput[]): AppState {
  const before = toLocalInstant(FAKE_MS - 5 * DAY_MS)
  let state = createInitialState(before)
  for (const item of items) state = addTask(state, item, before)
  return state
}

function seeded(state: AppState): MemoryStorage {
  return memoryStorage([[STORAGE_KEY, JSON.stringify(state)]])
}

/** App, optionally with the DemoTimeControl beside it as in main.tsx. */
function renderApp(storage: MemoryStorage, withDemoControl = false): HTMLElement {
  const children = withDemoControl ? [createElement(App), createElement(DemoTimeControl)] : [createElement(App)]
  mounted = mount(createElement(StateProvider, { clock: fakeClock, storage }, ...children))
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

function ghostButtons(root: HTMLElement): HTMLButtonElement[] {
  // The one-time Fog_Hint is a button too, but not a ghost.
  return Array.from(scene(root).querySelectorAll('button:not([data-part="fog-hint"])'))
}

function names(buttons: readonly HTMLButtonElement[]): (string | null)[] {
  return buttons.map((button) => button.getAttribute('aria-label'))
}

function slots(buttons: readonly HTMLButtonElement[]): (string | undefined)[] {
  return buttons.map((button) => button.dataset.slot)
}

/** Elements reached by Tab, in document order (no positive tabindex is used in the app). */
function tabbables(root: HTMLElement): HTMLElement[] {
  const candidates = root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]')
  return Array.from(candidates).filter(
    (element) => !element.hasAttribute('disabled') && element.getAttribute('tabindex') !== '-1',
  )
}

/** The open Task_Card whose title (its first paragraph) is `title`. */
function openCard(root: HTMLElement, title: string): HTMLLIElement {
  const found = Array.from(root.querySelectorAll<HTMLLIElement>('section > ul > li')).find(
    (li) => li.querySelector('p')?.textContent === title,
  )
  if (found === undefined) throw new Error(`no open card titled "${title}"`)
  return found
}

/** Ids referenced as url(#id) by any attribute of `element` or its descendants. */
function referencedIds(element: Element): string[] {
  const found: string[] = []
  for (const el of [element, ...Array.from(element.querySelectorAll('*'))]) {
    for (const attribute of Array.from(el.attributes)) {
      for (const match of attribute.value.matchAll(/url\(#([^)]+)\)/g)) found.push(match[1])
    }
  }
  return found
}

/** Leaving_Ghosts of the scene: the exits still on screen. */
function leavingGhosts(root: HTMLElement): HTMLElement[] {
  return Array.from(scene(root).querySelectorAll<HTMLElement>('[data-leaving]'))
}

/** Tiers of the figures inside a ghost button, in document order. */
function figureTiers(button: HTMLElement): (string | undefined)[] {
  return Array.from(button.querySelectorAll<HTMLElement>('[data-tier]')).map((span) => span.dataset.tier)
}

/** Moves the fake timers on by `ms`, inside act so React applies the updates. */
function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

/** Checks that a Leaving_Ghost takes no taps, no focus and no place in the accessibility tree (7.3). */
function expectNotInteractive(ghost: HTMLElement): void {
  expect(ghost.tagName).toBe('DIV')
  expect(ghost.closest('button')).toBeNull()
  expect(ghost.hasAttribute('inert')).toBe(true)
  expect(ghost.getAttribute('aria-hidden')).toBe('true')
  expect(ghost.classList.contains('pointer-events-none')).toBe(true)
  expect(ghost.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0)
  expect(ghost.textContent).toBe('')
}

beforeAll(() => {
  installDialogPolyfill()
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
  document.body.replaceChildren()
  window.history.replaceState(null, '', '/')
})

describe('Graveyard_Scene in the Task_Screen', () => {
  it('adds a Scene_Ghost for each task that becomes overdue after a demo time advance (2.1, 2.2, 2.3)', () => {
    window.history.replaceState(null, '', '/?debug=1')
    const storage = seeded(
      buildState([
        input('soon', 'Lab report', 2 * HOUR_MS),
        input('later', 'Essay draft', 30 * HOUR_MS),
        input('far', 'Read chapter 4', 5 * DAY_MS),
      ]),
    )
    const root = renderApp(storage, true)

    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, no ghosts')
    expect(ghostButtons(root)).toHaveLength(0)

    // App_Now 24 hours on: "Lab report" is 22 hours overdue.
    click(buttonNamed(root, '+1 day'))
    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, 1 ghost')
    expect(names(ghostButtons(root))).toStrictEqual(['Lab report, 22 hours overdue'])
    expect(slots(ghostButtons(root))).toStrictEqual(['0'])

    // 48 hours on: a second ghost appears without a reload, and the first keeps its slot.
    click(buttonNamed(root, '+1 day'))
    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, 2 ghosts')
    expect(names(ghostButtons(root))).toStrictEqual([
      'Lab report, 1 day overdue',
      'Essay draft, 18 hours overdue',
    ])
    expect(slots(ghostButtons(root))).toStrictEqual(['0', '1'])
  })

  it('names each ghost like its card and puts the ghosts in the tab order before the Task_List (1.1, 1.7, 10.1, 10.2)', () => {
    const state = buildState([
      input('essay', 'Essay draft', -80 * HOUR_MS),
      input('lab', 'Lab report', -2 * HOUR_MS),
      input('cards', 'Flash cards', -30 * HOUR_MS),
      input('reading', 'Read chapter 4', DAY_MS),
    ])
    const root = renderApp(seeded(state))
    const group = scene(root)
    const buttons = ghostButtons(root)

    // The scene sits between the heading and the empty status row slot. Since
    // GT-09 the heading is in a header row, followed by the Storage_Notice and
    // the Overdue_Announcer, so the order is checked in the document.
    const heading = root.querySelector('h1')
    if (heading === null) throw new Error('no heading')
    expect(heading.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(group.nextElementSibling?.getAttribute('data-slot')).toBe('status-row')
    expect(group.getAttribute('aria-label')).toBe('Graveyard, 3 ghosts')
    // Three ghosts fill one row, so the scene has the one-row height at 328 px (D30).
    expect(group.style.height).toBe('240px')

    // One button per Ghost, in State_Context order, slots from the ids alone.
    const ghosts = deriveGhosts(state.tasks, NOW)
    expect(ghosts.map((ghost) => ghost.taskId)).toStrictEqual(['essay', 'lab', 'cards'])
    expect(names(buttons)).toStrictEqual([
      'Essay draft, 3 days overdue',
      'Lab report, 2 hours overdue',
      'Flash cards, 1 day overdue',
    ])
    expect(slots(buttons)).toStrictEqual(['0', '1', '2'])

    // Each Ghost_Name is the card title plus the card's Status_Text.
    const cards = Array.from(root.querySelectorAll<HTMLLIElement>('section > ul > li'))
    for (const button of buttons) {
      const [title, status] = (button.getAttribute('aria-label') ?? '').split(', ')
      const card = cards.find((li) => li.querySelector('p')?.textContent === title)
      expect(card?.textContent).toContain(status)
    }

    // Native buttons, with the figure and the backdrop hidden from assistive technology.
    for (const button of buttons) {
      expect(button.type).toBe('button')
      expect(button.hasAttribute('tabindex')).toBe(false)
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    }
    const backdrop = group.querySelector(':scope > svg')
    expect(backdrop?.getAttribute('aria-hidden')).toBe('true')

    // Tab order: the ghosts first, then the Task_List.
    const order = tabbables(root)
    const positions = order.slice(0, 3).map((element) => buttons.findIndex((button) => button === element))
    expect(positions).toStrictEqual([0, 1, 2])
    expect(order[3].closest('section')).not.toBeNull()
    expect(order[3].getAttribute('aria-label')).toBe('Complete Essay draft')
  })

  it('shows a hidden still Card_Ghost beside the Status_Text of each haunted card, and every figure owns its ids (3.8, 6.1, 6.2, 10.6)', () => {
    const state = buildState([
      input('essay', 'Essay draft', -80 * HOUR_MS),
      input('cards', 'Flash cards', -30 * HOUR_MS),
      input('lab', 'Lab report', -2 * HOUR_MS),
      input('reading', 'Read chapter 4', DAY_MS),
    ])
    const root = renderApp(seeded(state))

    const haunted = [
      { title: 'Essay draft', status: '3 days overdue', kind: 'wraith', height: '40px' },
      { title: 'Flash cards', status: '1 day overdue', kind: 'phantom', height: '36px' },
      { title: 'Lab report', status: '2 hours overdue', kind: 'wisp', height: '32px' },
    ]
    for (const { title, status, kind, height } of haunted) {
      const card = openCard(root, title)
      // The overdue time stays written on the card (10.6).
      const texts = Array.from(card.querySelectorAll('p')).map((p) => p.textContent)
      expect(texts).toContain(status)

      // One Card_Ghost of the task's Tier: hidden, still, without text or focusable parts (6.1, 6.2).
      const ghosts = card.querySelectorAll<HTMLElement>('[data-card-ghost]')
      expect(ghosts).toHaveLength(1)
      const ghost = ghosts[0]
      expect(ghost.dataset.cardGhost).toBe(kind)
      expect(ghost.getAttribute('aria-hidden')).toBe('true')
      expect(ghost.style.height).toBe(height)
      expect(ghost.textContent).toBe('')
      expect(ghost.querySelectorAll('.gt-anim')).toHaveLength(0)
      expect(ghost.querySelectorAll('button, a, input, [tabindex]')).toHaveLength(0)
      expect(ghost.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')

      // D31: the check circle first, then the Edit and Delete pills; no Complete pill text.
      const buttons = Array.from(card.querySelectorAll('button'))
      expect(buttons.map((button) => button.getAttribute('aria-label'))).toStrictEqual([
        `Complete ${title}`,
        `Edit ${title}`,
        `Delete ${title}`,
      ])
      expect(buttons[0].textContent).toBe('')
      expect(card.textContent).not.toContain('Complete')
    }
    // A task that is not overdue has no Card_Ghost.
    expect(openCard(root, 'Read chapter 4').querySelector('[data-card-ghost]')).toBeNull()

    // Three Scene_Ghost figures and three Card_Ghost figures, each with its own
    // gradients and filters, referring only to its own ids (3.8).
    const figures = Array.from(root.querySelectorAll('svg[viewBox="0 0 120 160"]'))
    expect(figures).toHaveLength(6)
    const all: string[] = []
    for (const figure of figures) {
      const defined = Array.from(figure.querySelectorAll('[id]')).map((el) => el.id)
      expect(figure.querySelectorAll('linearGradient, radialGradient').length).toBeGreaterThan(0)
      expect(figure.querySelectorAll('filter').length).toBeGreaterThan(0)
      for (const id of defined) expect(id).toMatch(/^gt-[A-Za-z0-9-]+$/)
      const own = new Set(defined)
      const references = referencedIds(figure)
      expect(references.length).toBeGreaterThan(0)
      for (const id of references) expect(own.has(id)).toBe(true)
      all.push(...defined)
    }
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('Leaving_Ghosts and tier changes (GT-07 9.2)', () => {
  it('keeps a completed Phantom as a Leaving_Ghost in its slot that plays its Dissolve and is removed after 2.2 s (7.1, 7.3, 7.6)', () => {
    vi.useFakeTimers()
    const storage = seeded(
      buildState([input('lab', 'Lab report', -30 * HOUR_MS), input('quiz', 'Quiz prep', -2 * HOUR_MS)]),
    )
    const root = renderApp(storage)
    expect(names(ghostButtons(root))).toStrictEqual(['Lab report, 1 day overdue', 'Quiz prep, 2 hours overdue'])

    click(buttonNamed(root, 'Complete Lab report'))

    // The other ghost stays live; the completed one is no longer named or counted.
    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, 1 ghost')
    expect(names(ghostButtons(root))).toStrictEqual(['Quiz prep, 2 hours overdue'])
    const [leaving] = leavingGhosts(root)
    expect(leavingGhosts(root)).toHaveLength(1)
    expectNotInteractive(leaving)
    expect(leaving.dataset.leaving).toBe('dissolve')
    expect(leaving.dataset.slot).toBe('0')
    expect(leaving.querySelector('[data-dissolve]')?.getAttribute('data-dissolve')).toBe('phantom')
    expect(leaving.querySelector('[data-expression]')?.getAttribute('data-expression')).toBe('pout')

    // The pout turns calm at 0.4 s (7.6).
    advance(400)
    expect(leaving.querySelector('[data-expression]')?.getAttribute('data-expression')).toBe('calm')

    // Still on screen just before 2.2 s, gone at 2.2 s.
    advance(1799)
    expect(leavingGhosts(root)).toStrictEqual([leaving])
    advance(1)
    expect(leavingGhosts(root)).toHaveLength(0)
    expect(names(ghostButtons(root))).toStrictEqual(['Quiz prep, 2 hours overdue'])
    expect(slots(ghostButtons(root))).toStrictEqual(['1'])
  })

  it('fades the ghost of a deleted task out within 300 ms with no Dissolve (7.2, 7.3)', () => {
    vi.useFakeTimers()
    const root = renderApp(seeded(buildState([input('essay', 'Essay draft', -80 * HOUR_MS)])))
    expect(ghostButtons(root)).toHaveLength(1)

    click(buttonNamed(root, 'Delete Essay draft'))
    click(buttonNamed(root, 'Delete'))

    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, no ghosts')
    expect(ghostButtons(root)).toHaveLength(0)
    const [leaving] = leavingGhosts(root)
    expect(leavingGhosts(root)).toHaveLength(1)
    expectNotInteractive(leaving)
    expect(leaving.dataset.leaving).toBe('fade')
    expect(scene(root).querySelector('[data-dissolve]')).toBeNull()
    expect(leaving.querySelector('.gt-fade-out')).not.toBeNull()

    advance(299)
    expect(leavingGhosts(root)).toHaveLength(1)
    advance(1)
    expect(leavingGhosts(root)).toHaveLength(0)
  })

  it('keeps a completed Wraith as a Leaving_Ghost that is dragged away by four chains and removed after 4.5 s (7.1, 7.3, 7.7 to 7.11)', () => {
    vi.useFakeTimers()
    const root = renderApp(seeded(buildState([input('essay', 'Essay draft', -80 * HOUR_MS)])))
    expect(names(ghostButtons(root))).toStrictEqual(['Essay draft, 3 days overdue'])

    click(buttonNamed(root, 'Complete Essay draft'))

    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, no ghosts')
    const [leaving] = leavingGhosts(root)
    expect(leavingGhosts(root)).toHaveLength(1)
    expectNotInteractive(leaving)
    expect(leaving.dataset.leaving).toBe('dissolve')
    expect(leaving.dataset.slot).toBe('0')
    expect(leaving.querySelector('[data-dissolve]')?.getAttribute('data-dissolve')).toBe('wraith')
    // The box holds its float, so the crack stays still in the ground.
    expect(leaving.parentElement?.classList.contains('gt-float-hold')).toBe(true)

    // One crack, and four chains, two from each half of the crack: straight
    // approaches behind the body and front bands inside the figure.
    expect(leaving.querySelectorAll('[data-part="crack"]')).toHaveLength(1)
    const sides = (attribute: string): (string | null)[] =>
      Array.from(leaving.querySelectorAll(`[${attribute}]`)).map((g) => g.getAttribute(attribute))
    expect(sides('data-chain-approach')).toStrictEqual(['left', 'right', 'left', 'right'])
    expect(sides('data-chain-band')).toStrictEqual(['left', 'right', 'left', 'right'])
    const figure = leaving.querySelector('svg[viewBox="0 0 120 160"]')
    expect(figure?.querySelectorAll('[data-chain-band]')).toHaveLength(4)
    expect(figure?.querySelectorAll('[data-chain-band] .gt-wraith-link').length).toBeGreaterThan(20)

    // Angry until the chains tighten at 1.1 s, then panic.
    const face = (): string | null | undefined => leaving.querySelector('[data-expression]')?.getAttribute('data-expression')
    expect(face()).toBe('angry')
    advance(1099)
    expect(face()).toBe('angry')
    advance(1)
    expect(face()).toBe('panic')

    // Still on screen at 4.4 s and just before 4.5 s, gone at 4.5 s.
    advance(3300)
    expect(leavingGhosts(root)).toStrictEqual([leaving])
    advance(99)
    expect(leavingGhosts(root)).toStrictEqual([leaving])
    advance(1)
    expect(leavingGhosts(root)).toHaveLength(0)
    expect(scene(root).querySelector('[data-dissolve]')).toBeNull()
  })

  it('plays one Dissolve per task when two Wraith tasks are completed close together (7.4)', () => {
    vi.useFakeTimers()
    const root = renderApp(
      seeded(
        buildState([input('essay', 'Essay draft', -80 * HOUR_MS), input('physics', 'Physics problems', -100 * HOUR_MS)]),
      ),
    )
    expect(slots(ghostButtons(root))).toStrictEqual(['0', '1'])

    click(buttonNamed(root, 'Complete Essay draft'))
    advance(300)
    click(buttonNamed(root, 'Complete Physics problems'))

    // Two Leaving_Ghosts in their own slots, each with its own crack and chains.
    const leaving = leavingGhosts(root)
    expect(leaving.map((ghost) => ghost.dataset.slot)).toStrictEqual(['0', '1'])
    for (const ghost of leaving) {
      expect(ghost.querySelector('[data-dissolve]')?.getAttribute('data-dissolve')).toBe('wraith')
      expect(ghost.querySelectorAll('[data-part="crack"]')).toHaveLength(1)
      expect(ghost.querySelectorAll('[data-chain-band]')).toHaveLength(4)
    }
    const faces = (): (string | null | undefined)[] =>
      leavingGhosts(root).map((ghost) => ghost.querySelector('[data-expression]')?.getAttribute('data-expression'))

    // Each Dissolve runs on its own timeline: 1.1 s after the first one started, only it panics.
    advance(800)
    expect(faces()).toStrictEqual(['panic', 'angry'])
    advance(300)
    expect(faces()).toStrictEqual(['panic', 'panic'])

    // The first is removed 4.5 s after its start, the second 0.3 s later.
    advance(3099)
    expect(leavingGhosts(root).map((ghost) => ghost.dataset.slot)).toStrictEqual(['0', '1'])
    advance(1)
    expect(leavingGhosts(root).map((ghost) => ghost.dataset.slot)).toStrictEqual(['1'])
    advance(299)
    expect(leavingGhosts(root)).toHaveLength(1)
    advance(1)
    expect(leavingGhosts(root)).toHaveLength(0)
  })

  it('changes the Tier of a ghost in place with a 400 ms crossfade (2.8)', () => {
    window.history.replaceState(null, '', '/?debug=1')
    vi.useFakeTimers()
    const root = renderApp(seeded(buildState([input('lab', 'Lab report', -20 * HOUR_MS)])), true)
    const [button] = ghostButtons(root)
    expect(figureTiers(button)).toStrictEqual(['wisp'])

    // 44 hours overdue: a Phantom now, in the same button and slot.
    click(buttonNamed(root, '+1 day'))
    expect(ghostButtons(root)).toStrictEqual([button])
    expect(button.dataset.slot).toBe('0')
    expect(button.getAttribute('aria-label')).toBe('Lab report, 1 day overdue')
    expect(figureTiers(button)).toStrictEqual(['wisp', 'phantom'])
    expect(button.querySelector('[data-tier="wisp"]')?.classList.contains('gt-tier-out')).toBe(true)
    expect(button.querySelector('[data-tier="phantom"]')?.classList.contains('gt-tier-in')).toBe(true)

    advance(399)
    expect(figureTiers(button)).toStrictEqual(['wisp', 'phantom'])
    advance(1)
    expect(figureTiers(button)).toStrictEqual(['phantom'])
    expect(leavingGhosts(root)).toHaveLength(0)
  })
})

describe('Tap easter egg (GT-07 11.1)', () => {
  it('reacts to three taps without touching AppState, glows the linked card for 1.2 s and ignores a tap during the burst (8.1 to 8.9)', () => {
    vi.useFakeTimers()
    const storage = seeded(
      buildState([input('lab', 'Lab report', -30 * HOUR_MS), input('quiz', 'Quiz prep', -2 * HOUR_MS)]),
    )
    const root = renderApp(storage)
    const savesBefore = storage.setItemCalls
    const storedBefore = storage.peek(STORAGE_KEY)
    const [ghost] = ghostButtons(root)
    expect(ghost.getAttribute('aria-label')).toBe('Lab report, 1 day overdue')

    const phase = (): string | undefined => ghost.dataset.egg
    const face = (): string | null | undefined =>
      ghost.querySelector('[data-expression]')?.getAttribute('data-expression')
    const motion = (): string => ghost.querySelector('[data-part="egg-motion"]')?.className ?? ''
    const blobs = (): HTMLElement[] => Array.from(ghost.querySelectorAll<HTMLElement>('[data-part="egg-blob"]'))
    const glowing = (): string[] =>
      ['Lab report', 'Quiz prep'].filter((title) => openCard(root, title).className === CARD_HIGHLIGHTED)

    expect([phase(), face(), glowing()]).toStrictEqual(['idle', 'pout', []])
    expect(openCard(root, 'Lab report').className).toBe(CARD)

    // Tap 1: surprised face and a jelly squash; the card glows, nothing opens (8.2, 8.7).
    click(ghost)
    expect([phase(), face()]).toStrictEqual(['react1', 'oh'])
    expect(motion()).toContain('gt-egg-jelly')
    expect(glowing()).toStrictEqual(['Lab report'])
    expect(document.querySelector('dialog[open]')).toBeNull()
    advance(850)
    expect([phase(), face()]).toStrictEqual(['idle', 'pout'])

    // Tap 2: puffed cheeks and a wobble (8.3).
    click(ghost)
    expect([phase(), face()]).toStrictEqual(['react2', 'huff'])
    expect(motion()).toContain('gt-egg-wobble')
    advance(300)

    // Tap 3: the body pops and 14 blobs fly out (8.4); the glow starts again.
    click(ghost)
    expect(phase()).toBe('burst')
    expect(motion()).toContain('gt-egg-burst')
    expect(blobs()).toHaveLength(14)
    expect(blobs().every((blob) => blob.classList.contains('gt-egg-blob-out'))).toBe(true)
    expect(glowing()).toStrictEqual(['Lab report'])

    // Tap 4 during the burst is ignored: no new reaction and no new glow (8.5, D11).
    advance(200)
    click(ghost)
    expect(phase()).toBe('burst')

    // The blobs fly back together, then the ghost is angry and bigger for 2 s.
    advance(300)
    expect(phase()).toBe('merge')
    expect(motion()).toContain('gt-egg-hidden')
    expect(blobs().every((blob) => blob.classList.contains('gt-egg-blob-in'))).toBe(true)
    advance(450)
    expect([phase(), face()]).toStrictEqual(['angry', 'angry'])
    expect(motion()).toContain('gt-egg-angry')
    expect(blobs()).toHaveLength(0)

    // The glow ends 1.2 s after tap 3, so the ignored tap 4 did not restart it.
    advance(249)
    expect(glowing()).toStrictEqual(['Lab report'])
    advance(1)
    expect(glowing()).toStrictEqual([])
    expect(openCard(root, 'Lab report').className).toBe(CARD)

    // 2 s after the merge the ghost is back to normal and the count is 0 (8.4).
    advance(1749)
    expect(phase()).toBe('angry')
    advance(1)
    expect([phase(), face()]).toStrictEqual(['idle', 'pout'])
    expect(motion()).not.toContain('gt-egg')
    click(ghost)
    expect(face()).toBe('oh')

    // 3 s without a tap reset the count: the next tap is tap 1 again (8.6).
    advance(3000)
    click(ghost)
    expect([phase(), face()]).toStrictEqual(['react1', 'oh'])

    // No visible counter, no AppState change, no save (8.8, 8.9).
    expect(ghost.textContent).toBe('')
    expect(storage.setItemCalls).toBe(savesBefore)
    expect(storage.peek(STORAGE_KEY)).toBe(storedBefore)
    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, 2 ghosts')
    expect(names(ghostButtons(root))).toStrictEqual(['Lab report, 1 day overdue', 'Quiz prep, 2 hours overdue'])
  })
})

// --- Busy_Mode and Reduced_Motion (GT-07 11.2) ------------------------------------

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/**
 * A stand-in for the MediaQueryList that window.matchMedia returns: jsdom has
 * no matchMedia. `set` changes the answer and fires `change` like a browser
 * does when the user changes the system setting.
 */
class FakeMediaQueryList extends EventTarget {
  readonly media: string
  matches: boolean

  constructor(media: string, matches: boolean) {
    super()
    this.media = media
    this.matches = matches
  }

  set(matches: boolean): void {
    act(() => {
      this.matches = matches
      this.dispatchEvent(new Event('change'))
    })
  }
}

/** Installs window.matchMedia answering the reduced-motion query with `query`, and no to every other query. */
function stubMatchMedia(query: FakeMediaQueryList): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (media: string) => (media === query.media ? query : new FakeMediaQueryList(media, false)),
  })
}

/** The floating (or still) slot box around a ghost button or Leaving_Ghost. */
function slotBox(element: HTMLElement): HTMLElement {
  const box = element.parentElement
  if (box === null) throw new Error('ghost without a slot box')
  return box
}

/** Width in px of the figure span of `tier` inside a ghost button. */
function figureWidth(button: HTMLElement, tier: string): number {
  const span = button.querySelector<HTMLElement>(`[data-tier="${tier}"]`)
  if (span === null) throw new Error(`no ${tier} figure`)
  return Number.parseFloat(span.style.width)
}

/** The looping Aura motions of a live figure: twinkling stars, rising sparks, the orbit arc. */
const LOOPING_PARTS = '.gt-twinkle, .gt-spark, .gt-orbit'

describe('Busy_Mode and Reduced_Motion (GT-07 11.2)', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia')
  })

  it('turns busy with 13 ghosts: 0.7 size, still flames, no Aura, no frame-loop work, float only, and back without a reload (9.1, 9.2, 9.3, 9.7, 10.4)', () => {
    window.history.replaceState(null, '', '/?debug=1')
    vi.useFakeTimers()
    const items: NewTaskInput[] = []
    for (let n = 1; n <= 12; n += 1) items.push(input(`w${n}`, `Task ${n}`, -96 * HOUR_MS))
    items.push(input('soon', 'Quiz prep', 2 * HOUR_MS))
    const root = renderApp(seeded(buildState(items)), true)

    // 12 Wraiths: the normal grid, live figures on the shared frame loop.
    expect(ghostButtons(root)).toHaveLength(12)
    expect(scene(root).dataset.mode).toBe('full')
    expect(scene(root).classList.contains('gt-mode-full')).toBe(true)
    expect(animationSubscriberCount()).toBeGreaterThan(0)
    const first = buttonNamed(root, 'Task 1, 4 days overdue')
    const fullWidth = figureWidth(first, 'wraith')
    expect(first.querySelectorAll(LOOPING_PARTS).length).toBeGreaterThan(0)
    expect(first.querySelector('svg[viewBox="0 0 120 160"]')?.querySelectorAll(':scope > path')).toHaveLength(4)

    // A day later "Quiz prep" is overdue too: 13 ghosts switch the scene to Busy_Mode at once.
    click(buttonNamed(root, '+1 day'))
    const buttons = ghostButtons(root)
    expect(buttons).toHaveLength(13)
    expect(scene(root).getAttribute('aria-label')).toBe('Graveyard, 13 ghosts')
    expect(scene(root).dataset.mode).toBe('busy')
    expect(scene(root).classList.contains('gt-mode-busy')).toBe(true)
    expect(scene(root).style.height).toBe('300px')

    // No per-frame script work: every figure is still (9.3).
    expect(animationSubscriberCount()).toBe(0)
    const busyFirst = buttonNamed(root, 'Task 1, 5 days overdue')
    expect(figureWidth(busyFirst, 'wraith')).toBeCloseTo(0.7 * fullWidth, 6)
    for (const button of buttons) {
      // Only the CSS float moves (9.1).
      expect(slotBox(button).classList.contains('gt-float')).toBe(true)
      expect(button.querySelectorAll(LOOPING_PARTS)).toHaveLength(0)
      // No Aura: the four stars and the sparks are the figure's only top-level paths and
      // circles besides the glow spot, and none are drawn.
      const figure = button.querySelector('svg[viewBox="0 0 120 160"]')
      expect(figure?.querySelectorAll(':scope > path')).toHaveLength(0)
      expect(figure?.querySelectorAll(':scope > circle')).toHaveLength(1)
      // Tap target of at least 24 x 24 px (10.4).
      expect(Number.parseFloat(slotBox(button).style.width)).toBeGreaterThanOrEqual(24)
      expect(Number.parseFloat(slotBox(button).style.height)).toBeGreaterThanOrEqual(24)
    }

    // Tap reactions still play (9.2).
    click(busyFirst)
    expect(busyFirst.dataset.egg).toBe('react1')
    expect(busyFirst.querySelector('[data-part="egg-motion"]')?.className).toContain('gt-egg-jelly')

    // A completion still plays its Dissolve, with still flames; the Leaving_Ghost keeps the scene busy.
    click(buttonNamed(root, 'Complete Task 2'))
    const [leaving] = leavingGhosts(root)
    expect(leaving.querySelector('[data-dissolve]')?.getAttribute('data-dissolve')).toBe('wraith')
    expect(scene(root).dataset.mode).toBe('busy')
    expect(animationSubscriberCount()).toBe(0)

    // When the Dissolve ends, 12 ghosts are left: the full mode returns without a reload (9.7).
    advance(4500)
    expect(leavingGhosts(root)).toHaveLength(0)
    expect(ghostButtons(root)).toHaveLength(12)
    expect(scene(root).dataset.mode).toBe('full')
    expect(animationSubscriberCount()).toBeGreaterThan(0)
    expect(figureWidth(busyFirst, 'wraith')).toBeCloseTo(fullWidth, 6)
  })

  it('shows one still frame under Reduced_Motion, reacts to taps with the face only, fades a completed ghost out in 300 ms and follows a setting change (9.4 to 9.7)', () => {
    vi.useFakeTimers()
    const query = new FakeMediaQueryList(REDUCED_MOTION_QUERY, true)
    stubMatchMedia(query)
    const root = renderApp(
      seeded(buildState([input('lab', 'Lab report', -30 * HOUR_MS), input('quiz', 'Quiz prep', -2 * HOUR_MS)])),
    )

    // Every ghost is still there with its Tier; nothing moves (9.4).
    const group = scene(root)
    expect(group.dataset.mode).toBe('reduced')
    expect(group.className).not.toContain('transition-[height]')
    expect(names(ghostButtons(root))).toStrictEqual(['Lab report, 1 day overdue', 'Quiz prep, 2 hours overdue'])
    expect(ghostButtons(root).map((button) => figureTiers(button))).toStrictEqual([['phantom'], ['wisp']])
    expect(animationSubscriberCount()).toBe(0)
    for (const button of ghostButtons(root)) {
      expect(slotBox(button).classList.contains('gt-float')).toBe(false)
      expect(button.querySelectorAll(`${LOOPING_PARTS}, .gt-appear`)).toHaveLength(0)
      // The appear is a plain 300 ms fade (9.6).
      expect(button.querySelector('[data-tier]')?.classList.contains('gt-fade-in')).toBe(true)
    }
    // The overdue text stays on the card.
    expect(openCard(root, 'Lab report').textContent).toContain('1 day overdue')

    // Taps change only the face: no squash, wobble or burst; tap 3 is angry at once (9.5).
    const [lab] = ghostButtons(root)
    const face = (): string | null | undefined => lab.querySelector('[data-expression]')?.getAttribute('data-expression')
    const motion = (): string => lab.querySelector('[data-part="egg-motion"]')?.className ?? ''
    click(lab)
    expect([lab.dataset.egg, face()]).toStrictEqual(['react1', 'oh'])
    click(lab)
    expect([lab.dataset.egg, face()]).toStrictEqual(['react2', 'huff'])
    click(lab)
    expect([lab.dataset.egg, face()]).toStrictEqual(['angry', 'angry'])
    expect(motion()).not.toContain('gt-egg')
    expect(lab.querySelectorAll('[data-part="egg-blob"]')).toHaveLength(0)
    advance(2000)
    expect([lab.dataset.egg, face()]).toStrictEqual(['idle', 'pout'])

    // Completing the Phantom fades it out in 300 ms instead of its 2.2 s Dissolve (9.6).
    click(buttonNamed(root, 'Complete Lab report'))
    const [leaving] = leavingGhosts(root)
    expect(leaving.dataset.leaving).toBe('dissolve')
    expect(leaving.querySelector('[data-dissolve]')).toBeNull()
    expect(leaving.querySelector('.gt-fade-out')).not.toBeNull()
    expect(slotBox(leaving).classList.contains('gt-float')).toBe(false)
    expect(animationSubscriberCount()).toBe(0)
    advance(299)
    expect(leavingGhosts(root)).toStrictEqual([leaving])
    advance(1)
    expect(leavingGhosts(root)).toHaveLength(0)

    // The user turns Reduced_Motion off: the scene animates again without a reload (9.7).
    query.set(false)
    expect(scene(root).dataset.mode).toBe('full')
    expect(animationSubscriberCount()).toBeGreaterThan(0)
    const [quiz] = ghostButtons(root)
    expect(slotBox(quiz).classList.contains('gt-float')).toBe(true)
  })
})
