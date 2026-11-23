// The state context: what UI components read through useAppState.

import { createContext, useContext } from 'react'
import type { Context } from 'react'
import { DAY_MS, HOUR_MS } from '../domain/index.ts'
import type { AppState, Ghost, NewTaskInput, TaskId, TaskPatch } from '../domain/index.ts'
import type { LoadResult, SaveResult } from '../storage/index.ts'

/** Steps of the hidden demo time control, kept here so the UI holds no time amounts. */
export const DEMO_STEPS = [
  { label: '+1 hour', ms: HOUR_MS },
  { label: '+1 day', ms: DAY_MS },
  { label: '+3 days', ms: 3 * DAY_MS },
] as const

export interface StateContextValue {
  readonly state: AppState
  /** App_Now: clock time plus the demo offset, as a Local_Instant. */
  readonly now: string
  /** deriveGhosts(state.tasks, now). */
  readonly ghosts: readonly Ghost[]
  /** computeStreak(state.history, localDate(now)). */
  readonly streak: number
  /** Latest load result; never null inside a provider (D14). */
  readonly loadResult: LoadResult
  /** Latest save result; null until the first save call. */
  readonly saveResult: SaveResult | null
  /** True while demoOffsetMs > 0. */
  readonly savingPausedForDemo: boolean
  readonly demoOffsetMs: number
  /** Each action function returns true if the domain accepted the action. */
  addTask(input: Omit<NewTaskInput, 'id'>): boolean
  updateTask(id: TaskId, patch: TaskPatch): boolean
  deleteTask(id: TaskId): boolean
  completeTask(id: TaskId): boolean
  advanceDemoTime(ms: number): void
  backToRealTime(): void
  /** DEMO-ONLY (GT-06 D1): true from the first demo panel open until reload (D3). */
  readonly demoMode: boolean
  /** DEMO-ONLY (GT-06 D1): sets demoMode to true; idempotent. */
  enableDemoMode(): void
  /**
   * DEMO-ONLY (GT-06 D1): adds a task whose dueAt may lie before App_Now, by
   * running addTask with now = dueAt and then tick at App_Now (D12).
   */
  addTaskBackdated(input: Omit<NewTaskInput, 'id'>): boolean
  /** True once the one-time Fog_Hint was seen in this browser (GT-10b); read once at mount. */
  readonly fogHintSeen: boolean
  /** Sets fogHintSeen in memory at once, then writes the separate storage key. */
  markFogHintSeen(): void
  /** DEMO-ONLY (GT-06 D1): clears fogHintSeen in memory and the key, so the hint can show again. */
  resetFogHint(): void
}

export const StateContext: Context<StateContextValue | null> =
  createContext<StateContextValue | null>(null)

/** Reads the state context. Throws outside a StateProvider (6.5). */
export function useAppState(): StateContextValue {
  const value = useContext(StateContext)
  if (value === null) {
    throw new Error('useAppState must be used inside <StateProvider>')
  }
  return value
}
