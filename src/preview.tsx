// DEV-ONLY preview (GT-07 D10)
//
// Entry of ghost-preview.html (D24). It renders one named view of Ghost_Figures
// for screenshots and is never imported by a production file; `vite build`
// takes index.html as its only input, so this file is never bundled.
//
// Query: ?view=<name>&t=<ms>&rm=1
//   view  which view to render; an unknown view lists the view names
//   t     freezes the animation clock at t ms (live time when absent or not finite)
//   rm=1  renders every figure with motion "still", and every scene and
//         Scene_Ghost in the Reduced_Motion mode (GT-07 11.2)
//
// The "faces" view shows every Expression side by side, plus one figure
// frozen at its first blink (closed eyes) at or after t.
//
// The scene views render the Graveyard_Scene from fixed sample tasks at a
// fixed App_Now, without a StateProvider or storage (D14): "main" is the
// Task_Screen with three ghosts, one of each Tier (2, 30 and 80 hours
// overdue), and its Task_List; "scene6" and "scene7" show six and seven
// ghosts, the one-row and the two-row scene height (D30); "busy13" shows 13
// ghosts of mixed Tiers, so the scene is in Busy_Mode (Requirement 9.1).
//
// The dissolve views ("dissolve-wisp", "dissolve-phantom", "dissolve-wraith")
// show one Leaving_Ghost of that Tier in slot 0 of a one-row scene, playing
// its Dissolve with elapsedMs = t, so `t` picks the frozen frame.
//
// The easter egg views ("egg-react1", "egg-react2", "egg-burst", "egg-merge",
// "egg-angry") show a one-row scene with a Wisp in the middle (slot 0), a
// Wraith in the rightmost column (slot 2) and a Phantom in the leftmost
// column (slot 5), all held in that egg phase. `t` is the time into the
// phase; flames and the appear fade are frozen at STILL_T, so every shot
// shows full ghosts. The edge columns show that each reaction stays inside
// the scene (task 11.1 note E1).
//
// The status views (GT-08 D16) show the Status_Row with motion "still", so
// nothing animates and no feedback times out: "status-100", "status-50" and
// "status-0" (streaks 12, 1 and 0) draw a one-row-high Backdrop at that
// Soul_Energy's Scene_Brightness directly above the row (Requirement 6.4);
// "status-feedback" shows energy 80, streak 3 and a "+10" feedback;
// "status-worst" (100, 999, "+100") is the widest row, for measurement only.
// "main" shows the row at energy 70, streak 2, with the matching brightness.
//
// The view components are exported only so React Fast Refresh can update
// them in the dev server (oxlint react/only-export-components); nothing
// imports them.

import { StrictMode, useRef } from 'react'
import type { CSSProperties, JSX } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fredoka'
import '@fontsource-variable/nunito'
import './index.css'
import { HOUR_MS, MINUTE_MS, addTask, createInitialState, deriveGhosts } from './domain/index.ts'
import type { Ghost, GhostKind, Task } from './domain/index.ts'
import { toLocalInstant } from './state/index.ts'
import { ADD_BUTTON } from './ui/classes.ts'
import type { EggState } from './ui/easter-egg.ts'
import { sceneBrightness } from './ui/energy-display.ts'
import type { Expression } from './ui/figure-geometry.ts'
import { AnimationClockContext } from './ui/flame-loop.ts'
import { STILL_T, blinkClosed } from './ui/flame-model.ts'
import { GhostFigure } from './ui/GhostFigure.tsx'
import type { FigureMotion } from './ui/GhostFigure.tsx'
import { TIERS, ghostBox, sceneHeight, seedOf, slotPosition } from './ui/ghost-model.ts'
import type { SceneEntry, SceneMode } from './ui/ghost-model.ts'
import { GraveyardScene } from './ui/GraveyardScene.tsx'
import { SceneBackdrop } from './ui/SceneBackdrop.tsx'
import { SceneGhost } from './ui/SceneGhost.tsx'
import { StatusRowView } from './ui/StatusRow.tsx'
import type { ShownFeedback } from './ui/StatusRow.tsx'
import { TaskList } from './ui/TaskList.tsx'

const VIEWS = [
  'wisp',
  'phantom',
  'wraith',
  'trio',
  'faces',
  'main',
  'scene6',
  'scene7',
  'busy13',
  'dissolve-wisp',
  'dissolve-phantom',
  'dissolve-wraith',
  'egg-react1',
  'egg-react2',
  'egg-burst',
  'egg-merge',
  'egg-angry',
  'status-100',
  'status-50',
  'status-0',
  'status-feedback',
  'status-worst',
] as const
type View = (typeof VIEWS)[number]

/** Fixed task ids, so the seeds and therefore every frame stay the same. */
const PREVIEW_IDS: Readonly<Record<GhostKind, string>> = {
  wisp: 'preview-wisp',
  phantom: 'preview-phantom',
  wraith: 'preview-wraith',
}

const TIER_ORDER: readonly GhostKind[] = ['wisp', 'phantom', 'wraith']

function isView(name: string): name is View {
  return (VIEWS as readonly string[]).includes(name)
}

/** `t` as a frozen time in ms, or null for live time. */
function parseFrozenAt(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return null
  }
  const t = Number(raw)
  return Number.isFinite(t) ? t : null
}

interface FigureProps {
  readonly tier: GhostKind
  readonly motion: FigureMotion
  /** Base_Width in px; the figure is 2 x body width = 2 x base x Tier scale wide. */
  readonly baseWidth: number
}

export function PreviewFigure({ tier, motion, baseWidth }: FigureProps): JSX.Element {
  return (
    <GhostFigure
      tier={tier}
      seed={seedOf(PREVIEW_IDS[tier])}
      expression={TIERS[tier].face}
      motion={motion}
      idPrefix={tier}
      width={2 * baseWidth * TIERS[tier].scale}
    />
  )
}

interface FaceCell {
  readonly name: string
  readonly expression: Expression
  /** The Tier the Expression is mostly seen on (default face, egg or dissolve). */
  readonly tier: GhostKind
  /** Freeze this cell at its first closed-eye time. */
  readonly blink?: boolean
}

const FACE_CELLS: readonly FaceCell[] = [
  { name: 'shy', expression: 'shy', tier: 'wisp' },
  { name: 'pout', expression: 'pout', tier: 'phantom' },
  { name: 'angry', expression: 'angry', tier: 'wraith' },
  { name: 'oh', expression: 'oh', tier: 'wisp' },
  { name: 'huff', expression: 'huff', tier: 'phantom' },
  { name: 'happy', expression: 'happy', tier: 'wisp' },
  { name: 'calm', expression: 'calm', tier: 'phantom' },
  { name: 'panic', expression: 'panic', tier: 'wraith' },
  { name: 'blink', expression: 'pout', tier: 'phantom', blink: true },
]

/** First time at or after `from` (5 ms steps) at which the eyes are closed. */
function firstBlinkAt(seed: number, from: number): number {
  for (let t = from; t < from + 7000; t += 5) {
    if (blinkClosed(seed, t)) {
      return t
    }
  }
  return from
}

export function FacesView({ motion, frozenAt }: { readonly motion: FigureMotion; readonly frozenAt: number | null }): JSX.Element {
  // Three columns at a 360 px viewport; capped so wide windows stay compact.
  const width = Math.floor((Math.min(window.innerWidth, 720) - 48) / 3)
  return (
    <div className="grid grid-cols-3 gap-x-2 gap-y-3 px-4 py-6">
      {FACE_CELLS.map((cell) => {
        const seed = seedOf(`preview-face-${cell.name}`)
        const figure = (
          <GhostFigure
            tier={cell.tier}
            seed={seed}
            expression={cell.expression}
            motion={motion}
            idPrefix={cell.name}
            width={width}
          />
        )
        const blinkT = cell.blink === true ? firstBlinkAt(seed, frozenAt ?? STILL_T) : null
        return (
          <figure key={cell.name} className="flex flex-col items-center">
            {blinkT === null ? (
              figure
            ) : (
              <AnimationClockContext.Provider value={{ frozenAt: blinkT }}>
                <div className="gt-frozen" style={{ '--gt-t': `${blinkT}ms` } as CSSProperties}>
                  {figure}
                </div>
              </AnimationClockContext.Provider>
            )}
            <figcaption className="mt-1 text-sm text-[#A99FCB]">
              {cell.name} ({cell.tier})
            </figcaption>
          </figure>
        )
      })}
    </div>
  )
}

// --- Scene views ------------------------------------------------------------------

/** Fixed App_Now of the scene views: 2026-10-31 12:00 UTC, written with the host offset. */
const SCENE_NOW_MS = Date.UTC(2026, 9, 31, 12, 0)

interface SampleTask {
  /** Fixed id, so the seed and the slot stay the same. */
  readonly id: string
  readonly title: string
  readonly subject: string
  /** App_Now minus dueAt. */
  readonly overdueMs: number
}

interface SampleScene {
  readonly tasks: readonly Task[]
  readonly now: string
  readonly ghosts: readonly Ghost[]
}

/**
 * Tasks built with the domain addTask, all added one minute before the
 * oldest due time (a due time may not lie before the time of adding), so the
 * Ghost order is the list order. Slots 0, 1, 2 are the centre, left and
 * right columns, so the main view shows Wisp, Phantom and Wraith from left
 * to right.
 */
function sampleScene(samples: readonly SampleTask[]): SampleScene {
  const now = toLocalInstant(SCENE_NOW_MS)
  const addedAt = toLocalInstant(SCENE_NOW_MS - Math.max(...samples.map((s) => s.overdueMs)) - MINUTE_MS)
  let state = createInitialState(addedAt)
  for (const s of samples) {
    const dueAt = toLocalInstant(SCENE_NOW_MS - s.overdueMs)
    state = addTask(state, { id: s.id, title: s.title, subject: s.subject, dueAt }, addedAt)
  }
  return { tasks: state.tasks, now, ghosts: deriveGhosts(state.tasks, now) }
}

const MAIN_SCENE = sampleScene([
  { id: 'preview-main-phantom', title: 'Lab report', subject: 'Chemistry', overdueMs: 30 * HOUR_MS },
  { id: 'preview-main-wisp', title: 'Math worksheet', subject: 'Maths', overdueMs: 2 * HOUR_MS },
  { id: 'preview-main-wraith', title: 'Essay draft', subject: 'English', overdueMs: 80 * HOUR_MS },
])

/** Seven ghosts of mixed Tiers; scene6 uses the first six. */
const CROWD: readonly SampleTask[] = [
  { id: 'preview-crowd-1', title: 'Lab report', subject: 'Chemistry', overdueMs: 30 * HOUR_MS },
  { id: 'preview-crowd-2', title: 'Math worksheet', subject: 'Maths', overdueMs: 2 * HOUR_MS },
  { id: 'preview-crowd-3', title: 'Essay draft', subject: 'English', overdueMs: 80 * HOUR_MS },
  { id: 'preview-crowd-4', title: 'Flash cards', subject: 'Spanish', overdueMs: 10 * HOUR_MS },
  { id: 'preview-crowd-5', title: 'History notes', subject: 'History', overdueMs: 50 * HOUR_MS },
  { id: 'preview-crowd-6', title: 'Physics problems', subject: 'Physics', overdueMs: 100 * HOUR_MS },
  { id: 'preview-crowd-7', title: 'Read chapter 4', subject: 'Biology', overdueMs: 20 * HOUR_MS },
]

const SCENE6 = sampleScene(CROWD.slice(0, 6))
const SCENE7 = sampleScene(CROWD)

/** Six more ghosts after CROWD: 13 in all, one more than the normal grid holds. */
const BUSY_EXTRA: readonly SampleTask[] = [
  { id: 'preview-busy-8', title: 'Vocab quiz', subject: 'French', overdueMs: 5 * HOUR_MS },
  { id: 'preview-busy-9', title: 'Lab safety form', subject: 'Chemistry', overdueMs: 60 * HOUR_MS },
  { id: 'preview-busy-10', title: 'Poem analysis', subject: 'English', overdueMs: 90 * HOUR_MS },
  { id: 'preview-busy-11', title: 'Map exercise', subject: 'Geography', overdueMs: 14 * HOUR_MS },
  { id: 'preview-busy-12', title: 'Coding kata', subject: 'Computing', overdueMs: 40 * HOUR_MS },
  { id: 'preview-busy-13', title: 'Revision plan', subject: 'Maths', overdueMs: 75 * HOUR_MS },
]

const BUSY13 = sampleScene([...CROWD, ...BUSY_EXTRA])

/** Taps and card buttons do nothing on the Preview_Page. */
function ignore(): void {
  // The preview has no state to change.
}

/** Soul_Energy and streak of the main view (D16). */
const MAIN_ENERGY = 70
const MAIN_STREAK = 2

/** The Task_Screen as App lays it out, with the Status_Row at energy 70, streak 2 (D16). */
export function MainView({ scene, reduced }: { readonly scene: SampleScene; readonly reduced: boolean }): JSX.Element {
  const headingRef = useRef<HTMLHeadingElement>(null)
  return (
    <div className="font-sans text-[#EDE7FF]">
      <div className="mx-auto w-full max-w-xl px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))]">
        <h1 className="text-3xl font-bold">Ghost Tasks</h1>
        <GraveyardScene
          ghosts={scene.ghosts}
          tasks={scene.tasks}
          now={scene.now}
          onGhostTap={ignore}
          forceReducedMotion={reduced}
          soulEnergy={MAIN_ENERGY}
        />
        <StatusRowView soulEnergy={MAIN_ENERGY} streak={MAIN_STREAK} feedback={null} motion="still" />
        <TaskList
          tasks={scene.tasks}
          now={scene.now}
          headingRef={headingRef}
          onEdit={ignore}
          onDelete={ignore}
          onComplete={ignore}
        />
      </div>
      <button type="button" aria-label="Add task" className={ADD_BUTTON} onClick={ignore}>
        +
      </button>
    </div>
  )
}

export function SceneView({ scene, reduced }: { readonly scene: SampleScene; readonly reduced: boolean }): JSX.Element {
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-6">
      <GraveyardScene
        ghosts={scene.ghosts}
        tasks={scene.tasks}
        now={scene.now}
        onGhostTap={ignore}
        forceReducedMotion={reduced}
      />
    </div>
  )
}

/** Content width of the Task_Screen column at this viewport: max-w-xl (576 px) less px-4 on both sides. */
function columnWidth(): number {
  return Math.min(window.innerWidth, 576) - 32
}

/** Scene mode of the hand-built scenes: full, or reduced with rm=1 (they never hold more than 12 ghosts). */
function previewMode(reduced: boolean): SceneMode {
  return reduced ? 'reduced' : 'full'
}

/**
 * One Leaving_Ghost of `tier` in slot 0 of a one-row scene, playing its
 * Dissolve; with rm=1 the Reduced_Motion fade instead.
 */
export function DissolveView({ tier, reduced }: { readonly tier: GhostKind; readonly reduced: boolean }): JSX.Element {
  const width = columnWidth()
  const height = sceneHeight(width, [0], false)
  const entry: SceneEntry = {
    taskId: `preview-dissolve-${tier}`,
    slot: 0,
    kind: tier,
    title: 'Preview ghost',
    overdueMs: { wisp: 2, phantom: 30, wraith: 80 }[tier] * HOUR_MS,
    leaving: { exit: 'dissolve', startedAt: 0 },
  }
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-6">
      <div className="relative mt-4 w-full overflow-hidden rounded-3xl" style={{ height }}>
        <SceneBackdrop />
        <SceneGhost
          entry={entry}
          position={slotPosition(0, 'normal', { width, height })}
          box={ghostBox(tier, width, 'normal')}
          layout="normal"
          mode={previewMode(reduced)}
          sceneWidth={width}
          onTap={ignore}
        />
      </div>
    </div>
  )
}

type EggViewName = 'egg-react1' | 'egg-react2' | 'egg-burst' | 'egg-merge' | 'egg-angry'

/** The held egg state of each egg view: the phase and the taps counted to reach it. */
const EGG_VIEWS: Readonly<Record<EggViewName, EggState>> = {
  'egg-react1': { phase: 'react1', count: 1 },
  'egg-react2': { phase: 'react2', count: 2 },
  'egg-burst': { phase: 'burst', count: 3 },
  'egg-merge': { phase: 'merge', count: 3 },
  'egg-angry': { phase: 'angry', count: 3 },
}

function isEggView(view: View): view is EggViewName {
  return view in EGG_VIEWS
}

/** Ghosts of the egg views: the middle column and both edge columns. */
const EGG_GHOSTS: readonly { readonly kind: GhostKind; readonly slot: number }[] = [
  { kind: 'wisp', slot: 0 },
  { kind: 'wraith', slot: 2 },
  { kind: 'phantom', slot: 5 },
]

/** Three live Scene_Ghosts held in one egg phase, `eggT` ms into it (live when null). */
export function EggView({
  egg,
  eggT,
  reduced,
}: {
  readonly egg: EggState
  readonly eggT: number | null
  readonly reduced: boolean
}): JSX.Element {
  const width = columnWidth()
  const slots = EGG_GHOSTS.map((g) => g.slot)
  const height = sceneHeight(width, slots, false)
  const ghosts = EGG_GHOSTS.map(({ kind, slot }) => {
    const entry: SceneEntry = {
      taskId: `preview-egg-${kind}`,
      slot,
      kind,
      title: `Preview ${kind}`,
      overdueMs: { wisp: 2, phantom: 30, wraith: 80 }[kind] * HOUR_MS,
      leaving: null,
    }
    return (
      <SceneGhost
        key={kind}
        entry={entry}
        position={slotPosition(slot, 'normal', { width, height })}
        box={ghostBox(kind, width, 'normal')}
        layout="normal"
        mode={previewMode(reduced)}
        sceneWidth={width}
        onTap={ignore}
        initialEgg={egg}
      />
    )
  })
  const sceneBox = (
    <div data-part="egg-scene" className="relative mt-4 w-full overflow-hidden rounded-3xl" style={{ height }}>
      <SceneBackdrop />
      {ghosts}
    </div>
  )
  if (eggT === null) {
    return <div className="mx-auto w-full max-w-xl px-4 pt-6">{sceneBox}</div>
  }
  // Figures at STILL_T (full flames, appear finished), the egg at eggT.
  const frozenStyle = { '--gt-t': `${STILL_T}ms`, '--gt-egg-t': `${eggT}ms` } as CSSProperties
  return (
    <AnimationClockContext.Provider value={{ frozenAt: STILL_T }}>
      <div className="gt-frozen mx-auto w-full max-w-xl px-4 pt-6" style={frozenStyle}>
        {sceneBox}
      </div>
    </AnimationClockContext.Provider>
  )
}

type StatusViewName = 'status-100' | 'status-50' | 'status-0' | 'status-feedback' | 'status-worst'

interface StatusSample {
  readonly soulEnergy: number
  readonly streak: number
  readonly feedback: ShownFeedback | null
  /** Draw a one-row-high Backdrop at this Soul_Energy's brightness above the row (6.4). */
  readonly backdrop: boolean
}

/** The fixed values of each status view (D16). */
const STATUS_VIEWS: Readonly<Record<StatusViewName, StatusSample>> = {
  'status-100': { soulEnergy: 100, streak: 12, feedback: null, backdrop: true },
  'status-50': { soulEnergy: 50, streak: 1, feedback: null, backdrop: true },
  'status-0': { soulEnergy: 0, streak: 0, feedback: null, backdrop: true },
  'status-feedback': { soulEnergy: 80, streak: 3, feedback: { delta: 10, token: 1 }, backdrop: false },
  'status-worst': { soulEnergy: 100, streak: 999, feedback: { delta: 100, token: 1 }, backdrop: false },
}

function isStatusView(view: View): view is StatusViewName {
  return view in STATUS_VIEWS
}

/** A Status_Row with motion "still", optionally below a one-row-high Backdrop. */
export function StatusView({ sample }: { readonly sample: StatusSample }): JSX.Element {
  const height = sceneHeight(columnWidth(), [0], false)
  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-6 font-sans text-[#EDE7FF]">
      {sample.backdrop ? (
        <div className="relative mt-4 w-full overflow-hidden rounded-3xl" style={{ height }}>
          <SceneBackdrop brightness={sceneBrightness(sample.soulEnergy)} />
        </div>
      ) : null}
      <StatusRowView
        soulEnergy={sample.soulEnergy}
        streak={sample.streak}
        feedback={sample.feedback}
        motion="still"
      />
    </div>
  )
}

export function ViewList(): JSX.Element {
  return (
    <div className="p-6 text-[#EDE7FF]">
      <h1 className="mb-3 text-lg font-bold">Ghost preview views</h1>
      <ul className="list-disc pl-6">
        {VIEWS.map((name) => (
          <li key={name}>
            <a className="underline" href={`?view=${name}&t=1700`}>
              {name}
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function PreviewView({
  view,
  motion,
  frozenAt,
}: {
  readonly view: View
  readonly motion: FigureMotion
  readonly frozenAt: number | null
}): JSX.Element {
  // rm=1: the still figures of the single-figure views, and the Reduced_Motion mode of every scene.
  const reduced = motion === 'still'
  if (view === 'faces') {
    return <FacesView motion={motion} frozenAt={frozenAt} />
  }
  if (view === 'dissolve-wisp') {
    return <DissolveView tier="wisp" reduced={reduced} />
  }
  if (view === 'dissolve-phantom') {
    return <DissolveView tier="phantom" reduced={reduced} />
  }
  if (view === 'dissolve-wraith') {
    return <DissolveView tier="wraith" reduced={reduced} />
  }
  if (isEggView(view)) {
    return <EggView egg={EGG_VIEWS[view]} eggT={frozenAt} reduced={reduced} />
  }
  if (isStatusView(view)) {
    return <StatusView sample={STATUS_VIEWS[view]} />
  }
  if (view === 'main') {
    return <MainView scene={MAIN_SCENE} reduced={reduced} />
  }
  if (view === 'scene6') {
    return <SceneView scene={SCENE6} reduced={reduced} />
  }
  if (view === 'scene7') {
    return <SceneView scene={SCENE7} reduced={reduced} />
  }
  if (view === 'busy13') {
    return <SceneView scene={BUSY13} reduced={reduced} />
  }
  if (view === 'trio') {
    // Narrow screens use the phone Base_Width (64 px); wide shots draw larger.
    const base = window.innerWidth < 480 ? 64 : 120
    return (
      <div className="flex min-h-screen items-end justify-center gap-4 px-4 pb-10">
        {TIER_ORDER.map((tier) => (
          <PreviewFigure key={tier} tier={tier} motion={motion} baseWidth={base} />
        ))}
      </div>
    )
  }
  return (
    <div className="flex min-h-screen items-center justify-center">
      <PreviewFigure tier={view} motion={motion} baseWidth={80} />
    </div>
  )
}

export function Preview(): JSX.Element {
  const params = new URLSearchParams(window.location.search)
  const viewName = params.get('view') ?? ''
  const frozenAt = parseFrozenAt(params.get('t'))
  const motion: FigureMotion = params.get('rm') === '1' ? 'still' : 'live'

  const frozenStyle =
    frozenAt === null ? undefined : ({ '--gt-t': `${frozenAt}ms` } as CSSProperties)

  return (
    <AnimationClockContext.Provider value={{ frozenAt }}>
      <main
        className={`min-h-screen bg-[#171230] ${frozenAt === null ? '' : 'gt-frozen'}`}
        style={frozenStyle}
      >
        {isView(viewName) ? <PreviewView view={viewName} motion={motion} frozenAt={frozenAt} /> : <ViewList />}
      </main>
    </AnimationClockContext.Provider>
  )
}

const container = document.getElementById('preview-root')
if (container !== null) {
  createRoot(container).render(
    <StrictMode>
      <Preview />
    </StrictMode>,
  )
}
