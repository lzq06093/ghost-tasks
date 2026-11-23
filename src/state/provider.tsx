// The state provider: loads once, ticks with the clock, saves after every
// change, holds the demo time offset and publishes the state context.

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { JSX, ReactNode } from 'react'
import {
  computeStreak,
  createInitialState,
  deriveGhosts,
  localDate,
  parseInstant,
} from '../domain/index.ts'
import type { AppState, NewTaskInput, TaskId, TaskPatch } from '../domain/index.ts'
import { clearFogHintSeen, load, readFogHintSeen, save, writeFogHintSeen } from '../storage/index.ts'
import type { LoadResult, SaveResult, StorageLike } from '../storage/index.ts'
import { systemClock, useClockMs } from './clock.ts'
import type { ClockSource } from './clock.ts'
import { StateContext } from './context.ts'
import type { StateContextValue } from './context.ts'
import { toLocalInstant } from './local-instant.ts'
import { appReducer } from './reducer.ts'
import type { AppAction } from './reducer.ts'

export interface StateProviderProps {
  readonly children?: ReactNode
  /** Time source; default systemClock (2.5). */
  readonly clock?: ClockSource
  /** Passed to load and save; undefined means browser storage. */
  readonly storage?: StorageLike | null
}

export function StateProvider({
  children,
  clock = systemClock,
  storage,
}: StateProviderProps): JSX.Element | null {
  const [clockMs, refresh] = useClockMs(clock)
  // Placeholder until the first load; never rendered or saved (D14).
  const [state, dispatch] = useReducer(appReducer, null, (): AppState =>
    createInitialState(toLocalInstant(clock.now())),
  )
  const [loadResult, setLoadResult] = useState<LoadResult | null>(null)
  const [saveResult, setSaveResult] = useState<SaveResult | null>(null)
  const [demoOffsetMs, setDemoOffsetMs] = useState(0)
  // DEMO-ONLY (GT-06 D1): Demo_Mode flag, true once the demo panel opens (D3).
  const [demoMode, setDemoMode] = useState(false)

  // GT-10b: read once at mount; kept outside AppState and never paused for demo time.
  const [fogHintSeen, setFogHintSeen] = useState(() => readFogHintSeen(storage))
  const started = useRef(false)
  const stateRef = useRef(state)
  const lastSaved = useRef<AppState | null>(null)

  const appNow = useMemo(() => toLocalInstant(clockMs + demoOffsetMs), [clockMs, demoOffsetMs])
  // Kept current after every commit so the stable action functions, which run
  // in event handlers, use the App_Now of the latest render.
  const appNowRef = useRef(appNow)
  useLayoutEffect(() => {
    appNowRef.current = appNow
  }, [appNow])

  // Runs the pure reducer on the ref to learn whether the domain accepted the
  // action, then dispatches the same action, so stateRef always matches the
  // state React will render (D15).
  const apply = useCallback((action: AppAction): boolean => {
    const before = stateRef.current
    const next = appReducer(before, action)
    stateRef.current = next
    dispatch(action)
    return next !== before
  }, [])

  // Start: load once, also under StrictMode's effect re-run (D4, D16), and
  // settle energy once through `loaded` (4.1, 4.2). Before paint (D14).
  useLayoutEffect(() => {
    if (started.current) return
    started.current = true
    const now = toLocalInstant(refresh())
    const result = load(now, storage)
    setLoadResult(result)
    apply({ type: 'loaded', result, now })
  }, [refresh, storage, apply])

  // Tick on every new App_Now from the clock or the demo offset (2.2, 3.3).
  useEffect(() => {
    if (loadResult !== null) apply({ type: 'tick', now: appNow })
  }, [appNow, loadResult, apply])

  // Save each new state reference once, unless saving is unsafe or paused
  // for demo time (5.1 to 5.4, D2, D9).
  useEffect(() => {
    if (loadResult === null || !loadResult.safeToSave) return
    if (demoOffsetMs > 0 || state === lastSaved.current) return
    lastSaved.current = state
    setSaveResult(save(state, storage))
  }, [state, loadResult, demoOffsetMs, storage])

  const addTask = useCallback(
    (input: Omit<NewTaskInput, 'id'>): boolean => {
      if (input.dueAt.endsWith('Z')) return false // D3
      return apply({
        type: 'addTask',
        input: { ...input, id: crypto.randomUUID() },
        now: appNowRef.current,
      })
    },
    [apply],
  )

  const updateTask = useCallback(
    (id: TaskId, patch: TaskPatch): boolean => {
      if (typeof patch.dueAt === 'string' && patch.dueAt.endsWith('Z')) return false // D3
      return apply({ type: 'updateTask', id, patch, now: appNowRef.current })
    },
    [apply],
  )

  const deleteTask = useCallback(
    (id: TaskId): boolean => apply({ type: 'deleteTask', id, now: appNowRef.current }),
    [apply],
  )

  const completeTask = useCallback(
    (id: TaskId): boolean => apply({ type: 'completeTask', id, now: appNowRef.current }),
    [apply],
  )

  // Forward only (D6). A non-positive or non-integer step is ignored, because
  // toLocalInstant needs an integer and demo time never goes back.
  const advanceDemoTime = useCallback(
    (ms: number): void => {
      if (!Number.isSafeInteger(ms) || ms <= 0) return
      refresh()
      setDemoOffsetMs((offset) => offset + ms)
    },
    [refresh],
  )

  // Reload the last real-time save at Real_Now, dropping demo-time changes (7.6, D2).
  const backToRealTime = useCallback((): void => {
    const now = toLocalInstant(refresh())
    setDemoOffsetMs(0)
    const result = load(now, storage)
    setLoadResult(result)
    apply({ type: 'loaded', result, now })
  }, [refresh, storage, apply])

  // DEMO-ONLY (GT-06 D1): stable and idempotent (D3).
  const enableDemoMode = useCallback((): void => setDemoMode(true), [])

  // DEMO-ONLY (GT-06 D1): Backdated_Add (9.4, 9.5, D12). A past dueAt is added
  // with now = dueAt, so domain rule D5 still holds, then settled at App_Now.
  const addTaskBackdated = useCallback(
    (input: Omit<NewTaskInput, 'id'>): boolean => {
      const now = appNowRef.current
      if (input.dueAt.endsWith('Z')) return false // state D3
      const dueMs = parseInstant(input.dueAt)
      const nowMs = parseInstant(now)
      if (dueMs === null || nowMs === null) return false
      if (dueMs >= nowMs) return addTask(input) // 9.5
      const ok = apply({
        type: 'addTask',
        input: { ...input, id: crypto.randomUUID() },
        now: input.dueAt,
      })
      if (ok) apply({ type: 'tick', now })
      return ok
    },
    [apply, addTask],
  )

  const markFogHintSeen = useCallback((): void => {
    setFogHintSeen(true)
    writeFogHintSeen(storage)
  }, [storage])
  // DEMO-ONLY (GT-06 D1): replays the hint.
  const resetFogHint = useCallback((): void => {
    setFogHintSeen(false)
    clearFogHintSeen(storage)
  }, [storage])
  const ghosts = useMemo(() => deriveGhosts(state.tasks, appNow), [state, appNow])
  const streak = useMemo(() => computeStreak(state.history, localDate(appNow)), [state, appNow])

  const value = useMemo<StateContextValue | null>(
    () =>
      loadResult === null
        ? null
        : {
            state,
            now: appNow,
            ghosts,
            streak,
            loadResult,
            saveResult,
            savingPausedForDemo: demoOffsetMs > 0,
            demoOffsetMs,
            addTask,
            updateTask,
            deleteTask,
            completeTask,
            advanceDemoTime,
            backToRealTime,
            // DEMO-ONLY (GT-06 D1)
            demoMode,
            enableDemoMode,
            addTaskBackdated,
            fogHintSeen,
            markFogHintSeen,
            resetFogHint, // DEMO-ONLY (GT-06 D1)
          },
    [
      state, appNow, ghosts, streak, loadResult, saveResult, demoOffsetMs,
      addTask, updateTask, deleteTask, completeTask, advanceDemoTime, backToRealTime,
      demoMode, enableDemoMode, addTaskBackdated, // DEMO-ONLY (GT-06 D1)
      fogHintSeen, markFogHintSeen, resetFogHint,
    ],
  )

  // Children never see the placeholder state (D14).
  if (loadResult === null) return null
  return <StateContext value={value}>{children}</StateContext>
}
