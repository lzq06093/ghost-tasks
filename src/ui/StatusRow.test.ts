// Component tests of the Status_Row (GT-08 design "Testing Strategy"),
// rendered under StateProvider with memory storage and a fixed clock, as
// DemoTimeControl.test.ts does. Completions and demo time go through App
// and DemoTimeControl, the components that emit those intents.

import { act, createElement } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { DAY_MS, HOUR_MS } from '../domain/index.ts'
import type { AppState, DayRecord, Task } from '../domain/index.ts'
import { StateProvider, toLocalInstant } from '../state/index.ts'
import type { ClockSource } from '../state/index.ts'
import { memoryStorage, mount } from '../state/test-support.ts'
import type { MemoryStorage, Mounted } from '../state/test-support.ts'
import App from '../App.tsx'
import { DemoTimeControl } from './DemoTimeControl.tsx'
import { StatusRow } from './StatusRow.tsx'
import { buttonNamed, installDialogPolyfill } from './test-dom.ts'

// A fixed time years away from the system time.
const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const NOW = toLocalInstant(FAKE_MS)
const fakeClock: ClockSource = { now: () => FAKE_MS }
const STORAGE_KEY = 'ghost-tasks:v1'

let mounted: Mounted | null = null

beforeAll(() => {
  installDialogPolyfill()
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.unstubAllGlobals()
  history.replaceState(null, '', '/')
})

/** A task created five days before App_Now, due `offsetMs` after App_Now. */
function task(id: string, title: string, offsetMs: number): Task {
  return {
    id,
    title,
    subject: '',
    dueAt: toLocalInstant(FAKE_MS + offsetMs),
    createdAt: toLocalInstant(FAKE_MS - 5 * DAY_MS),
    completedAt: null,
  }
}

/** A Good_Day record `daysAgo` days before App_Now's Local_Date. */
function goodDay(daysAgo: number): DayRecord {
  return { date: toLocalInstant(FAKE_MS - daysAgo * DAY_MS).slice(0, 10), onTime: 1, late: 0, newGhosts: 0 }
}

function seeded(overrides: Partial<AppState>): MemoryStorage {
  const state: AppState = {
    schemaVersion: 1,
    tasks: [],
    history: [],
    soulEnergy: 70,
    energyUpdatedAt: NOW,
    ...overrides,
  }
  return memoryStorage([[STORAGE_KEY, JSON.stringify(state)]])
}

function renderRow(storage: MemoryStorage): HTMLElement {
  mounted = mount(createElement(StateProvider, { clock: fakeClock, storage }, createElement(StatusRow)))
  return mounted.container
}

/** App with the DemoTimeControl beside it, as in main.tsx. */
function renderApp(storage: MemoryStorage): HTMLElement {
  mounted = mount(
    createElement(StateProvider, { clock: fakeClock, storage }, createElement(App), createElement(DemoTimeControl)),
  )
  return mounted.container
}

function click(element: HTMLElement): void {
  act(() => {
    element.click()
  })
}

function statusRow(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[data-slot="status-row"]')
  if (found === null) throw new Error('no Status_Row')
  return found
}

function meter(root: HTMLElement): HTMLElement {
  const found = statusRow(root).querySelector<HTMLElement>('[role="meter"]')
  if (found === null) throw new Error('no Energy_Meter')
  return found
}

function energy(root: HTMLElement): number {
  return Number(meter(root).getAttribute('aria-valuenow'))
}

function fill(root: HTMLElement): HTMLElement {
  const found = meter(root).firstElementChild
  if (!(found instanceof HTMLElement)) throw new Error('no meter fill')
  return found
}

/** Elements showing a signed Energy_Feedback number such as "+10" or "-15". */
function feedbacks(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('*')).filter(
    (element) => element.children.length === 0 && /^[+-]\d+$/.test(element.textContent ?? ''),
  )
}

/** Non-empty live-region messages about Soul Energy. */
function liveMessages(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll('[role="status"], [aria-live]'))
    .map((element) => element.textContent ?? '')
    .filter((text) => text.includes('Soul Energy'))
}

function badgeText(root: HTMLElement): string | undefined {
  return Array.from(statusRow(root).querySelectorAll('span'))
    .map((element) => element.textContent ?? '')
    .find((text) => text === 'No streak yet' || /^\d+-day streak$/.test(text))
}

function stubReducedMotion(): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }))
}

describe('StatusRow (GT-08)', () => {
  it('exposes a meter named Soul Energy with range 0 to 100 and the saved value (2.1)', () => {
    const root = renderRow(seeded({ soulEnergy: 64 }))
    const element = meter(root)
    const labelId = element.getAttribute('aria-labelledby')
    expect(labelId).not.toBeNull()
    expect(document.getElementById(labelId ?? '')?.textContent).toBe('Soul Energy')
    expect(element.getAttribute('aria-valuemin')).toBe('0')
    expect(element.getAttribute('aria-valuemax')).toBe('100')
    expect(element.getAttribute('aria-valuenow')).toBe('64')
  })

  it.each([
    [0, 'No streak yet'],
    [1, '1-day streak'],
    [5, '5-day streak'],
  ])('shows the badge for streak %i as "%s" (3.1, 3.2)', (streak, text) => {
    const records = Array.from({ length: streak }, (_, index) => goodDay(streak - index))
    const root = renderRow(seeded({ history: records }))
    expect(badgeText(root)).toBe(text)
  })

  it('shows "+10" with full motion after an on-time completion with no streak bonus (5.1, 5.5)', () => {
    const root = renderApp(seeded({ soulEnergy: 70, tasks: [task('task-1', 'Essay draft', DAY_MS)] }))
    const before = energy(root)
    expect(feedbacks(root)).toHaveLength(0)

    click(buttonNamed(root, 'Complete Essay draft'))

    expect(energy(root) - before).toBe(10)
    const shown = feedbacks(root)
    expect(shown.map((element) => element.textContent)).toStrictEqual(['+10'])
    expect(shown[0].classList.contains('gt-energy-rise')).toBe(true)
    expect(fill(root).className).toContain('transition')
    expect(liveMessages(root)).toStrictEqual([`Soul Energy up 10, now ${String(energy(root))}`])
  })

  it('shows one net feedback after "+3 days" and none after Back to real time (5.2, 5.4)', () => {
    history.replaceState(null, '', '/?debug=1')
    const root = renderApp(seeded({ tasks: [task('task-1', 'Lab report', -HOUR_MS)] }))
    const before = energy(root)

    click(buttonNamed(root, '+3 days'))

    const after = energy(root)
    const net = after - before
    expect(net).not.toBe(0)
    const sign = net > 0 ? `+${String(net)}` : `-${String(-net)}`
    const direction = net > 0 ? 'up' : 'down'
    expect(feedbacks(root).map((element) => element.textContent)).toStrictEqual([sign])
    expect(liveMessages(root)).toStrictEqual([
      `Soul Energy ${direction} ${String(Math.abs(net))}, now ${String(after)}`,
    ])

    click(buttonNamed(root, 'Back to real time'))

    expect(feedbacks(root)).toHaveLength(0)
    expect(liveMessages(root)).toHaveLength(0)
  })

  it.each([
    ['empty storage', () => memoryStorage()],
    [
      'a seed whose start settlement changes Soul Energy',
      () =>
        seeded({
          soulEnergy: 70,
          energyUpdatedAt: toLocalInstant(FAKE_MS - 3 * DAY_MS),
          tasks: [task('task-1', 'Essay draft', -4 * DAY_MS)],
        }),
    ],
  ])('shows no feedback on first render with %s (5.4)', (label, storage) => {
    const root = renderApp(storage())
    if (label !== 'empty storage') expect(energy(root)).not.toBe(70)
    expect(feedbacks(root)).toHaveLength(0)
    expect(liveMessages(root)).toHaveLength(0)
  })

  it('uses gt-energy-fade and no fill transition under Reduced_Motion (5.7)', () => {
    stubReducedMotion()
    const root = renderApp(seeded({ tasks: [task('task-1', 'Essay draft', DAY_MS)] }))

    click(buttonNamed(root, 'Complete Essay draft'))

    const shown = feedbacks(root)
    expect(shown).toHaveLength(1)
    expect(shown[0].classList.contains('gt-energy-fade')).toBe(true)
    expect(shown[0].classList.contains('gt-energy-rise')).toBe(false)
    expect(fill(root).className).not.toContain('transition')
  })

  it('uses the same calm motion with 13 overdue tasks (5.8)', () => {
    const overdue = Array.from({ length: 13 }, (_, index) =>
      task(`task-${String(index + 1)}`, `Task ${String(index + 1)}`, -HOUR_MS),
    )
    const root = renderApp(seeded({ tasks: [...overdue, task('task-14', 'Essay draft', DAY_MS)] }))

    click(buttonNamed(root, 'Complete Essay draft'))

    const shown = feedbacks(root)
    expect(shown).toHaveLength(1)
    expect(shown[0].classList.contains('gt-energy-fade')).toBe(true)
    expect(shown[0].classList.contains('gt-energy-rise')).toBe(false)
    expect(fill(root).className).not.toContain('transition')
  })
})
