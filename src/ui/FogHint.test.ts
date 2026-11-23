// Component tests of the one-time Fog_Hint in the Graveyard_Scene (GT-10b).
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOUR_MS, addTask, createInitialState } from '../domain/index.ts'
import type { Task } from '../domain/index.ts'
import { toLocalInstant } from '../state/index.ts'
import { mount } from '../state/test-support.ts'
import type { Mounted } from '../state/test-support.ts'
import { AnimationClockContext } from './flame-loop.ts'
import { GraveyardScene } from './GraveyardScene.tsx'

const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const NOW = toLocalInstant(FAKE_MS)
const HINT = 'Fog gathers when a task is due within a day.'
const before = toLocalInstant(FAKE_MS - HOUR_MS)
const TASKS: readonly Task[] = addTask(
  createInitialState(before),
  { id: 'soon', title: 'Quiz prep', subject: 'Biology', dueAt: toLocalInstant(FAKE_MS + 2 * HOUR_MS) },
  before,
).tasks

let mounted: Mounted | null = null
const seen = vi.fn()

interface Options {
  readonly fogHintSeen?: boolean
  readonly reduced?: boolean
  readonly tasks?: readonly Task[]
  readonly frozen?: boolean
}

function scene(options: Options = {}) {
  const element = createElement(GraveyardScene, {
    ghosts: [],
    tasks: options.tasks ?? TASKS,
    now: NOW,
    onGhostTap: () => undefined,
    forceReducedMotion: options.reduced ?? false,
    fogHintSeen: options.fogHintSeen ?? false,
    onFogHintSeen: seen,
  })
  return options.frozen === true
    ? createElement(AnimationClockContext.Provider, { value: { frozenAt: 0 } }, element)
    : element
}

function render(options: Options = {}): HTMLElement {
  mounted = mount(scene(options))
  return mounted.container
}

function hint(root: HTMLElement): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>('[data-part="fog-hint"]')
}

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function tap(root: HTMLElement): void {
  act(() => {
    hint(root)?.click()
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  seen.mockClear()
})
afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
})

describe('one-time Fog_Hint', () => {
  it('shows a button named with the text and Dismiss when the flag is false', () => {
    const root = render()
    expect(hint(root)?.tagName).toBe('BUTTON')
    expect(hint(root)?.textContent).toBe(HINT + ' Dismiss')
    expect(hint(root)?.dataset.phase).toBe('in')
  })
  it('shows nothing when the flag is true', () => {
    expect(hint(render({ fogHintSeen: true }))).toBeNull()
  })
  it('a tap starts the disperse, records the hint once and removes it after 1.6 s', () => {
    const root = render()
    tap(root)
    expect(hint(root)?.dataset.phase).toBe('out')
    expect(seen).toHaveBeenCalledTimes(1)
    tap(root)
    advance(1599)
    expect(hint(root)).not.toBeNull()
    advance(1)
    expect(hint(root)).toBeNull()
    expect(seen).toHaveBeenCalledTimes(1)
  })
  it('disperses 8 s after the 1.2 s condense', () => {
    const root = render()
    advance(1200)
    expect(hint(root)?.dataset.phase).toBe('stay')
    advance(7999)
    expect(hint(root)?.dataset.phase).toBe('stay')
    advance(1)
    expect(hint(root)?.dataset.phase).toBe('out')
    expect(seen).toHaveBeenCalledTimes(1)
  })
  it('keyboard focus pauses the 8 s timer and blur resumes it', () => {
    const root = render()
    advance(1200)
    advance(5000)
    act(() => {
      hint(root)?.focus()
    })
    advance(20000)
    expect(hint(root)?.dataset.phase).toBe('stay')
    act(() => {
      hint(root)?.blur()
    })
    // About 3 s are left; the timer counts in 100 ms ticks.
    advance(2800)
    expect(hint(root)?.dataset.phase).toBe('stay')
    advance(300)
    expect(hint(root)?.dataset.phase).toBe('out')
  })
  it('pointer over the hint pauses the timer', () => {
    const root = render()
    advance(1200)
    act(() => {
      hint(root)?.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
    })
    advance(20000)
    expect(hint(root)?.dataset.phase).toBe('stay')
  })
  it('disperses when the conditions stop holding, then is removed', () => {
    const root = render()
    advance(1200)
    mounted?.rerender(scene({ tasks: [] }))
    expect(hint(root)?.dataset.phase).toBe('out')
    advance(1600)
    expect(hint(root)).toBeNull()
  })
  it('in reduced mode animates only opacity, 200 ms in and out', () => {
    const root = render({ reduced: true })
    expect(hint(root)?.className).toContain('gt-fog-hint-calm-in')
    advance(200)
    expect(hint(root)?.dataset.phase).toBe('stay')
    tap(root)
    expect(hint(root)?.className).toContain('gt-fog-hint-calm-out')
    expect(seen).toHaveBeenCalledTimes(1)
    advance(200)
    expect(hint(root)).toBeNull()
  })
  it('in a frozen scene stays visible and still with no timers', () => {
    const root = render({ frozen: true })
    expect(hint(root)?.dataset.phase).toBe('still')
    advance(60000)
    expect(hint(root)?.dataset.phase).toBe('still')
    expect(seen).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

// Built at run time so the type check needs no Node types (same approach as scene-polish.test.ts).
const NODE_FS = 'node:fs'
const NODE_URL = 'node:url'

describe('Fog_Hint remount and calm spacing', () => {
  it('Replay during the disperse mounts one fresh hint that condenses from the start', () => {
    const root = render()
    tap(root)
    mounted?.rerender(scene({ fogHintSeen: true }))
    advance(400)
    mounted?.rerender(scene({ fogHintSeen: false }))
    advance(1200)
    expect(root.querySelectorAll('[data-part="fog-hint"]')).toHaveLength(1)
    expect(hint(root)?.dataset.phase).toBe('in')
    advance(1200)
    expect(hint(root)?.dataset.phase).toBe('stay')
  })
  it('both calm classes keep letter-spacing 0.04em', async () => {
    const fs = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync(p: unknown, e: string): string }
    const url = (await import(/* @vite-ignore */ NODE_URL)) as { URL: new (p: string, b: string) => unknown }
    const css = fs.readFileSync(new url.URL('../index.css', import.meta.url), 'utf8')
    for (const name of ['gt-fog-hint-calm-in', 'gt-fog-hint-calm-out']) {
      const rule = css.split('\n').find((l) => l.startsWith(`.${name} `))
      expect(rule).toContain('letter-spacing: 0.04em')
    }
  })
})
