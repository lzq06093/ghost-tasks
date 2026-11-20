import { act, createElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { DAY_MS } from '../domain/index.ts'
import { StateProvider, toLocalInstant } from '../state/index.ts'
import type { ClockSource } from '../state/index.ts'
import { memoryStorage, mount } from '../state/test-support.ts'
import type { Mounted } from '../state/test-support.ts'
import { DemoPill, DemoTimeControl } from './DemoTimeControl.tsx'

// A fixed time years away from the system time.
const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const fakeClock: ClockSource = { now: () => FAKE_MS }

let mounted: Mounted | null = null

/** The panel and the DemoPill, which App places in its header row (GT-09 D9). */
function renderControl(): Mounted {
  mounted = mount(
    createElement(
      StateProvider,
      { clock: fakeClock, storage: memoryStorage() },
      createElement(DemoPill),
      createElement(DemoTimeControl),
    ),
  )
  return mounted
}

function appTimeText(ms: number): string {
  const now = toLocalInstant(ms)
  return `App time: ${now.slice(0, 16).replace('T', ' ')} ${now.slice(-6)}`
}

function button(container: HTMLElement, label: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll('button')).find(
    (element) => element.textContent === label,
  )
  if (found === undefined) throw new Error(`no button "${label}"`)
  return found
}

function hasBadge(container: HTMLElement): boolean {
  return Array.from(container.querySelectorAll('span')).some(
    (element) => element.textContent === 'Demo time',
  )
}

afterEach(() => {
  mounted?.unmount()
  mounted = null
  history.replaceState(null, '', '/')
})

describe('DemoTimeControl (7.1 to 7.5)', () => {
  it('opens with debug=1, moves App time by one day on "+1 day" and shows the badge', () => {
    history.replaceState(null, '', '/?debug=1')
    const { container } = renderControl()

    const panel = container.querySelector('section[aria-label="Demo time control"]')
    expect(panel).not.toBeNull()
    expect(container.textContent).toContain(appTimeText(FAKE_MS))
    expect(hasBadge(container)).toBe(false)

    act(() => {
      button(container, '+1 day').click()
    })

    expect(container.textContent).toContain(appTimeText(FAKE_MS + DAY_MS))
    expect(hasBadge(container)).toBe(true)
  })

  it('renders nothing when closed at real time, opens with Alt+Shift+T and closes with Escape', () => {
    const { container } = renderControl()
    expect(container.innerHTML).toBe('')

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { code: 'KeyT', key: 'T', altKey: true, shiftKey: true }),
      )
    })
    expect(container.querySelector('section[aria-label="Demo time control"]')).not.toBeNull()
    expect(document.activeElement).toBe(button(container, '+1 hour'))

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(container.innerHTML).toBe('')
  })
})
