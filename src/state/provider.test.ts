import { StrictMode, act, createElement, useEffect } from 'react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DAY_MS, HOUR_MS, settleEnergy } from '../domain/index.ts'
import type { AppState } from '../domain/index.ts'
import { FOG_HINT_SEEN_KEY, STORAGE_KEY, load } from '../storage/index.ts'
import type { ClockSource } from './clock.ts'
import { useAppState } from './context.ts'
import type { StateContextValue } from './context.ts'
import { toLocalInstant } from './local-instant.ts'
import { StateProvider } from './provider.tsx'
import { memoryStorage, mount } from './test-support.ts'
import type { MemoryStorage, Mounted } from './test-support.ts'

// A fixed time years away from the system time, so a stray Date.now() read shows up.
const FAKE_MS = Date.UTC(2031, 2, 14, 9, 26, 0)
const fakeClock: ClockSource = { now: () => FAKE_MS }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

let latest: StateContextValue | null = null
let mounted: Mounted | null = null

/** Captures the latest committed context value. */
function Probe(): null {
  const value = useAppState()
  useEffect(() => {
    latest = value
  })
  return null
}

/** The latest context value; fails the test if the probe has not rendered. */
function ctx(): StateContextValue {
  if (latest === null) throw new Error('probe has not rendered')
  return latest
}

function renderProvider(storage: MemoryStorage, strict = false): void {
  const tree: ReactNode = createElement(
    StateProvider,
    { clock: fakeClock, storage },
    createElement(Probe),
  )
  mounted = mount(strict ? createElement(StrictMode, null, tree) : tree)
}

/** Runs an action function inside act and returns its result. */
function run(action: (value: StateContextValue) => boolean): boolean {
  let result = false
  act(() => {
    result = action(ctx())
  })
  return result
}

const validInput = {
  title: 'Read chapter 4',
  subject: 'Biology',
  dueAt: toLocalInstant(FAKE_MS + DAY_MS),
}

beforeEach(() => {
  latest = null
})

afterEach(() => {
  mounted?.unmount()
  mounted = null
})

describe('StateProvider start (4.1 to 4.3, 2.5)', () => {
  it('calls getItem(STORAGE_KEY) exactly once under StrictMode (4.1)', () => {
    const storage = memoryStorage()
    const spy = vi.spyOn(storage, 'getItem')
    renderProvider(storage, true)
    const fogReads = spy.mock.calls.filter(([key]) => key === FOG_HINT_SEEN_KEY).length
    expect(spy.mock.calls.filter(([key]) => key === STORAGE_KEY)).toHaveLength(1)
    // Empty storage: load reads STORAGE_KEY once. The fog-hint flag read is a separate key (GT-10b).
    expect(storage.getItemCalls).toBe(1 + fogReads)
  })

  it('settles the loaded state once at App_Now and keeps the load result (4.2, 4.3)', () => {
    const now = toLocalInstant(FAKE_MS)
    const stored: AppState = {
      schemaVersion: 1,
      tasks: [
        {
          id: 'task-1',
          title: 'Essay draft',
          subject: 'History',
          dueAt: toLocalInstant(FAKE_MS - 3 * DAY_MS),
          createdAt: toLocalInstant(FAKE_MS - 5 * DAY_MS),
          completedAt: null,
        },
      ],
      history: [],
      soulEnergy: 70,
      energyUpdatedAt: toLocalInstant(FAKE_MS - 2 * DAY_MS),
    }
    const text = JSON.stringify(stored)
    const expectedLoad = load(now, memoryStorage([[STORAGE_KEY, text]]))
    expect(expectedLoad.kind).toBe('loaded')

    renderProvider(memoryStorage([[STORAGE_KEY, text]]))

    expect(ctx().state).toStrictEqual(settleEnergy(stored, now))
    expect(ctx().ghosts).toHaveLength(1)
    expect(ctx().loadResult).toStrictEqual(expectedLoad)
  })

  it('takes App_Now from the given clock (2.5)', () => {
    renderProvider(memoryStorage())
    expect(ctx().now).toBe(toLocalInstant(fakeClock.now()))
  })
})

describe('StateProvider saving (5.1, 5.2, 5.4)', () => {
  it('saves once after an accepted addTask and exposes the save result (5.1, 5.4)', () => {
    const storage = memoryStorage()
    renderProvider(storage)
    // The settled start state is saved once right after mount; count from here.
    const before = storage.setItemCalls

    expect(run((value) => value.addTask(validInput))).toBe(true)

    expect(storage.setItemCalls).toBe(before + 1)
    const text = storage.peek(STORAGE_KEY)
    expect(text).not.toBeNull()
    expect(JSON.parse(text ?? 'null')).toStrictEqual(ctx().state)
    expect(ctx().saveResult).toStrictEqual({ ok: true })
  })

  it('never saves when the load result is not safe to save (5.2)', () => {
    const storage = memoryStorage([], { failGet: true })
    renderProvider(storage)
    expect(ctx().loadResult.kind).toBe('unavailable')

    expect(run((value) => value.addTask(validInput))).toBe(true)

    expect(storage.setItemCalls).toBe(0)
    expect(ctx().saveResult).toBeNull()
  })
})

describe('StateProvider actions (1.4, 6.3 to 6.5)', () => {
  it('rejects an addTask whose dueAt ends in Z and changes nothing (1.4, 6.4)', () => {
    const storage = memoryStorage()
    renderProvider(storage)
    const state = ctx().state
    const saves = storage.setItemCalls

    const zDueAt = new Date(FAKE_MS + DAY_MS).toISOString()
    expect(run((value) => value.addTask({ ...validInput, dueAt: zDueAt }))).toBe(false)

    expect(ctx().state).toBe(state)
    expect(storage.setItemCalls).toBe(saves)
  })

  it('accepts a valid addTask with a UUID id (6.3, 6.4)', () => {
    renderProvider(memoryStorage())

    expect(run((value) => value.addTask(validInput))).toBe(true)

    const tasks = ctx().state.tasks
    expect(tasks).toHaveLength(1)
    expect(tasks[0].id).toMatch(UUID)
    expect(tasks[0].title).toBe(validInput.title)
  })

  it('rejects an updateTask whose dueAt ends in Z (1.4, 6.4)', () => {
    renderProvider(memoryStorage())
    run((value) => value.addTask(validInput))
    const state = ctx().state
    const id = state.tasks[0].id

    const zDueAt = new Date(FAKE_MS + 2 * DAY_MS).toISOString()
    expect(run((value) => value.updateTask(id, { dueAt: zDueAt }))).toBe(false)
    expect(ctx().state).toBe(state)

    // The same change with a local offset is accepted.
    const localDueAt = toLocalInstant(FAKE_MS + 2 * DAY_MS + HOUR_MS)
    expect(run((value) => value.updateTask(id, { dueAt: localDueAt }))).toBe(true)
    expect(ctx().state.tasks[0].dueAt).toBe(localDueAt)
  })

  it('throws an Error naming StateProvider outside a provider (6.5)', () => {
    let thrown: unknown = null
    try {
      mounted = mount(createElement(Probe))
    } catch (error) {
      thrown = error
    }
    // The failed mount leaves its container behind; remove it.
    document.body.replaceChildren()
    mounted = null

    expect(thrown).toBeInstanceOf(Error)
    expect(thrown instanceof Error ? thrown.message : '').toMatch(/StateProvider/)
  })
})

describe('StateProvider demo time (5.3, 7.3, 7.6)', () => {
  /** A task added at real time that becomes a ghost once demo time passes its due time. */
  const soonInput = {
    title: 'Lab report',
    subject: 'Chemistry',
    dueAt: toLocalInstant(FAKE_MS + HOUR_MS),
  }

  function advance(ms: number): void {
    act(() => {
      ctx().advanceDemoTime(ms)
    })
  }

  it('advanceDemoTime moves App_Now forward and settles at the new now (7.3)', () => {
    renderProvider(memoryStorage())
    expect(run((value) => value.addTask(soonInput))).toBe(true)
    const before = ctx().state

    advance(DAY_MS)

    const now = toLocalInstant(fakeClock.now() + DAY_MS)
    expect(ctx().now).toBe(now)
    expect(ctx().demoOffsetMs).toBe(DAY_MS)
    expect(ctx().state).toStrictEqual(settleEnergy(before, now))
    expect(ctx().ghosts).toHaveLength(1)
  })

  it('pauses saving while demo time is on (5.3)', () => {
    const storage = memoryStorage()
    renderProvider(storage)
    advance(DAY_MS)
    const saves = storage.setItemCalls

    expect(run((value) => value.addTask(validInput))).toBe(true)

    expect(storage.setItemCalls).toBe(saves)
    expect(ctx().savingPausedForDemo).toBe(true)
  })

  it('backToRealTime reloads the last real-time save and drops demo-time changes (7.6)', () => {
    const storage = memoryStorage()
    renderProvider(storage)
    expect(run((value) => value.addTask(soonInput))).toBe(true)
    const storedText = storage.peek(STORAGE_KEY)
    expect(storedText).not.toBeNull()
    const storedTasks: unknown = (JSON.parse(storedText ?? 'null') as AppState).tasks

    advance(DAY_MS)
    expect(run((value) => value.addTask(validInput))).toBe(true)
    expect(ctx().state.tasks).toHaveLength(2)

    act(() => {
      ctx().backToRealTime()
    })

    expect(ctx().demoOffsetMs).toBe(0)
    expect(ctx().savingPausedForDemo).toBe(false)
    expect(ctx().now).toBe(toLocalInstant(fakeClock.now()))
    expect(ctx().state.tasks).toStrictEqual(storedTasks)
    expect(ctx().state.tasks.map((task) => task.title)).toStrictEqual([soonInput.title])
  })
})

// DEMO-ONLY (GT-06 D1): Backdated_Add and Demo_Mode; delete with the demo code.
describe('StateProvider demo-only backdated add and Demo_Mode (9.4, 9.5, D3)', () => {
  it('a backdated add two days in the past gives one phantom ghost with createdAt === dueAt (9.4)', () => {
    renderProvider(memoryStorage())
    const dueAt = toLocalInstant(FAKE_MS - 2 * DAY_MS)

    expect(run((value) => value.addTaskBackdated({ ...validInput, dueAt }))).toBe(true)

    const tasks = ctx().state.tasks
    expect(tasks).toHaveLength(1)
    expect(tasks[0].id).toMatch(UUID)
    expect(tasks[0].dueAt).toBe(dueAt)
    expect(tasks[0].createdAt).toBe(dueAt)
    expect(ctx().ghosts).toHaveLength(1)
    expect(ctx().ghosts[0].kind).toBe('phantom')
    // The earlier add `now` never rewinds settlement; it stays at App_Now.
    expect(ctx().state.energyUpdatedAt).toBe(ctx().now)
  })

  it('a future dueAt behaves as addTask (9.5)', () => {
    renderProvider(memoryStorage())

    expect(run((value) => value.addTaskBackdated(validInput))).toBe(true)

    const tasks = ctx().state.tasks
    expect(tasks).toHaveLength(1)
    expect(tasks[0].dueAt).toBe(validInput.dueAt)
    expect(tasks[0].createdAt).toBe(ctx().now)
    expect(ctx().ghosts).toHaveLength(0)
  })

  it('a dueAt ending in Z returns false and changes nothing', () => {
    const storage = memoryStorage()
    renderProvider(storage)
    const state = ctx().state
    const saves = storage.setItemCalls

    const zDueAt = new Date(FAKE_MS - 2 * DAY_MS).toISOString()
    expect(run((value) => value.addTaskBackdated({ ...validInput, dueAt: zDueAt }))).toBe(false)

    expect(ctx().state).toBe(state)
    expect(storage.setItemCalls).toBe(saves)
  })

  it('enableDemoMode sets demoMode to true and is idempotent (D3)', () => {
    renderProvider(memoryStorage())
    expect(ctx().demoMode).toBe(false)

    act(() => {
      ctx().enableDemoMode()
    })
    expect(ctx().demoMode).toBe(true)

    act(() => {
      ctx().enableDemoMode()
    })
    expect(ctx().demoMode).toBe(true)
  })
})

describe('StateProvider fog hint flag (GT-10b)', () => {
  it('reads the flag once at mount', () => {
    renderProvider(memoryStorage())
    expect(ctx().fogHintSeen).toBe(false)
    mounted?.unmount()
    renderProvider(memoryStorage([[FOG_HINT_SEEN_KEY, '1']]))
    expect(ctx().fogHintSeen).toBe(true)
  })
  it('markFogHintSeen sets the flag and writes the key, also during demo time', () => {
    const storage = memoryStorage()
    renderProvider(storage)
    act(() => ctx().advanceDemoTime(HOUR_MS))
    expect(ctx().savingPausedForDemo).toBe(true)
    act(() => ctx().markFogHintSeen())
    expect(ctx().fogHintSeen).toBe(true)
    expect(storage.peek(FOG_HINT_SEEN_KEY)).toBe('1')
  })
  it('resetFogHint clears the flag and the key', () => {
    const storage = memoryStorage([[FOG_HINT_SEEN_KEY, '1']])
    renderProvider(storage)
    act(() => ctx().resetFogHint())
    expect(ctx().fogHintSeen).toBe(false)
    expect(storage.peek(FOG_HINT_SEEN_KEY)).toBeNull()
  })
})