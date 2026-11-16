import { act, createElement, useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MINUTE_MS } from '../domain/index.ts'
import { systemClock, useClock } from './clock.ts'
import { toLocalInstant } from './local-instant.ts'
import { mount } from './test-support.ts'
import type { Mounted } from './test-support.ts'

// hh:mm:30.000, half a minute before the next boundary.
const START_MS = Date.UTC(2026, 9, 31, 10, 15, 30)

let recorded: string[] = []
let mounted: Mounted | null = null
let visibility: DocumentVisibilityState = 'visible'

/** Records every distinct value emitted by useClock(systemClock). */
function Probe(): null {
  const now = useClock(systemClock)
  useEffect(() => {
    recorded.push(now)
  }, [now])
  return null
}

function fireVisibilityChange(state: DocumentVisibilityState): void {
  visibility = state
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

beforeEach(() => {
  recorded = []
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
  vi.useFakeTimers()
  vi.setSystemTime(START_MS)
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
  // Remove the own property so the jsdom getter on the prototype applies again.
  Reflect.deleteProperty(document, 'visibilityState')
})

describe('useClock', () => {
  it('emits the current instant on mount (2.1)', () => {
    mounted = mount(createElement(Probe))
    expect(recorded).toEqual([toLocalInstant(START_MS)])
  })

  it('emits the next minute within 1000 ms of the boundary (2.2)', () => {
    mounted = mount(createElement(Probe))
    act(() => {
      vi.advanceTimersByTime(30_000 + 999)
    })
    const nextMinute = toLocalInstant(START_MS + 30_000)
    expect(recorded).toHaveLength(2)
    expect(recorded[1].slice(0, 16)).toBe(nextMinute.slice(0, 16))
  })

  it('emits at once on visibilitychange when visible, not when hidden (2.3)', () => {
    mounted = mount(createElement(Probe))

    // Move the system clock without running any timer, as in a throttled background tab.
    vi.setSystemTime(START_MS + 5 * MINUTE_MS)
    fireVisibilityChange('hidden')
    expect(recorded).toEqual([toLocalInstant(START_MS)])

    fireVisibilityChange('visible')
    expect(recorded).toEqual([toLocalInstant(START_MS), toLocalInstant(START_MS + 5 * MINUTE_MS)])
  })

  it('stops its timer and listener on unmount (2.4)', () => {
    mounted = mount(createElement(Probe))
    expect(vi.getTimerCount()).toBe(1)
    mounted.unmount()
    mounted = null
    expect(vi.getTimerCount()).toBe(0)

    vi.setSystemTime(START_MS + 5 * MINUTE_MS)
    fireVisibilityChange('visible')
    expect(recorded).toEqual([toLocalInstant(START_MS)])
  })
})
