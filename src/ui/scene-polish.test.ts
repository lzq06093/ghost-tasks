// Component tests of the GT-10 scene polish (visual-polish Requirements 1.1,
// 1.5 and 5, 9.4; tasks.md 4.5; the design's `scene-polish.test.ts` table):
// the scene stacking, the sky and hills anchors, the Fog and the Fog_Hint.
// Rendered as GraveyardScene.test.ts does: StateProvider with the fake clock
// and memory storage, DemoTimeControl and `?debug=1` where demo code is
// needed, and Vitest's fake timers for the exit of a Leaving_Ghost.
// FakeMediaQueryList and stubMatchMedia are copies of the GraveyardScene.test.ts
// helpers, so that GT-07 test stays unchanged (D34).

import { act, createElement } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { HOUR_MS, addTask, createInitialState, localDate } from '../domain/index.ts'
import type { AppState, DayRecord, NewTaskInput } from '../domain/index.ts'
import { StateProvider, instantToLocalInput, toLocalInstant } from '../state/index.ts'
import type { ClockSource } from '../state/index.ts'
import { memoryStorage, mount } from '../state/test-support.ts'
import type { MemoryStorage, Mounted } from '../state/test-support.ts'
import App from '../App.tsx'
import { DemoTimeControl } from './DemoTimeControl.tsx'
import { buttonNamed, installDialogPolyfill, typeInto } from './test-dom.ts'

// A fixed time years away from the system time, so a stray Date.now() read shows up.
const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const NOW = toLocalInstant(FAKE_MS)
const fakeClock: ClockSource = { now: () => FAKE_MS }
const STORAGE_KEY = 'ghost-tasks:v1'

/** The Fog_Hint literal of Requirement 5.9, written out instead of imported. */
const HINT = 'Fog gathers when a task is due within a day.'

/** The parts of node:fs and node:url this test uses; the app's tsconfig has no Node types. */
interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string
}
interface NodeUrl {
  readonly URL: typeof URL
}

// Variable specifiers, so TypeScript does not look for Node's type declarations.
const NODE_FS = 'node:fs'
const NODE_URL = 'node:url'

/**
 * The raw text of src/index.css. Vitest serves every `.css` import as an
 * empty string, `?raw` included, so the test reads the file through a
 * module-relative URL instead, as D35 does for the favicon; no file-system
 * path is written here. Node's own URL class is used, because the jsdom
 * global URL does not keep the `file:` scheme that readFileSync needs.
 */
async function readIndexCss(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ NODE_FS)) as NodeFs
  const url = (await import(/* @vite-ignore */ NODE_URL)) as NodeUrl
  return fs.readFileSync(new url.URL('../index.css', import.meta.url), 'utf8')
}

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

function stored(storage: MemoryStorage): AppState {
  const text = storage.peek(STORAGE_KEY)
  if (text === null) throw new Error('nothing stored')
  return JSON.parse(text) as AppState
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

/** Moves the fake timers on by `ms`, inside act so React applies the updates. */
function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function scene(root: HTMLElement): HTMLElement {
  const found = root.querySelector<HTMLElement>('[role="group"][aria-label^="Graveyard"]')
  if (found === null) throw new Error('no Graveyard_Scene')
  return found
}

/** The scene's backdrop: its one direct `svg` child. */
function backdrop(root: HTMLElement): SVGSVGElement {
  const found = scene(root).querySelector<SVGSVGElement>(':scope > svg')
  if (found === null) throw new Error('no backdrop SVG')
  return found
}

function fog(root: HTMLElement): SVGGElement {
  const found = scene(root).querySelector<SVGGElement>('[data-part="fog"]')
  if (found === null) throw new Error('no Fog group')
  return found
}

function fogHint(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>('[data-part="fog-hint"]')
}

function ghostButtons(root: HTMLElement): HTMLButtonElement[] {
  // The one-time Fog_Hint is a button too, but not a ghost.
  return Array.from(scene(root).querySelectorAll('button:not([data-part="fog-hint"])'))
}

/** The input labelled `label` inside `root`. */
function field(root: HTMLElement, label: string): HTMLInputElement {
  const labelElement = Array.from(root.querySelectorAll('label')).find((element) => element.textContent === label)
  const found =
    labelElement === undefined ? null : root.querySelector<HTMLInputElement>(`[id="${labelElement.htmlFor}"]`)
  if (found === null) throw new Error(`no field labelled "${label}"`)
  return found
}

// --- Raw CSS rules ------------------------------------------------------------------

interface CssRule {
  readonly selectors: readonly string[]
  readonly body: string
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

function selectorList(text: string): string[] {
  return text.split(',').map((selector) => selector.trim().replace(/\s+/g, ' '))
}

/** Every rule without a nested block, inside an at-rule or not. */
function innermostRules(css: string): CssRule[] {
  return Array.from(stripComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g), (match) => ({
    selectors: selectorList(match[1]),
    body: match[2],
  }))
}

function setsAnimationNameNone(body: string): boolean {
  return body.split(';').some((declaration) => /^\s*animation-name\s*:\s*none\s*$/.test(declaration))
}

/** Selectors of the first rule inside the first `prefers-reduced-motion: reduce` block. */
function firstReducedMotionSelectors(css: string): string[] {
  const text = stripComments(css)
  const at = text.indexOf('@media (prefers-reduced-motion: reduce)')
  if (at < 0) return []
  const open = text.indexOf('{', at)
  const inner = text.indexOf('{', open + 1)
  return selectorList(text.slice(open + 1, inner))
}

// --- matchMedia stand-in (copied from GraveyardScene.test.ts, D34) ----------------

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

beforeAll(() => {
  installDialogPolyfill()
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
  vi.useRealTimers()
  Reflect.deleteProperty(window, 'matchMedia')
  document.body.replaceChildren()
  window.history.replaceState(null, '', '/')
})

describe('Scene stacking and sky anchors (Requirement 1)', () => {
  it('gives the scene root its own stacking context (1.1)', () => {
    const root = renderApp(seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)])))
    expect(scene(root).classList.contains('isolate')).toBe(true)
  })

  it('anchors the sky viewport with the moon to the top right and the hills viewport to the bottom (1.5, D40)', () => {
    const root = renderApp(seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)])))
    const svg = backdrop(root)

    const moon = svg.querySelector('[data-part="moon"]')
    const sky = moon?.closest('svg')
    expect(sky).not.toBeNull()
    expect(sky).not.toBe(svg)
    expect(sky?.parentElement).toBe(svg)
    expect(sky?.getAttribute('preserveAspectRatio')).toBe('xMaxYMin slice')
    expect(sky?.querySelector('[data-part="moon-glow"]')).not.toBeNull()

    // The other nested viewport holds the hills: the back hill in #241C4A and the front hill in #171230.
    const nested = Array.from(svg.querySelectorAll<SVGSVGElement>(':scope > svg'))
    expect(nested).toHaveLength(2)
    const hills = nested.find((viewport) => viewport !== sky)
    expect(hills?.querySelector('path[fill="#241C4A"]')).not.toBeNull()
    expect(hills?.querySelector('path[fill="#171230"]')).not.toBeNull()
    expect(hills?.getAttribute('preserveAspectRatio')).toBe('xMidYMax slice')
  })
})

describe('Fog (Requirement 5)', () => {
  it('has opacity 0 and the 600 ms opacity transition at Fog_Level 0 (5.2, 5.4)', () => {
    const root = renderApp(seeded(buildState([input('later', 'Essay draft', 30 * HOUR_MS)])))
    expect(fog(root).style.opacity).toBe('0')
    expect(fog(root).style.transition).toBe('opacity 600ms ease-out')
  })

  it('has opacity 0.25 at Fog_Level 1 (5.3)', () => {
    const root = renderApp(seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)])))
    expect(fog(root).style.opacity).toBe('0.25')
  })

  it('has opacity 0.6 at Fog_Level 3 from four Upcoming_Tasks (5.3)', () => {
    const root = renderApp(
      seeded(
        buildState([
          input('a', 'Quiz prep', HOUR_MS),
          input('b', 'Lab report', 2 * HOUR_MS),
          input('c', 'Flash cards', 3 * HOUR_MS),
          input('d', 'Essay draft', 20 * HOUR_MS),
        ]),
      ),
    )
    expect(fog(root).style.opacity).toBe('0.6')
  })

  it('sits inside the hidden backdrop SVG, before the dim rect (5.5, 5.8)', () => {
    const root = renderApp(seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)])))
    const svg = backdrop(root)
    const group = fog(root)
    expect(svg.contains(group)).toBe(true)
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    const dim = svg.querySelector('[data-part="backdrop-dim"]')
    if (dim === null) throw new Error('no dim rect')
    expect(group.compareDocumentPosition(dim) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('stays still under Reduced_Motion: the reduced mode and the CSS rules switch the drift off (5.7)', async () => {
    stubMatchMedia(new FakeMediaQueryList(REDUCED_MOTION_QUERY, true))
    const root = renderApp(seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)])))
    expect(scene(root).classList.contains('gt-mode-reduced')).toBe(true)
    expect(scene(root).querySelectorAll('.gt-fog-drift')).toHaveLength(2)
    // Only the opacity still follows the Fog_Level.
    expect(fog(root).style.opacity).toBe('0.25')

    const css = await readIndexCss()
    expect(css).toContain('.gt-fog-drift')
    const holds = innermostRules(css).filter(
      (rule) =>
        rule.selectors.includes('.gt-mode-busy .gt-fog-drift') &&
        rule.selectors.includes('.gt-mode-reduced .gt-fog-drift') &&
        setsAnimationNameNone(rule.body),
    )
    expect(holds).toHaveLength(1)
    expect(firstReducedMotionSelectors(css)).toContain('.gt-fog-drift')
  })

  it('stays still in Busy_Mode (5.7)', () => {
    const items: NewTaskInput[] = []
    for (let n = 1; n <= 13; n += 1) items.push(input(`w${n}`, `Task ${n}`, -96 * HOUR_MS))
    items.push(input('soon', 'Quiz prep', 2 * HOUR_MS))
    const root = renderApp(seeded(buildState(items)))
    expect(ghostButtons(root)).toHaveLength(13)
    expect(scene(root).classList.contains('gt-mode-busy')).toBe(true)
    expect(scene(root).querySelectorAll('.gt-fog-drift')).toHaveLength(2)
    expect(fog(root).style.opacity).toBe('0.25')
  })
})

describe('Fog_Hint (Requirement 5)', () => {
  it('shows the exact text as ordinary text inside the scene, after the backdrop (5.9, 5.10, 5.16)', () => {
    const storage = seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)]))
    const root = renderApp(storage)
    expect(stored(storage).history).toStrictEqual([])
    expect(ghostButtons(root)).toHaveLength(0)

    const hint = fogHint(root)
    if (hint === null) throw new Error('no Fog_Hint')
    expect(hint.textContent).toBe(HINT + ' Dismiss')
    expect(hint.tagName).toBe('BUTTON')
    expect(hint.closest('[role="group"]')).toBe(scene(root))
    expect(backdrop(root).compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(backdrop(root).contains(hint)).toBe(false)

    // Nothing from the hint up to the document root hides it or makes it a live region.
    const liveRoles = new Set(['alert', 'log', 'marquee', 'status', 'timer'])
    const problems: string[] = []
    for (let element: Element | null = hint; element !== null; element = element.parentElement) {
      if (element.getAttribute('aria-hidden') === 'true') problems.push(`${element.tagName} aria-hidden`)
      if (element.hasAttribute('aria-live')) problems.push(`${element.tagName} aria-live`)
      if (liveRoles.has(element.getAttribute('role') ?? '')) problems.push(`${element.tagName} live role`)
    }
    expect(problems).toStrictEqual([])
  })

  it('is hidden while a Scene_Ghost is on screen (5.11)', () => {
    const storage = seeded(
      buildState([input('soon', 'Quiz prep', 2 * HOUR_MS), input('late', 'Lab report', -2 * HOUR_MS)]),
    )
    const root = renderApp(storage)
    // Only the ghost breaks the conditions: Fog_Level 1 and no counted record.
    expect(stored(storage).history.filter((record) => record.newGhosts > 0 || record.late > 0)).toStrictEqual([])
    expect(fog(root).style.opacity).toBe('0.25')
    expect(ghostButtons(root)).toHaveLength(1)
    expect(fogHint(root)).toBeNull()
  })

  it('is hidden by a DayRecord with newGhosts above 0 (5.11)', () => {
    const history: DayRecord[] = [{ date: '2031-03-13', onTime: 0, late: 0, newGhosts: 1 }]
    const root = renderApp(seeded(buildState([input('soon', 'Quiz prep', 2 * HOUR_MS)], history)))
    expect(fog(root).style.opacity).toBe('0.25')
    expect(ghostButtons(root)).toHaveLength(0)
    expect(fogHint(root)).toBeNull()
  })

  // DEMO-ONLY (GT-06 D1): uses the "Allow past due time (demo)" checkbox for a Backdated_Add.
  it('stays hidden after a Backdated_Add ghost is completed late, while it dissolves and after (5.11, D21), DEMO-ONLY (GT-06 D1)', () => {
    window.history.replaceState(null, '', '/?debug=1')
    vi.useFakeTimers()
    const storage = memoryStorage()
    const root = renderApp(storage, true)

    function addThroughForm(title: string, dueMs: number, pastDue: boolean): void {
      const due = instantToLocalInput(toLocalInstant(dueMs))
      if (due === null) throw new Error('no local input for the due time')
      click(buttonNamed(root, 'Add task'))
      typeInto(field(root, 'Title'), title)
      typeInto(field(root, 'Due'), due)
      if (pastDue) click(field(root, 'Allow past due time (demo)'))
      click(buttonNamed(root, 'Save'))
      expect(root.querySelector('dialog[open]')).toBeNull()
    }

    // An Upcoming_Task and nothing else: the hint shows.
    addThroughForm('Quiz prep', FAKE_MS + 3 * HOUR_MS, false)
    expect(fogHint(root)?.textContent).toBe(HINT + ' Dismiss')

    // A ghost due 2 h ago: hidden.
    addThroughForm('Essay draft', FAKE_MS - 2 * HOUR_MS, true)
    expect(ghostButtons(root).map((button) => button.getAttribute('aria-label'))).toStrictEqual([
      'Essay draft, 2 hours overdue',
    ])
    // The hint disperses over 1.6 s (GT-10b), then it is gone.
    advance(1600)
    expect(fogHint(root)).toBeNull()

    // Completed late: the ghost dissolves and the hint stays hidden.
    click(buttonNamed(root, 'Complete Essay draft'))
    expect(ghostButtons(root)).toHaveLength(0)
    expect(scene(root).querySelectorAll('[data-leaving="dissolve"]')).toHaveLength(1)
    expect(fogHint(root)).toBeNull()

    // After the Dissolve the ghost is gone and the hint is still hidden.
    advance(2000)
    expect(scene(root).querySelectorAll('[data-leaving]')).toHaveLength(0)
    expect(fogHint(root)).toBeNull()
    expect(fog(root).style.opacity).toBe('0.25')

    // The late completion is counted on App_Now's Local_Date (2031-03-14 in most time zones).
    const today = stored(storage).history.find((record) => record.date === localDate(NOW))
    expect(today?.late).toBe(1)
  })
})
