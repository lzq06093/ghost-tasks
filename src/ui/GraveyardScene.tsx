// The Graveyard_Scene (GT-07 Requirements 1 and 2, design "Scene", D14).
//
// Presentational: App passes the Ghosts, the tasks and App_Now, and the scene
// reports taps through `onGhostTap`; it never reads the State_Context, so the
// dev-only Preview_Page can render it without a provider or storage.
//
// The scene keeps its entries between renders, so a ghost keeps its slot
// while others appear or leave (D5). Each change of ghosts, tasks or now runs
// `reconcile`; slots of a first render are a pure function of the Ghost ids
// (Requirement 2.4). The box is as wide as its parent (ResizeObserver, 328 px
// when the API or a layout is missing) and as tall as `sceneHeight` gives for
// the occupied slots, with a 400 ms height transition (D30). Ghosts are placed
// from the scene bottom, so they stay on the ground while the height changes.
//
// Leaving_Ghosts (7.1 to 7.4, D9, D28): a ghost whose task is no longer
// haunted stays in its slot as a Leaving_Ghost that plays its exit, and one
// scene timer per Leaving_Ghost removes it when the exit ends (300 ms fade,
// otherwise the Tier's Dissolve length). Each Leaving_Ghost has its own
// timer, so several Dissolves play independently. A ghost that is haunted
// again before its timer fires becomes live again in the same slot, and its
// timer is cleared. Leaving_Ghosts are not counted in the group name.
//
// Modes (Requirement 9, task 11.2): the scene is `busy` while it holds more
// than 12 entries, Leaving_Ghosts included, and `reduced` while the browser
// reports prefers-reduced-motion (or the Preview_Page forces it); reduced
// wins over busy. Both are derived on every render, so the scene switches
// mode without a reload (9.7). The root carries `data-mode` and the class
// `gt-mode-<mode>` (src/index.css holds the backdrop's star twinkle in the
// busy and reduced modes). Under Reduced_Motion the height does not
// animate, and every exit lasts 300 ms: a removal timer started in another
// mode is restarted with the new mode's length, together with the exit that
// SceneGhost restarts.
//
// Fog (GT-10 Requirement 5, D27, D28): the scene derives the Fog_Level from
// the tasks and App_Now and passes it to the backdrop, and shows the Fog_Hint
// while the Fog_Hint_Conditions hold, read from the Fog_Level, the derived
// ghosts and the optional `history` prop that App fills with state.history.

import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, JSX, RefObject } from 'react'
import type { DayRecord, Ghost, Task, TaskId } from '../domain/index.ts'
import { sceneBrightness } from './energy-display.ts'
import { AnimationClockContext } from './flame-loop.ts'
// GT-10 Requirement 6: the empty-scene height, First_Run and the Empty_State.
import { EMPTY_SCENE_PX, isFirstRun } from './first-run.ts'
import { EmptyState } from './EmptyState.tsx'
import { FogHint } from './FogHint.tsx'
import { fogLevel, showFogHint } from './fog-level.ts'
import {
  exitDurationMs,
  ghostBox,
  reconcile,
  sceneHeight,
  sceneLabel,
  sceneMode,
  slotLayout,
  slotPosition,
} from './ghost-model.ts'
import type { SceneEntry } from './ghost-model.ts'
import { useReducedMotion } from './motion.ts'
import { SceneBackdrop } from './SceneBackdrop.tsx'
import { SceneGhost } from './SceneGhost.tsx'

export interface GraveyardSceneProps {
  /** deriveGhosts(tasks, now), in State_Context order. */
  readonly ghosts: readonly Ghost[]
  readonly tasks: readonly Task[]
  /** App_Now as a Local_Instant. */
  readonly now: string
  /** Called with the task id of a tapped Scene_Ghost. */
  readonly onGhostTap: (taskId: TaskId) => void
  /**
   * Shows the scene as under Reduced_Motion whatever the browser reports.
   * Only the Preview_Page sets it (`rm=1`); App leaves it out.
   */
  readonly forceReducedMotion?: boolean
  /**
   * Soul_Energy, 0 to 100; sets the backdrop's Scene_Brightness (GT-08 4.1,
   * D20). The default of 100 keeps callers without it at full brightness.
   */
  readonly soulEnergy?: number
  /**
   * state.history; only its newGhosts and late counts are read, for the
   * Fog_Hint_Conditions (GT-10 5.10 to 5.12, D27). The default of [] keeps
   * callers without it, such as the Preview_Page, unchanged.
   */
  readonly history?: readonly DayRecord[]
  /** True once the one-time Fog_Hint was seen (GT-10b); the hint shows only while false. */
  readonly fogHintSeen?: boolean
  /** Called once when the Fog_Hint starts to disperse. */
  readonly onFogHintSeen?: () => void
}

/** Scene width before the first measurement: the content width at a 360 px viewport. */
const DEFAULT_WIDTH = 328

/** Default history, one shared empty array so the prop default is stable between renders. */
const NO_HISTORY: readonly DayRecord[] = []

/** Last value of sceneMs, so two exits never share a start time. */
let lastSceneMs = 0

/**
 * Scene-local ms for the start of an exit: the page's monotonic clock where
 * the browser has one, and always above the previous value. It only tells
 * two exits of the same ghost apart; how long an exit lasts is measured by
 * its own timer. It is not App_Now and never reaches the State_Context.
 */
function sceneMs(): number {
  const clock = typeof performance === 'object' && typeof performance.now === 'function' ? performance.now() : 0
  lastSceneMs = Math.max(clock, lastSceneMs + 0.001)
  return lastSceneMs
}

/** The timer that removes one Leaving_Ghost, the exit it belongs to and whether it times the reduced fade. */
interface RemovalTimer {
  readonly startedAt: number
  readonly reduced: boolean
  readonly id: ReturnType<typeof setTimeout>
}

/** Width of the element in px, kept current by a ResizeObserver; DEFAULT_WIDTH until known. */
function useElementWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(DEFAULT_WIDTH)
  // Before paint, so the first frame already has the measured layout.
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) {
      return undefined
    }
    const read = (): void => {
      const measured = element.clientWidth
      if (measured > 0) {
        setWidth(measured)
      }
    }
    read()
    if (typeof ResizeObserver !== 'function') {
      return undefined
    }
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return width
}

interface SceneState {
  readonly ghosts: readonly Ghost[]
  readonly tasks: readonly Task[]
  readonly now: string
  readonly entries: readonly SceneEntry[]
}

export function GraveyardScene({
  ghosts,
  tasks,
  now,
  onGhostTap,
  forceReducedMotion = false,
  soulEnergy = 100,
  history = NO_HISTORY,
  fogHintSeen = false,
  onFogHintSeen,
}: GraveyardSceneProps): JSX.Element {
  const { frozenAt } = useContext(AnimationClockContext)
  const rootRef = useRef<HTMLDivElement>(null)
  const width = useElementWidth(rootRef)
  const reducedMotion = useReducedMotion() || forceReducedMotion

  // The entries are state derived from the previous entries and new props,
  // updated during render as React advises for such state.
  const [scene, setScene] = useState<SceneState>(() => ({
    ghosts,
    tasks,
    now,
    // No earlier entries, so every entry is live.
    entries: reconcile([], ghosts, tasks, now, 0),
  }))
  let entries = scene.entries
  if (scene.ghosts !== ghosts || scene.tasks !== tasks || scene.now !== now) {
    entries = reconcile(scene.entries, ghosts, tasks, now, sceneMs())
    setScene({ ghosts, tasks, now, entries })
  }

  // One removal timer per Leaving_Ghost, keyed by task id. A timer whose
  // ghost is live again, gone, or leaving in a newer exit is cleared; so is
  // one started before Reduced_Motion turned on or off, because SceneGhost
  // then starts the exit of the new mode from its beginning.
  const timersRef = useRef(new Map<TaskId, RemovalTimer>())
  const committed = scene.entries
  useEffect(() => {
    const timers = timersRef.current
    const leaving = new Map<TaskId, SceneEntry>()
    for (const entry of committed) {
      if (entry.leaving !== null) leaving.set(entry.taskId, entry)
    }
    for (const [taskId, timer] of timers) {
      if (leaving.get(taskId)?.leaving?.startedAt !== timer.startedAt || timer.reduced !== reducedMotion) {
        clearTimeout(timer.id)
        timers.delete(taskId)
      }
    }
    for (const entry of leaving.values()) {
      if (entry.leaving === null || timers.has(entry.taskId)) continue
      const { taskId } = entry
      const { startedAt } = entry.leaving
      const id = setTimeout(() => {
        timers.delete(taskId)
        setScene((s) => ({
          ...s,
          entries: s.entries.filter((e) => e.taskId !== taskId || e.leaving?.startedAt !== startedAt),
        }))
      }, exitDurationMs(entry.leaving.exit, entry.kind, reducedMotion))
      timers.set(taskId, { startedAt, reduced: reducedMotion, id })
    }
  }, [committed, reducedMotion])
  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) clearTimeout(timer.id)
      timers.clear()
    }
  }, [])

  // More than 12 entries use the Busy_Mode grid, as reconcile's slots do (D19).
  const layout = slotLayout(entries.length)
  const mode = sceneMode(entries.length, reducedMotion)
  // GT-10 Requirement 6 (D11, D30): the empty scene is EMPTY_SCENE_PX high at
  // every width, so the Empty_State fits; the 400 ms transition still applies.
  const empty = tasks.length === 0
  const height = empty
    ? EMPTY_SCENE_PX
    : sceneHeight(
        width,
        entries.map((entry) => entry.slot),
        layout === 'busy',
      )
  const box = { width, height }
  const liveCount = entries.filter((entry) => entry.leaving === null).length

  // Fog and Fog_Hint, derived on every render (GT-10 5.1, 5.12). The hint
  // counts the derived `ghosts`, not the entries, so a Leaving_Ghost that is
  // still dissolving does not hide it (No_Scene_Ghost).
  const level = fogLevel(tasks, now)
  const conditions = showFogHint(level, ghosts.length, history)
  // GT-10b: the hint is one-time. `localSeen` covers a parent that does not track
  // the flag; `hintOn` keeps the element mounted while it disperses.
  const [localSeen, setLocalSeen] = useState(false)
  const [hintOn, setHintOn] = useState(false)
  // A new key per ended disperse, so a Replay mounts a fresh hint that condenses from the start.
  const [hintKey, setHintKey] = useState(0)
  const [prevSeen, setPrevSeen] = useState(fogHintSeen)
  if (prevSeen !== fogHintSeen) {
    setPrevSeen(fogHintSeen)
    setLocalSeen(false)
  }
  const hold = conditions && !fogHintSeen && !localSeen
  if (hold && !hintOn) setHintOn(true)

  const frozen = frozenAt !== null
  const style = (frozen ? { height, '--gt-t': `${frozenAt}ms` } : { height }) as CSSProperties
  // The height grows and shrinks over 400 ms, except under Reduced_Motion (D30).
  const heightMotion = mode === 'reduced' ? '' : ' transition-[height] duration-400 ease-out'

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={sceneLabel(liveCount)}
      data-mode={mode}
      className={`relative isolate mt-4 w-full overflow-hidden rounded-3xl gt-mode-${mode}${heightMotion}${frozen ? ' gt-frozen' : ''}`}
      style={style}
    >
      <SceneBackdrop brightness={sceneBrightness(soulEnergy)} fogLevel={level} />
      {/* After the backdrop and before the ghosts: above the dim rect, below every Scene_Ghost (D28). */}
      {hintOn && (
        <FogHint
          key={hintKey}
          hold={hold}
          calm={mode !== 'full'}
          frozen={frozen}
          onDisperse={() => {
            setLocalSeen(true)
            onFogHintSeen?.()
          }}
          onGone={() => {
            setHintOn(false)
            setHintKey((k) => k + 1)
          }}
        />
      )}
      {/* GT-10 Requirement 6 (D31): the Empty_State, after the Fog_Hint and before the ghosts. */}
      {empty && <EmptyState firstRun={isFirstRun(tasks.length, history.length)} />}
      {entries.map((entry) => (
        <SceneGhost
          key={entry.taskId}
          entry={entry}
          position={slotPosition(entry.slot, layout, box)}
          box={ghostBox(entry.kind, width, layout)}
          layout={layout}
          mode={mode}
          sceneWidth={width}
          onTap={onGhostTap}
        />
      ))}
    </div>
  )
}
