// One Scene_Ghost (GT-07 design "Scene", "Lifecycle and dissolves" and
// "Accessibility").
//
// An outer box sits at the slot and floats up and down by CSS with a seeded
// period and phase (2.7). It takes no pointer events itself and stays the
// same element while the ghost lives and leaves, so the float never jumps.
// The box is the body width plus 12 px by the body plus flame height
// (ghostBox), at least 44 x 44 px. Inside it:
//
// - A live ghost is a native <button> filling the box, so click, tap, Enter
//   and Space all reach `onTap` (Requirement 8.1), named by its Ghost_Name
//   (10.1), with the lavender focus ring and round corners (10.3). The
//   Ghost_Figure sits with its head centre on the slot position and fades in
//   while rising 12 px (2.2, D21). The figure takes no pointer events, so
//   only the button box is a tap target, not the figure's wide glow.
// - A Leaving_Ghost is an inert, aria-hidden div with no pointer events
//   (7.3) that plays its exit: the Tier's GhostDissolve after a completion,
//   or a 300 ms fade otherwise (D9). The scene removes it when the exit ends.
//   During the Wraith Dissolve the box holds its float where it is, so the
//   crack in the ground stays still.
//
// Tier change in place (2.8, D20, D37): for 400 ms the button holds the old
// and the new figure, both centred on the head; the old one fades out while
// shrinking or growing to the new size, and the new one fades in from the
// old size. The box itself takes the new size at once, because the figures
// are placed from the box and a box in transition would pull their heads
// off the slot.
//
// Tap easter egg (Requirement 8, D11, D25): every tap on the live button
// goes through eggReducer (easter-egg.ts). A counted tap calls `onTap`, so
// App highlights the task's card; an ignored tap (burst, merge, angry) does
// nothing. The egg only animates: it changes no AppState, opens nothing and
// shows no counter. One timer ends each phase (EGG_TIMES) and one resets the
// count 3 s after the last counted tap; both are cleared on unmount. A
// frozen animation clock (Preview_Page) starts no timer, so `initialEgg`
// stays on screen. The reactions:
// - react1: the oh face and a jelly squash;
// - react2: the huff face and a wobble;
// - burst: the body pops and hides while 14 blobs of the Tier colour fly out
//   to a 40 px ring; merge: they fly back together;
// - angry: the body is back at 1.15 times its size with the angry face for
//   2 s, then shrinks to normal and the count is 0 again.
// A ghost in an edge column already reaches the scene side at rest, so each
// reaction scales about an origin, shifts sideways and centres its blob ring
// as the Ghost_Helpers' "Easter egg fit" picks, to stay inside the scene's
// clip (task 11.1 note E1). A Leaving_Ghost drops its reaction.
//
// Modes (Requirement 9, task 11.2), chosen by the scene (`mode`):
// - full: everything above, with live figures on the shared frame loop.
// - busy (more than 12 entries): still figures (no frame-loop work, no
//   blink) without the Aura's stars, sparks and orbit arc; only the CSS float
//   moves. Appear, tier change, Dissolves (with still flames, D13) and tap
//   reactions still play. The blob ring shrinks with the 0.7 size.
// - reduced (Reduced_Motion, wins over busy): still figures with no float;
//   every appear, tier change and exit is a 300 ms opacity fade; a tap only
//   changes the face, and tap 3 goes straight to the angry face (D25).
// The 0.7 size and the busy grid follow the entry count (`layout`) in every
// mode, so a crowded scene under Reduced_Motion also uses them; a crowded
// scene also leaves out the Aura.

import { useContext, useEffect, useState } from 'react'
import type { CSSProperties, JSX } from 'react'
import type { GhostKind, TaskId } from '../domain/index.ts'
import { FOCUS_RING } from './classes.ts'
import { EGG_IDLE, EGG_TIMES, eggReducer } from './easter-egg.ts'
import type { EggPhase, EggState } from './easter-egg.ts'
import { BODY_PIVOT, HEAD } from './figure-geometry.ts'
import type { Expression } from './figure-geometry.ts'
import { AnimationClockContext } from './flame-loop.ts'
import { floatParams } from './flame-model.ts'
import { GhostDissolve } from './GhostDissolve.tsx'
import { GhostFigure } from './GhostFigure.tsx'
import type { FigureMotion } from './GhostFigure.tsx'
import {
  ANGRY_EXTENT,
  BASE_EXTENT,
  BUSY_SCALE,
  DISSOLVE_STEPS,
  FADE_MS,
  FLAME_TOP_UNITS,
  HUFF_EXTENT,
  TAIL_UNITS,
  TIERS,
  figureBounds,
  ghostName,
  growOrigin,
  hash01,
  inwardShift,
  ringCentre,
  scaleAbout,
  seedOf,
} from './ghost-model.ts'
import type {
  GhostBox,
  Leaving,
  SceneBox,
  SceneEntry,
  SceneMode,
  ScenePoint,
  SlotMode,
  SlotPosition,
} from './ghost-model.ts'

export interface SceneGhostProps {
  readonly entry: SceneEntry
  /** Head centre of the slot (slotPosition). */
  readonly position: SlotPosition
  /** Body and button size for the Tier and layout (ghostBox). */
  readonly box: GhostBox
  /** Layout grid the position and box come from; the busy grid draws at 0.7 size. */
  readonly layout: SlotMode
  /** Motion mode of the scene (Requirement 9). */
  readonly mode: SceneMode
  /** Scene width in px, to keep the button and its focus ring inside the scene. */
  readonly sceneWidth: number
  /** Called with the task id for every counted tap (Requirement 8.7). */
  readonly onTap: (taskId: TaskId) => void
  /**
   * Easter egg state at mount; idle when absent. The Preview_Page uses it
   * with a frozen animation clock to hold one reaction for a screenshot.
   */
  readonly initialEgg?: EggState
}

/** Figure viewBox in units (0 0 120 160). */
const FIGURE_WIDTH_UNITS = 120
const FIGURE_HEIGHT_UNITS = 160

/**
 * Space kept between the button box and the scene's left and right edges:
 * the focus ring's 2 px offset plus its 2 px width, which the scene's
 * rounded overflow clip would otherwise cut (D34).
 */
const RING_ROOM_PX = 4

/** Length of the in-place tier crossfade (Requirement 2.8); the 300 ms fade under Reduced_Motion (9.6). */
const TIER_CHANGE_MS = 400

const NO_STEPS: readonly number[] = []

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

/** The slot box; it floats in the full and busy modes and stands still under Reduced_Motion (9.4). */
const STILL_BOX_CLASS = 'pointer-events-none absolute block'
const BOX_CLASS = `${STILL_BOX_CLASS} gt-anim gt-float`
const BUTTON_CLASS = `pointer-events-auto absolute inset-0 block cursor-pointer overflow-visible rounded-3xl ${FOCUS_RING}`
const LEAVING_CLASS = 'pointer-events-none absolute inset-0 block'
/** Holds the figures and carries the egg motion; fills the button, so figure positions do not change. */
const EGG_MOTION_CLASS = 'pointer-events-none absolute inset-0 block'

// --- Tap easter egg ---------------------------------------------------------------

/** How long each egg phase plays, ms (EGG_TIMES, design "Easter egg"). */
const PHASE_MS: Readonly<Record<Exclude<EggPhase, 'idle'>, number>> = {
  react1: EGG_TIMES.react,
  react2: EGG_TIMES.react,
  burst: EGG_TIMES.burst,
  merge: EGG_TIMES.merge,
  angry: EGG_TIMES.angry,
}

/** Face per egg phase; null shows the Tier's default face. The body is hidden during merge. */
const EGG_FACE: Readonly<Record<EggPhase, Expression | null>> = {
  idle: null,
  react1: 'oh',
  react2: 'huff',
  burst: 'oh',
  merge: 'angry',
  angry: 'angry',
}

/** Motion class of the figures per egg phase (src/index.css). */
const EGG_CLASS: Readonly<Record<EggPhase, string>> = {
  idle: '',
  react1: 'gt-egg-jelly',
  react2: 'gt-egg-wobble',
  burst: 'gt-egg-burst',
  merge: 'gt-egg-hidden',
  angry: 'gt-egg-angry',
}

/** Largest factors of the jelly squash in x and y (gt-egg-jelly). */
const JELLY_GROWTH: ScenePoint = { x: 1.18, y: 1.14 }
/** Largest factor of the burst pop and the angry pop (gt-egg-burst, gt-egg-angry). */
const ANGRY_POP = 1.2
/** Size factor the angry ghost holds (Requirement 8.4). */
const ANGRY_SCALE = 1.15
/** Room between a grown or shifted figure and the scene edge, px. */
const EGG_MARGIN_PX = 2

const BLOB_COUNT = 14
/**
 * The blobs fly out to this radius from the ring centre, at most (design
 * "Easter egg"); in the busy grid the ring shrinks with the ghost to 0.7 of
 * it (task 11.2 note M3).
 */
const RING_RADIUS_PX = 40
/** Blob radii vary by up to this much below the ring radius, px at full size. */
const RING_JITTER_PX = 4
/** Blobs start and end this far from the body centre, as a share of the head radius. */
const BLOB_CORE = 0.45

/** Body centre: the head circle's centre, units. */
const HEAD_RADIUS_UNITS = HEAD.r

interface Egg {
  readonly state: EggState
  /** Counts a tap; false when the machine ignores it (D11). */
  readonly tap: () => boolean
}

/**
 * Egg state with its timers: one ends the current phase, one resets the count
 * 3 s after the last counted tap (Requirement 8.6). A frozen clock starts no
 * timer. A Leaving_Ghost goes back to idle at once. Under Reduced_Motion the
 * burst and the merge last 0 ms: tap 3 goes through them at once to the
 * angry period (D25, Requirement 9.5).
 */
function useEgg(initial: EggState, frozen: boolean, leaving: boolean, reduced: boolean): Egg {
  const [state, setState] = useState(initial)
  const [taps, setTaps] = useState(0)
  let shown = state
  if (leaving && state !== EGG_IDLE) {
    shown = EGG_IDLE
    setState(EGG_IDLE)
  }

  const phase = shown.phase
  useEffect(() => {
    if (frozen || phase === 'idle') {
      return undefined
    }
    const id = setTimeout(() => setState((s) => eggReducer(s, 'phaseDone')), PHASE_MS[phase])
    return () => clearTimeout(id)
  }, [phase, frozen])

  useEffect(() => {
    if (frozen || taps === 0) {
      return undefined
    }
    const id = setTimeout(() => setState((s) => eggReducer(s, 'idleTimeout')), EGG_TIMES.idleReset)
    return () => clearTimeout(id)
  }, [taps, frozen])

  function tap(): boolean {
    let next = eggReducer(shown, 'tap')
    if (next === shown) {
      return false
    }
    while (reduced && (next.phase === 'burst' || next.phase === 'merge')) {
      next = eggReducer(next, 'phaseDone')
    }
    setState(next)
    setTaps((n) => n + 1)
    return true
  }
  return { state: shown, tap }
}

/** Where the egg motion goes, in scene px, for a ghost at `head` (task 11.1 note E1). */
interface EggFit {
  /** Origin of the jelly squash: the lower body, moved inside the scene where needed. */
  readonly jelly: ScenePoint
  /** Origin of the burst pop and the angry growth. */
  readonly angry: ScenePoint
  /** Head centre of the angry ghost: where the blobs fly back to. */
  readonly angryHead: ScenePoint
  /** Sideways shift during the wobble, px. */
  readonly wobbleShift: number
  /** Centre of the blob ring. */
  readonly ring: ScenePoint
}

/** `ringReach` is how far the blob ring reaches from its centre: the ring radius plus one blob radius. */
function eggFit(head: ScenePoint, unit: number, scene: SceneBox, floatPx: number, ringReach: number): EggFit {
  const pivot = { x: head.x + (BODY_PIVOT.x - HEAD.cx) * unit, y: head.y + (BODY_PIVOT.y - HEAD.cy) * unit }
  const jelly = growOrigin(figureBounds(head, unit, BASE_EXTENT, floatPx), pivot, JELLY_GROWTH, scene, 0)
  const angry = growOrigin(
    figureBounds(head, unit, ANGRY_EXTENT, floatPx),
    head,
    { x: ANGRY_POP, y: ANGRY_POP },
    scene,
    EGG_MARGIN_PX,
  )
  return {
    jelly,
    angry,
    angryHead: scaleAbout(head, angry, ANGRY_SCALE),
    wobbleShift: inwardShift(figureBounds(head, unit, HUFF_EXTENT, floatPx), scene, EGG_MARGIN_PX),
    ring: ringCentre(head, ringReach, scene, EGG_MARGIN_PX, floatPx),
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

interface BlobRingProps {
  readonly phase: 'burst' | 'merge'
  readonly kind: GhostKind
  readonly seed: number
  /** Ring centre, burst start (the body centre) and merge end (the angry body centre), in box px. */
  readonly centre: ScenePoint
  readonly from: ScenePoint
  readonly to: ScenePoint
  /** Px per figure unit. */
  readonly unit: number
  readonly blobRadius: number
  /** Largest blob distance from the ring centre: 40 px, or 0.7 of it in the busy grid. */
  readonly ringRadius: number
}

/**
 * About 14 small blobs of the Tier colour (Requirement 8.4): in the burst
 * they fly from the body out to a ring of up to `ringRadius`, in the merge
 * back together into the bigger angry body. Angles and radii are seeded.
 */
function BlobRing({ phase, kind, seed, centre, from, to, unit, blobRadius, ringRadius }: BlobRingProps): JSX.Element {
  const tier = TIERS[kind]
  const core = BLOB_CORE * HEAD_RADIUS_UNITS * unit
  const r = round2(blobRadius)
  const look: CSSProperties = {
    left: -r,
    top: -r,
    width: 2 * r,
    height: 2 * r,
    background: `radial-gradient(circle at 35% 30%, ${tier.inner[0]}, ${tier.main[1]} 55%, ${tier.main[2]})`,
    boxShadow: `0 0 6px ${tier.glow}`,
  }
  const blobs: JSX.Element[] = []
  for (let j = 0; j < BLOB_COUNT; j += 1) {
    const angle = (2 * Math.PI * j) / BLOB_COUNT + 0.25 * (hash01(seed, 70, j) - 0.5)
    const radius = ringRadius - ((RING_JITTER_PX * ringRadius) / RING_RADIUS_PX) * hash01(seed, 71, j)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const style = {
      ...look,
      '--gt-blob-x0': `${round2(from.x - centre.x + core * cos)}px`,
      '--gt-blob-y0': `${round2(from.y - centre.y + core * sin)}px`,
      '--gt-blob-x': `${round2(radius * cos)}px`,
      '--gt-blob-y': `${round2(radius * sin)}px`,
      '--gt-blob-x1': `${round2(to.x - centre.x + ANGRY_SCALE * core * cos)}px`,
      '--gt-blob-y1': `${round2(to.y - centre.y + ANGRY_SCALE * core * sin)}px`,
    } as CSSProperties
    blobs.push(
      <span
        key={j}
        data-part="egg-blob"
        className={`absolute block rounded-full ${phase === 'burst' ? 'gt-egg-blob-out' : 'gt-egg-blob-in'}`}
        style={style}
      />,
    )
  }
  return (
    <span
      aria-hidden="true"
      data-part="egg-ring"
      className="pointer-events-none absolute block"
      style={{ left: centre.x, top: centre.y, width: 0, height: 0 }}
    >
      {blobs}
    </span>
  )
}

/** Where a figure of `unit` px per figure unit goes so its head centre is at (headX, headY) of the box. */
function frameStyle(headX: number, headY: number, unit: number): CSSProperties {
  return {
    left: headX - HEAD.cx * unit,
    top: headY - HEAD.cy * unit,
    width: FIGURE_WIDTH_UNITS * unit,
    // The figure's own animations start at mount; they must not inherit the float's delay.
    '--gt-delay': '0ms',
  } as CSSProperties
}

/** The kind shown, the kind it is fading from (for 400 ms) and how many tier changes happened. */
interface TierShown {
  readonly kind: GhostKind
  readonly prev: GhostKind | null
  readonly changes: number
}

/**
 * Time since the exit started, ms, as far as the face needs it: a frozen
 * clock gives `frozenAt`; live time gives the last face-change step reached,
 * advanced by one timer per step (design "Lifecycle and dissolves").
 */
function useStepElapsed(steps: readonly number[], frozenAt: number | null): number {
  const [reached, setReached] = useState(0)
  useEffect(() => {
    if (frozenAt !== null) {
      return undefined
    }
    const timers = steps.map((ms) => setTimeout(() => setReached(ms), ms))
    return () => {
      for (const id of timers) clearTimeout(id)
    }
  }, [steps, frozenAt])
  return frozenAt ?? reached
}

interface LeavingFigureProps {
  readonly kind: GhostKind
  readonly leaving: Leaving
  readonly seed: number
  readonly frame: CSSProperties
  readonly unit: number
  readonly liftPx: number
  /** Live flames in the full mode, still ones otherwise. */
  readonly motion: FigureMotion
  /** False in the crowded busy grid: no Aura stars, sparks or orbit arc. */
  readonly aura: boolean
  /** Reduced_Motion: every exit is the 300 ms fade (Requirement 9.6). */
  readonly reduced: boolean
}

/**
 * The exit of a Leaving_Ghost; mounted when the exit starts, and again when
 * Reduced_Motion turns on or off, so the new exit starts from its beginning
 * together with the scene's new removal timer.
 */
function LeavingFigure({ kind, leaving, seed, frame, unit, liftPx, motion, aura, reduced }: LeavingFigureProps): JSX.Element {
  const { frozenAt } = useContext(AnimationClockContext)
  const dissolve = leaving.exit === 'dissolve' && !reduced
  const elapsedMs = useStepElapsed(dissolve ? DISSOLVE_STEPS[kind] : NO_STEPS, frozenAt)
  const width = FIGURE_WIDTH_UNITS * unit

  if (!dissolve) {
    return (
      <span className="gt-anim gt-fade-out pointer-events-none absolute block" style={frame}>
        <GhostFigure
          tier={kind}
          seed={seed}
          expression={TIERS[kind].face}
          motion={motion}
          aura={aura}
          idPrefix="scene"
          width={width}
        />
      </span>
    )
  }
  return (
    <span className="pointer-events-none absolute block" style={frame}>
      <GhostDissolve tier={kind} seed={seed} elapsedMs={elapsedMs} liftPx={liftPx} width={width} motion={motion} />
    </span>
  )
}

export function SceneGhost({
  entry,
  position,
  box,
  layout,
  mode,
  sceneWidth,
  onTap,
  initialEgg = EGG_IDLE,
}: SceneGhostProps): JSX.Element {
  const { frozenAt } = useContext(AnimationClockContext)
  const seed = seedOf(entry.taskId)
  const float = floatParams(seed)
  const { unit, buttonWidth, buttonHeight } = box
  const reduced = mode === 'reduced'
  const egg = useEgg(initialEgg, frozenAt !== null, entry.leaving !== null, reduced)

  // Live figures only in the full mode; the busy grid leaves out the Aura (9.1, 9.4).
  const figureMotion: FigureMotion = mode === 'full' ? 'live' : 'still'
  const aura = layout === 'normal'
  const layoutScale = layout === 'busy' ? BUSY_SCALE : 1
  const tierChangeMs = reduced ? FADE_MS : TIER_CHANGE_MS

  // The box spans the flame tip to the tail tip; a box raised to the minimum
  // tap target grows equally above and below.
  const extraHeight = Math.max(0, buttonHeight - (FLAME_TOP_UNITS + TAIL_UNITS) * unit)
  const left = clamp(position.x - buttonWidth / 2, RING_ROOM_PX, sceneWidth - buttonWidth - RING_ROOM_PX)
  const bottom = position.bottom - TAIL_UNITS * unit - extraHeight / 2

  // The head centre inside the box.
  const headX = position.x - left
  const headY = buttonHeight - (TAIL_UNITS * unit + extraHeight / 2)

  // Tier changes of a live ghost, derived during render as React advises for
  // state that follows props; a timer ends each crossfade.
  const [tierShown, setTierShown] = useState<TierShown>({ kind: entry.kind, prev: null, changes: 0 })
  let shown = tierShown
  if (shown.kind !== entry.kind) {
    shown = { kind: entry.kind, prev: shown.kind, changes: shown.changes + 1 }
    setTierShown(shown)
  }
  const fadingFrom = shown.prev
  const changes = shown.changes
  useEffect(() => {
    if (fadingFrom === null) {
      return undefined
    }
    const id = setTimeout(() => {
      setTierShown((s) => (s.changes === changes ? { ...s, prev: null } : s))
    }, tierChangeMs)
    return () => clearTimeout(id)
  }, [fadingFrom, changes, tierChangeMs])

  const boxStyle = {
    left,
    bottom,
    width: buttonWidth,
    height: buttonHeight,
    zIndex: position.z,
    '--gt-delay': `${Math.round(float.delayMs)}ms`,
    '--gt-float-dur': `${Math.round(float.durationMs)}ms`,
    '--gt-float': `${float.amplitudePx}px`,
  } as CSSProperties

  if (entry.leaving !== null) {
    // The frame bottom's distance to the scene top: how far the ghost must rise to leave the scene.
    const liftPx = position.y - HEAD.cy * unit + FIGURE_HEIGHT_UNITS * unit
    // The Wraith Dissolve opens a crack in the ground: the box keeps its
    // float offset but stops moving, so the crack does not bob (task 9.3).
    const holdFloat = entry.leaving.exit === 'dissolve' && entry.kind === 'wraith'
    const leavingBoxClass = reduced ? STILL_BOX_CLASS : holdFloat ? `${BOX_CLASS} gt-float-hold` : BOX_CLASS
    return (
      <div className={leavingBoxClass} style={boxStyle}>
        <div
          key={`leaving-${entry.leaving.startedAt}`}
          inert
          aria-hidden="true"
          data-slot={entry.slot}
          data-leaving={entry.leaving.exit}
          className={LEAVING_CLASS}
        >
          <LeavingFigure
            key={reduced ? 'reduced' : 'moving'}
            kind={entry.kind}
            leaving={entry.leaving}
            seed={seed}
            frame={frameStyle(headX, headY, unit)}
            unit={unit}
            liftPx={liftPx}
            motion={figureMotion}
            aura={aura}
            reduced={reduced}
          />
        </div>
      </div>
    )
  }

  // The old figure first, so the new one fades in over it.
  const kinds: readonly GhostKind[] = fadingFrom === null ? [entry.kind] : [fadingFrom, entry.kind]
  const scale = TIERS[entry.kind].scale

  // The egg motion, placed so the reaction stays inside the scene (note E1).
  // Under Reduced_Motion a reaction only changes the face (9.5).
  const phase = egg.state.phase
  const eggFace = EGG_FACE[phase]
  const blobRadius = (3 + 3 * scale) * layoutScale
  const ringRadius = RING_RADIUS_PX * layoutScale
  const head = { x: position.x, y: position.y }
  const sceneBox = { width: sceneWidth, height: position.y + position.bottom }
  const fit =
    phase === 'idle' || reduced ? null : eggFit(head, unit, sceneBox, float.amplitudePx, ringRadius + blobRadius)
  // Scene px to px of this box, whose head centre is (headX, headY).
  const toBox = (p: ScenePoint): ScenePoint => ({ x: p.x - position.x + headX, y: p.y - position.y + headY })
  let motionStyle: CSSProperties | undefined
  if (fit !== null) {
    // The jelly squashes about the lower body, the wobble tilts about the head
    // centre, and the burst pop and the angry growth scale about fit.angry.
    const origin = toBox(phase === 'react1' ? fit.jelly : phase === 'react2' ? head : fit.angry)
    motionStyle = {
      transformOrigin: `${round2(origin.x)}px ${round2(origin.y)}px`,
      '--gt-egg-dx': `${round2(fit.wobbleShift)}px`,
    } as CSSProperties
  }

  const onClick = (): void => {
    if (egg.tap()) {
      onTap(entry.taskId)
    }
  }

  return (
    <div className={reduced ? STILL_BOX_CLASS : BOX_CLASS} style={boxStyle}>
      <button
        type="button"
        aria-label={ghostName(entry.title, entry.overdueMs)}
        data-slot={entry.slot}
        data-egg={phase}
        className={BUTTON_CLASS}
        onClick={onClick}
      >
        <span
          data-part="egg-motion"
          className={phase === 'idle' || reduced ? EGG_MOTION_CLASS : `${EGG_MOTION_CLASS} ${EGG_CLASS[phase]}`}
          style={motionStyle}
        >
          {kinds.map((kind) => {
            const kindUnit = (unit * TIERS[kind].scale) / scale
            const old = kind !== entry.kind
            // Old figure: towards the new size. New figure: from the old size.
            const ratio = old
              ? scale / TIERS[kind].scale
              : fadingFrom === null
                ? 1
                : TIERS[fadingFrom].scale / scale
            // Under Reduced_Motion the appear and the tier change are plain 300 ms fades (9.6).
            const motionClass = reduced
              ? old
                ? 'gt-fade-out'
                : 'gt-fade-in'
              : old
                ? 'gt-tier-out'
                : changes === 0
                  ? 'gt-appear'
                  : 'gt-tier-in'
            const style = {
              ...frameStyle(headX, headY, kindUnit),
              transformOrigin: `${HEAD.cx * kindUnit}px ${HEAD.cy * kindUnit}px`,
              '--gt-tier-scale': String(Math.round(ratio * 1000) / 1000),
            } as CSSProperties
            return (
              <span
                key={kind}
                data-tier={kind}
                className={`gt-anim ${motionClass} pointer-events-none absolute block`}
                style={style}
              >
                {/* Remounted when the motion changes, so a figure that turns still
                    drops every attribute the frame loop wrote (open eyes, the
                    STILL_T flame) instead of keeping the last live frame. */}
                <GhostFigure
                  key={figureMotion}
                  tier={kind}
                  seed={seed}
                  expression={eggFace ?? TIERS[kind].face}
                  motion={figureMotion}
                  aura={aura}
                  idPrefix="scene"
                  width={FIGURE_WIDTH_UNITS * kindUnit}
                />
              </span>
            )
          })}
        </span>
        {fit !== null && (phase === 'burst' || phase === 'merge') && (
          <BlobRing
            phase={phase}
            kind={entry.kind}
            seed={seed}
            centre={toBox(fit.ring)}
            from={toBox(head)}
            to={toBox(fit.angryHead)}
            unit={unit}
            blobRadius={blobRadius}
            ringRadius={ringRadius}
          />
        )}
      </button>
    </div>
  )
}
