// Ghost_Helpers (GT-07, Requirement 11.1, D3): pure presentation rules for
// the Graveyard_Scene. Imports only the domain barrel and ./format.ts and
// touches no browser API, clock or global random source.
//
// Sections:
//   1. Tier parameters
//   2. Seeded_Random
//   3. Names and exits
//   4. Slot layout
//   5. Reconcile
//   6. Easter egg fit

import { MINUTE_MS, isValidInstant, taskStatus } from '../domain/index.ts'
import type { Ghost, GhostKind, Task, TaskId } from '../domain/index.ts'
import { durationText } from './format.ts'

// ---------------------------------------------------------------------------
// 1. Tier parameters
// ---------------------------------------------------------------------------

/** One face of the Ghost_Figure (Requirement 4, design "Faces"). */
export type Expression = 'shy' | 'pout' | 'angry' | 'oh' | 'huff' | 'happy' | 'calm' | 'panic'

/** How a Leaving_Ghost exits (D9). */
export type Exit = 'dissolve' | 'fade'

export interface TierParams {
  /** Body width as a fraction of Base_Width (Requirement 3.6). */
  readonly scale: number
  /** Flame_Tongue counts of the outer, middle and inner layer. */
  readonly tongues: readonly [number, number, number]
  /** Flame height factor h. */
  readonly height: number
  /** Flame speed factor v. */
  readonly speed: number
  /** Pulse strength p; scales the flame surge (D17). */
  readonly pulse: number
  /** Body pulse period in seconds. */
  readonly periodS: number
  /** Main gradient, bottom to top. */
  readonly main: readonly [string, string, string]
  /** Inner (middle layer) gradient, bottom to top. */
  readonly inner: readonly [string, string]
  /** Paint of the outer and middle Body_Layer, body and flame together (D67, D68). */
  readonly paint: TierPaint
  readonly glow: string
  readonly spark: string
  /** Default Expression while no reaction or Dissolve plays (Requirement 4.2). */
  readonly face: Expression
}
export interface GradientStop {
  readonly offset: number
  readonly color: string
}
/** A userSpaceOnUse linear gradient in figure units. */
export interface LayerPaint {
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
  readonly stops: readonly GradientStop[]
}
/** One gradient per layer covers its body and its Head_Flame (D67). The inner layer is plain white. */
export interface TierPaint {
  readonly outer: LayerPaint
  readonly middle: LayerPaint
}
/** Tail tip (y 145) to the flame top (y 24): the old body stops at y 105.5 and y 66 fall at these offsets. */
const MID_OFFSET = 39.5 / 121
const TOP_OFFSET = 79 / 121
/**
 * Phantom and Wraith: the body keeps its bottom-to-top gradient (main from
 * y 145 to 66 with the middle colour halfway). Above the head the outer
 * layer stays at its dark top colour up to the flame tips; the middle layer
 * turns back to its light bottom colour at the tips (D67).
 */
function verticalPaint(main: readonly [string, string, string], inner: readonly [string, string]): TierPaint {
  return {
    outer: {
      x1: 0,
      y1: 145,
      x2: 0,
      y2: 24,
      stops: [
        { offset: 0, color: main[0] },
        { offset: MID_OFFSET, color: main[1] },
        { offset: TOP_OFFSET, color: main[2] },
      ],
    },
    middle: {
      x1: 0,
      y1: 145,
      x2: 0,
      y2: 24,
      stops: [
        { offset: 0, color: inner[0] },
        { offset: TOP_OFFSET, color: inner[1] },
        { offset: 1, color: inner[0] },
      ],
    },
  }
}
const PHANTOM_MAIN = ['#B9E4FF', '#9FA6FF', '#6A55E6'] as const
const PHANTOM_INNER = ['#E6F2FF', '#B7B0FF'] as const
const WRAITH_MAIN = ['#FFB4E4', '#C084FF', '#5B33C8'] as const
const WRAITH_INNER = ['#FFE0F4', '#C9A2FF'] as const
/** Tier table from docs/visual-design.md sections 2 and 5 and design D17. */
export const TIERS: Readonly<Record<GhostKind, TierParams>> = {
  wisp: {
    scale: 0.6,
    tongues: [12, 8, 5],
    height: 0.72,
    speed: 0.85,
    pulse: 0.75,
    periodS: 3.4,
    main: ['#B6FFD0', '#6FE8E0', '#3C9CF2'],
    inner: ['#E2FFE9', '#8FDCFF'],
    // D68: diagonal gradients, mint at the lower left, blue only past the
    // upper-right shoulder. The body reaches offset 0.697 (outer) and 0.462
    // (middle); the stops at 0.70 and 0.47 hold the colour the original
    // two- and three-stop gradients have there, so the body is unchanged. Past
    // them the flame turns back to teal and pale mint (D67).
    paint: {
      outer: {
        x1: 30,
        y1: 146,
        x2: 110,
        y2: 50,
        stops: [
          { offset: 0, color: '#B6FFD0' },
          { offset: 0.62, color: '#6FE8E0' },
          { offset: 0.7, color: '#64D8E4' },
          { offset: 0.85, color: '#6FE8E0' },
        ],
      },
      middle: {
        x1: 30,
        y1: 146,
        x2: 150,
        y2: 0,
        stops: [
          { offset: 0, color: '#E2FFE9' },
          { offset: 0.47, color: '#BBEFF3' },
          { offset: 0.6, color: '#E2FFE9' },
        ],
      },
    },
    glow: '#7FF0E0',
    spark: '#A8F5E0',
    face: 'shy',
  },
  phantom: {
    scale: 0.8,
    tongues: [15, 10, 6],
    height: 1,
    speed: 1,
    pulse: 1,
    periodS: 3.0,
    main: PHANTOM_MAIN,
    inner: PHANTOM_INNER,
    paint: verticalPaint(PHANTOM_MAIN, PHANTOM_INNER),
    glow: '#C9B6FF',
    spark: '#C2C0FF',
    face: 'pout',
  },
  wraith: {
    scale: 1.0,
    tongues: [18, 13, 7],
    height: 1.25,
    speed: 1.4,
    pulse: 1.4,
    periodS: 2.6,
    main: WRAITH_MAIN,
    inner: WRAITH_INNER,
    paint: verticalPaint(WRAITH_MAIN, WRAITH_INNER),
    glow: '#7C5CD6',
    spark: '#D79BFF',
    face: 'angry',
  },
}

// ---------------------------------------------------------------------------
// 2. Seeded_Random
// ---------------------------------------------------------------------------

const TWO_POW_32 = 4_294_967_296

/** 32-bit FNV-1a hash of the UTF-16 code units of a task id. */
export function seedOf(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function rotl32(x: number, r: number): number {
  return (x << r) | (x >>> (32 - r))
}

/**
 * Stateless value in [0, 1) for a seed and a list of integers: murmur3 body
 * rounds per integer, then the murmur3 finaliser, divided by 2^32.
 * Non-integers are truncated to 32-bit integers first.
 */
export function hash01(seed: number, ...ints: readonly number[]): number {
  let h = seed >>> 0
  for (const n of ints) {
    let k = Math.imul(n | 0, 0xcc9e2d51)
    k = rotl32(k, 15)
    k = Math.imul(k, 0x1b873593)
    h ^= k
    h = rotl32(h, 13)
    h = (Math.imul(h, 5) + 0xe6546b64) | 0
  }
  h ^= ints.length
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / TWO_POW_32
}

/** Mulberry32 generator: a deterministic sequence of values in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / TWO_POW_32
  }
}

// ---------------------------------------------------------------------------
// 3. Names and exits
// ---------------------------------------------------------------------------

/**
 * Ghost_Name, e.g. "Essay draft, 4 days overdue". Uses the same words as the
 * Task_Card Status_Text, including its 1-minute minimum (Requirement 10.1).
 */
export function ghostName(title: string, overdueMs: number): string {
  return `${title}, ${durationText(Math.max(MINUTE_MS, overdueMs))} overdue`
}

/** Accessible name of the Graveyard_Scene group (Requirement 1.7). */
export function sceneLabel(n: number): string {
  if (n === 0) {
    return 'Graveyard, no ghosts'
  }
  if (n === 1) {
    return 'Graveyard, 1 ghost'
  }
  return `Graveyard, ${n} ghosts`
}

/**
 * Exit of a ghost whose task is no longer haunted (D9): the Dissolve when the
 * task is done or exorcised, otherwise a fade (task missing, task active
 * again after time moved back, or an invalid now).
 */
export function exitKind(task: Task | undefined, now: string): Exit {
  if (task === undefined || !isValidInstant(now)) {
    return 'fade'
  }
  const status = taskStatus(task, now)
  return status === 'done' || status === 'exorcised' ? 'dissolve' : 'fade'
}

/** Length of the fade exit, ms (Requirement 7.2). */
export const FADE_MS = 300

/** Length of each Tier's Dissolve, ms (design "Lifecycle and dissolves"). */
export const DISSOLVE_MS: Readonly<Record<GhostKind, number>> = {
  wisp: 1500,
  phantom: 2200,
  wraith: 4500,
}

/**
 * Dissolve times, ms, at which the face changes: Phantom pout to calm at
 * 0.4 s, Wraith angry to panic at 1.1 s. The Wisp is happy from the start.
 */
export const DISSOLVE_STEPS: Readonly<Record<GhostKind, readonly number[]>> = {
  wisp: [],
  phantom: [400],
  wraith: [1100],
}

/**
 * How long a Leaving_Ghost stays on screen, ms. Under Reduced_Motion every
 * exit, the Dissolve included, is the 300 ms fade (Requirement 9.6).
 */
export function exitDurationMs(exit: Exit, kind: GhostKind, reducedMotion = false): number {
  return exit === 'fade' || reducedMotion ? FADE_MS : DISSOLVE_MS[kind]
}

/** The face of a dissolving ghost `elapsedMs` after its Dissolve started. */
export function dissolveExpression(kind: GhostKind, elapsedMs: number): Expression {
  switch (kind) {
    case 'wisp':
      return 'happy'
    case 'phantom':
      return elapsedMs < DISSOLVE_STEPS.phantom[0] ? 'pout' : 'calm'
    case 'wraith':
      return elapsedMs < DISSOLVE_STEPS.wraith[0] ? 'angry' : 'panic'
  }
}

/** The last face-change time at or before `elapsedMs`, or 0 before the first one. */
export function dissolveStepAt(kind: GhostKind, elapsedMs: number): number {
  let at = 0
  for (const step of DISSOLVE_STEPS[kind]) {
    if (step <= elapsedMs) {
      at = step
    }
  }
  return at
}

// ---------------------------------------------------------------------------
// 4. Slot layout
// ---------------------------------------------------------------------------
//
// Lengths in "units" are figure units of the Ghost_Figure viewBox
// (0 0 120 160, head centre (60, 96), body 60 units wide). k is px per unit
// for a Wraith: Base_Width / 60. A slot position is the head centre of the
// figure; every Tier is drawn about that point.

/** Slots of the normal 2 x 6 grid (D18). */
export const NORMAL_SLOTS = 12

/** Slots in one normal row. */
export const ROW_SLOTS = 6

/** Column of each slot within its row: one ghost near the centre, three spread out. */
export const ORDER: readonly number[] = [3, 1, 5, 2, 4, 0]

/** Size factor of every Scene_Ghost in Busy_Mode (Requirement 9.1). */
export const BUSY_SCALE = 0.7

/** Cells of the 3 x 8 Busy_Mode grid (D19). */
export const BUSY_CELLS = 24

const BUSY_COLUMNS = 8

/** Busy column of each cell within its row: every other column first. */
const BUSY_ORDER: readonly number[] = [4, 2, 6, 0, 3, 5, 1, 7]

/** Scene width from which Base_Width is 80 px instead of 64 px (D4). */
const WIDE_SCENE_PX = 480

/** Figure units: body width, head centre to the left edge (hand) and to the right edge (drifted flame). */
const BODY_UNITS = 60
const LEFT_EDGE_UNITS = 34
const RIGHT_EDGE_UNITS = 37

/** Head centre above the scene bottom for row 0, and the row pitch, in units. */
const ROW0_UNITS = 66
const ROW_PITCH_UNITS = 116
const BUSY_PITCH_UNITS = 80

/** Odd columns sit this much lower, so they are drawn in front. */
const ODD_DROP_PX = 4

/** Busy slots from 24 on reuse a cell with a seeded offset of up to these. */
const BUSY_JITTER_X_PX = 10
const BUSY_JITTER_Y_PX = 8

/** Highest flame tip above, and tail tip below, the head centre, in units (the button box spans both). */
export const FLAME_TOP_UNITS = 92
export const TAIL_UNITS = 50

/** The button is this much wider than the body (design "Accessibility"). */
const BUTTON_PAD_PX = 12

/** Minimum tap target per layout (Requirement 10.4). */
const MIN_BUTTON_PX = 44
const MIN_BUSY_BUTTON_PX = 24

/** Layout grid: the 2 x 6 grid or the Busy_Mode grid (see D32 in the task report). */
export type SlotMode = 'normal' | 'busy'

/**
 * Motion mode of the Graveyard_Scene (Requirement 9): `full`; `busy` with
 * more than 12 entries, Leaving_Ghosts included; or `reduced` under
 * Reduced_Motion, which wins over busy. The layout grid follows the entry
 * count alone (slotLayout), so a crowded scene uses the busy grid in every
 * mode.
 */
export type SceneMode = 'full' | 'busy' | 'reduced'

/** Layout grid for a number of scene entries: the busy grid above 12 (D19). */
export function slotLayout(entryCount: number): SlotMode {
  return entryCount > NORMAL_SLOTS ? 'busy' : 'normal'
}

/** Motion mode for a number of scene entries and the Reduced_Motion setting. */
export function sceneMode(entryCount: number, reducedMotion: boolean): SceneMode {
  if (reducedMotion) {
    return 'reduced'
  }
  return slotLayout(entryCount) === 'busy' ? 'busy' : 'full'
}

export interface SceneBox {
  readonly width: number
  readonly height: number
}

export interface SlotPosition {
  /** Head centre from the scene's left edge, px. */
  readonly x: number
  /** Head centre above the scene bottom, px (CSS `bottom` anchor). */
  readonly bottom: number
  /** Head centre from the scene top, px: height - bottom. */
  readonly y: number
  /** Stacking order: round(y), so lower ghosts are drawn in front (Requirement 2.6). */
  readonly z: number
}

export interface GhostBox {
  /** Body width in px: Base_Width x Tier scale (x 0.7 in Busy_Mode). */
  readonly bodyWidth: number
  /** Px per figure unit for this Tier and layout. */
  readonly unit: number
  /** Button box: body width + 12 px by body plus flame height, at least the minimum target. */
  readonly buttonWidth: number
  readonly buttonHeight: number
}

/** Base_Width in px: 64 under 480 px scene width, 80 otherwise (D4). */
export function baseWidth(sceneWidth: number): number {
  return sceneWidth < WIDE_SCENE_PX ? 64 : 80
}

/**
 * Scene height in px (D30): the one-row height while every slot is below 6
 * and Busy_Mode is off, the two-row height otherwise.
 */
export function sceneHeight(width: number, slots: Iterable<number>, busy: boolean): number {
  const [oneRow, twoRows] = width < WIDE_SCENE_PX ? [240, 300] : [300, 372]
  if (busy) {
    return twoRows
  }
  for (const slot of slots) {
    if (slot >= ROW_SLOTS) {
      return twoRows
    }
  }
  return oneRow
}

/**
 * Head-centre position of a slot in a scene box. In normal mode a slot of 12
 * or more (only possible while the caller has not switched to Busy_Mode yet)
 * reuses cell slot mod 12.
 */
export function slotPosition(slot: number, mode: SlotMode, box: SceneBox): SlotPosition {
  const k = baseWidth(box.width) / BODY_UNITS
  let x: number
  let bottom: number
  if (mode === 'normal') {
    const cell = slot % NORMAL_SLOTS
    const row = Math.floor(cell / ROW_SLOTS)
    const col = ORDER[cell % ROW_SLOTS]
    const left = LEFT_EDGE_UNITS * k
    const right = box.width - RIGHT_EDGE_UNITS * k
    x = left + ((right - left) * col) / (ROW_SLOTS - 1)
    bottom = (ROW0_UNITS + row * ROW_PITCH_UNITS) * k - (col % 2 === 1 ? ODD_DROP_PX : 0)
  } else {
    const kb = k * BUSY_SCALE
    const cell = slot % BUSY_CELLS
    const row = Math.floor(cell / BUSY_COLUMNS)
    const col = BUSY_ORDER[cell % BUSY_COLUMNS]
    const left = LEFT_EDGE_UNITS * kb
    const right = box.width - RIGHT_EDGE_UNITS * kb
    x = left + ((right - left) * col) / (BUSY_COLUMNS - 1)
    bottom = (ROW0_UNITS + row * BUSY_PITCH_UNITS) * kb - (col % 2 === 1 ? ODD_DROP_PX : 0)
    if (slot >= BUSY_CELLS) {
      x += (2 * hash01(slot, 1) - 1) * BUSY_JITTER_X_PX
      bottom += (2 * hash01(slot, 2) - 1) * BUSY_JITTER_Y_PX
    }
  }
  const y = box.height - bottom
  return { x, bottom, y, z: Math.round(y) }
}

/** Body width, px per unit and button box of a Tier in a scene width and layout. */
export function ghostBox(kind: GhostKind, sceneWidth: number, mode: SlotMode): GhostBox {
  const busy = mode === 'busy'
  const bodyWidth = baseWidth(sceneWidth) * TIERS[kind].scale * (busy ? BUSY_SCALE : 1)
  const unit = bodyWidth / BODY_UNITS
  const min = busy ? MIN_BUSY_BUTTON_PX : MIN_BUTTON_PX
  return {
    bodyWidth,
    unit,
    buttonWidth: Math.max(min, bodyWidth + BUTTON_PAD_PX),
    buttonHeight: Math.max(min, (FLAME_TOP_UNITS + TAIL_UNITS) * unit),
  }
}

function lowestFree(used: ReadonlySet<number>): number {
  let slot = 0
  while (used.has(slot)) {
    slot += 1
  }
  return slot
}

/**
 * Slots for an ordered id list (D5, D19). Ids already placed in `prev` keep
 * their slot; outside Busy_Mode, kept slots of 12 or more move (in old slot
 * order) to the lowest free slots, so slots below 12 never move. New ids then
 * take the lowest free slot in list order. With an empty `prev` the result is
 * a pure function of the ordered ids (Requirement 2.4). Repeated ids are
 * placed once.
 */
export function assignSlots(
  prev: ReadonlyMap<TaskId, number>,
  ids: readonly TaskId[],
  busy: boolean,
): Map<TaskId, number> {
  const out = new Map<TaskId, number>()
  const used = new Set<number>()
  const moved: { readonly id: TaskId; readonly old: number }[] = []
  const fresh: TaskId[] = []
  const seen = new Set<TaskId>()
  for (const id of ids) {
    if (seen.has(id)) {
      continue
    }
    seen.add(id)
    const old = prev.get(id)
    if (old === undefined || !Number.isInteger(old) || old < 0 || used.has(old)) {
      fresh.push(id)
    } else if (!busy && old >= NORMAL_SLOTS) {
      moved.push({ id, old })
    } else {
      out.set(id, old)
      used.add(old)
    }
  }
  moved.sort((a, b) => a.old - b.old)
  for (const id of [...moved.map((m) => m.id), ...fresh]) {
    const slot = lowestFree(used)
    out.set(id, slot)
    used.add(slot)
  }
  return out
}

// ---------------------------------------------------------------------------
// 5. Reconcile
// ---------------------------------------------------------------------------

export interface Leaving {
  readonly exit: Exit
  /** Scene-local ms at which the exit started (the caller's timer clock). */
  readonly startedAt: number
}

/** One Scene_Ghost: live (`leaving` null) or a Leaving_Ghost (D28). */
export interface SceneEntry {
  readonly taskId: TaskId
  readonly slot: number
  readonly kind: GhostKind
  readonly title: string
  readonly overdueMs: number
  readonly leaving: Leaving | null
}

/**
 * Next scene entries. Every Ghost whose task exists becomes a live entry in
 * `ghosts` order, with kind, title and overdueMs refreshed; a leaving entry
 * of the same id becomes live again. A live entry whose id is no longer a
 * Ghost starts leaving at `sceneMs` with exit `exitKind(task, now)` (D9).
 * Leaving entries keep their exit and start time and follow the live ones,
 * older leaving entries first; only the caller's timer removes them. Slots
 * come from `assignSlots`, with Busy_Mode on above 12 entries.
 */
export function reconcile(
  entries: readonly SceneEntry[],
  ghosts: readonly Ghost[],
  tasks: readonly Task[],
  now: string,
  sceneMs: number,
): SceneEntry[] {
  const taskById = new Map<TaskId, Task>()
  for (const task of tasks) {
    if (!taskById.has(task.id)) {
      taskById.set(task.id, task)
    }
  }

  type Unplaced = Omit<SceneEntry, 'slot'>
  const next: Unplaced[] = []
  const seen = new Set<TaskId>()
  for (const ghost of ghosts) {
    const task = taskById.get(ghost.taskId)
    if (task === undefined || seen.has(ghost.taskId)) {
      continue
    }
    seen.add(ghost.taskId)
    next.push({ taskId: ghost.taskId, kind: ghost.kind, title: task.title, overdueMs: ghost.overdueMs, leaving: null })
  }

  const older = entries.filter((e) => e.leaving !== null)
  const newlyLeaving = entries.filter((e) => e.leaving === null)
  for (const entry of [...older, ...newlyLeaving]) {
    if (seen.has(entry.taskId)) {
      continue
    }
    seen.add(entry.taskId)
    next.push({
      taskId: entry.taskId,
      kind: entry.kind,
      title: entry.title,
      overdueMs: entry.overdueMs,
      leaving: entry.leaving ?? { exit: exitKind(taskById.get(entry.taskId), now), startedAt: sceneMs },
    })
  }

  const prevSlots = new Map<TaskId, number>()
  for (const entry of entries) {
    if (!prevSlots.has(entry.taskId)) {
      prevSlots.set(entry.taskId, entry.slot)
    }
  }
  const slots = assignSlots(
    prevSlots,
    next.map((e) => e.taskId),
    next.length > NORMAL_SLOTS,
  )
  return next.map((e) => {
    const slot = slots.get(e.taskId)
    if (slot === undefined) {
      // assignSlots places every id it is given.
      throw new Error('reconcile: entry without a slot')
    }
    return { ...e, slot }
  })
}

// ---------------------------------------------------------------------------
// 6. Easter egg fit
// ---------------------------------------------------------------------------
//
// The tap reactions (Requirement 8) squash, tilt and grow a Scene_Ghost for
// a moment. A ghost in an edge column already reaches the scene side at rest
// (section 4), so a reaction about its own centre would push its hands, steam
// puffs or anger mark past the scene's rounded clip. These helpers pick the
// scale origin, the sideways shift and the blob ring centre that keep a
// reaction inside the scene. Lengths are scene px unless named units.

export interface ScenePoint {
  readonly x: number
  readonly y: number
}

/** Axis-aligned box in scene px. */
export interface SceneBounds {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

/** How far a figure reaches from its head centre, in figure units, at the pulse peak. */
export interface FigureExtent {
  readonly left: number
  readonly right: number
  readonly top: number
  readonly bottom: number
}

/** Body, hands (35.9 units at the pulse peak), wind-drifted flame and tail. */
export const BASE_EXTENT: FigureExtent = {
  left: 36,
  right: RIGHT_EDGE_UNITS,
  top: FLAME_TOP_UNITS,
  bottom: TAIL_UNITS,
}

/** The angry face adds the anger mark at the upper right: 36.8 units at the pulse peak, stroke included. */
export const ANGRY_EXTENT: FigureExtent = { ...BASE_EXTENT, right: 37.5 }

/**
 * The huff face adds steam puffs at both sides (37.2 and 41.6 units at the
 * pulse peak); the wobble's 7 degree tilt about the head centre adds up to
 * 2.7 units at the left and 3.7 at the right.
 */
export const HUFF_EXTENT: FigureExtent = { ...BASE_EXTENT, left: 40, right: 45.5 }

/** The box a figure covers, from its head centre, px per unit and extent, plus the float in y. */
export function figureBounds(head: ScenePoint, unit: number, extent: FigureExtent, floatPx: number): SceneBounds {
  return {
    x0: head.x - extent.left * unit,
    x1: head.x + extent.right * unit,
    y0: head.y - extent.top * unit - floatPx,
    y1: head.y + extent.bottom * unit + floatPx,
  }
}

/** `value` clamped to [min, max], or the middle of the two when they cross. */
function clampOrMiddle(value: number, min: number, max: number): number {
  return min <= max ? Math.min(Math.max(value, min), max) : (min + max) / 2
}

/**
 * One axis of growOrigin, for a scene axis from 0 to s1. Scaling b0..b1 by
 * `factor` (> 1) about o keeps it within margin .. s1 - margin exactly when
 * (factor·b1 - (s1 - margin)) / (factor - 1) <= o <= (factor·b0 - margin) / (factor - 1).
 * The origin also stays inside b0..b1 where it can, so factors below 1 (the
 * narrow half of a jelly squash) shrink the figure towards a point of itself.
 */
function growAxis(
  preferred: number,
  b0: number,
  b1: number,
  s1: number,
  factor: number,
  margin: number,
): number {
  if (factor <= 1) {
    return clampOrMiddle(preferred, b0, b1)
  }
  const lo = (factor * b1 - (s1 - margin)) / (factor - 1)
  const hi = (factor * b0 - margin) / (factor - 1)
  const inLo = Math.max(lo, b0)
  const inHi = Math.min(hi, b1)
  if (inLo <= inHi) {
    return Math.min(Math.max(preferred, inLo), inHi)
  }
  return clampOrMiddle(preferred, lo, hi)
}

/**
 * Transform origin, scene px, for scaling a figure covering `bounds` by
 * factors up to `factor` per axis, so it stays `margin` px inside the scene:
 * `preferred` when that fits, otherwise the nearest point that does. A
 * figure too big for the scene is centred instead.
 */
export function growOrigin(
  bounds: SceneBounds,
  preferred: ScenePoint,
  factor: ScenePoint,
  scene: SceneBox,
  margin: number,
): ScenePoint {
  return {
    x: growAxis(preferred.x, bounds.x0, bounds.x1, scene.width, factor.x, margin),
    y: growAxis(preferred.y, bounds.y0, bounds.y1, scene.height, factor.y, margin),
  }
}

/** Where point `p` goes when scaled by `factor` about `origin`. */
export function scaleAbout(p: ScenePoint, origin: ScenePoint, factor: number): ScenePoint {
  return { x: origin.x + factor * (p.x - origin.x), y: origin.y + factor * (p.y - origin.y) }
}

/** Sideways shift, px, that keeps `bounds` `margin` px inside the scene sides; 0 when it fits. */
export function inwardShift(bounds: SceneBounds, scene: SceneBox, margin: number): number {
  return clampOrMiddle(0, margin - bounds.x0, scene.width - margin - bounds.x1)
}

/**
 * Centre, scene px, for a ring that reaches `reach` px from its centre: the
 * head centre, moved just enough to keep the ring `margin` px inside the
 * scene, also at both ends of the float.
 */
export function ringCentre(
  head: ScenePoint,
  reach: number,
  scene: SceneBox,
  margin: number,
  floatPx: number,
): ScenePoint {
  return {
    x: clampOrMiddle(head.x, margin + reach, scene.width - margin - reach),
    y: clampOrMiddle(head.y, margin + reach + floatPx, scene.height - margin - reach - floatPx),
  }
}
