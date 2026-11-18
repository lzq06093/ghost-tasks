// The flame spirit Ghost_Figure (GT-07 design, "Ghost geometry").
//
// One aria-hidden SVG in figure units (viewBox 0 0 120 160, head centre
// (60, 96), body 60 units wide, so the body is half the rendered width).
// Back to front: the radial glow spot, then the core group that the pulse
// scales about P0 = (58, 118): blurred halo, outer layer with its flame,
// hands, middle layer with its flame, white inner layer with its core flame,
// the optional white overlay (Phantom Dissolve), the optional front overlay
// (Wraith Dissolve chains), face and orbit arc. The stars and sparks of the
// Aura sit outside the core.
//
// Every id is derived from React useId(), so several figures on one page
// never share a gradient, mask or filter (Requirement 3.8). Every random
// value comes from the task seed (Requirement 5.11).
//
// Motion (D15, D16): the first render draws the frame at `frozenAt ?? STILL_T`
// (live) or the neutral pulse with flames at STILL_T (still). A live figure
// then registers with the shared loop, which writes the core-group pulse
// scale, the body path `d` attributes (tail sway) and the blink squash of the
// open eyes through refs every frame; the HeadFlames register their own
// tongues. The stars, sparks and orbit arc move by CSS keyframes
// (src/index.css), which `.gt-frozen` with `--gt-t` holds at the frozen time.
// A still figure registers nothing, never blinks and carries no animation
// class. `aura={false}` (Busy_Mode, GT-07 9.1) leaves the stars, sparks and
// orbit arc out; the glow spot and halo are part of the body (3.4) and stay.

import { useCallback, useContext, useId, useRef } from 'react'
import type { CSSProperties, JSX, ReactNode } from 'react'
import type { GhostKind } from '../domain/index.ts'
import { BODY_PIVOT, FACE, HANDS, bodyPath } from './figure-geometry.ts'
import type { Expression } from './figure-geometry.ts'
import { AnimationClockContext, useAnimationFrame } from './flame-loop.ts'
import { STILL_T, blinkClosed, bodyScaleAt, swayAt } from './flame-model.ts'
import type { FlameLayer } from './flame-model.ts'
import { GhostFace } from './GhostFace.tsx'
import { HeadFlame } from './HeadFlame.tsx'
import { TIERS, hash01 } from './ghost-model.ts'

export type FigureMotion = 'live' | 'still'

export interface GhostFigureProps {
  readonly tier: GhostKind
  /** Seeded_Random seed of the task id (seedOf). */
  readonly seed: number
  readonly expression: Expression
  /** 'still' shows one fixed frame and never animates (Card_Ghost, Reduced_Motion, Busy_Mode). */
  readonly motion: FigureMotion
  /** Optional readable part of the ids; uniqueness still comes from useId(). */
  readonly idPrefix?: string
  /** Rendered width in px; the height follows the 3:4 viewBox. Fills the parent when absent. */
  readonly width?: number
  /**
   * When set, a white copy of the body is drawn over the Body_Layers and
   * under the face with this class, at opacity 0 unless the class animates
   * it (the Phantom Dissolve brightening). It pulses and sways with the body.
   */
  readonly whiteOverlayClass?: string
  /**
   * SVG content in figure units drawn over the Body_Layers and under the
   * face, inside the core group, so it pulses with the body and never hides
   * a face part (the front chain bands of the Wraith Dissolve).
   */
  readonly overlay?: ReactNode
  /**
   * False leaves out the Aura's stars, sparks and orbit arc (Busy_Mode,
   * Requirement 9.1); the glow and the halo stay. True when absent.
   */
  readonly aura?: boolean
}

/** Body_Layers: scale about P0 and group opacity (design "Layers"). */
const LAYERS: readonly { readonly layer: FlameLayer; readonly scale: number; readonly opacity: number }[] = [
  { layer: 0, scale: 1, opacity: 0.93 },
  { layer: 1, scale: 0.8, opacity: 0.8 },
  { layer: 2, scale: 0.58, opacity: 0.6 },
]

const STAR_COLOUR = '#FFF6C8'

/** Gooey filter matrix: keep the colour, cut alpha with a steep threshold. */
const GOO_MATRIX = '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7'

/** Gooey blur in figure units: close licks merge, thin ones stay thin. */
const GOO_BLUR = 2

/** Blink: the open eyes squashed to a tenth of their height about the eye line (design "Flame algorithm"). */
const EYE_LINE = FACE.eyes[0].y
const EYES_CLOSED = `translate(0 ${EYE_LINE}) scale(1 0.1) translate(0 ${-EYE_LINE})`

/** Writes the blink squash only when it changes, so open eyes cost one read per frame. */
function writeBlink(el: SVGGElement | null, closed: boolean): void {
  if (el === null) {
    return
  }
  if (closed) {
    if (el.getAttribute('transform') !== EYES_CLOSED) {
      el.setAttribute('transform', EYES_CLOSED)
    }
  } else if (el.hasAttribute('transform')) {
    el.removeAttribute('transform')
  }
}

function toIdPart(text: string): string {
  return text.replace(/[^A-Za-z0-9]/g, '-')
}

/** `scale(s)` about the point P0. */
function scaleAboutPivot(s: number): string {
  if (s === 1) {
    return ''
  }
  const { x, y } = BODY_PIVOT
  return `translate(${x} ${y}) scale(${Math.round(s * 1000) / 1000}) translate(${-x} ${-y})`
}

/** Four-point star: four concave quadratic arcs around (cx, cy). */
function starPath(cx: number, cy: number, size: number): string {
  const c = size * 0.2
  const r = (n: number): number => Math.round(n * 100) / 100
  return [
    `M${r(cx)} ${r(cy - size)}`,
    `Q${r(cx + c)} ${r(cy - c)} ${r(cx + size)} ${r(cy)}`,
    `Q${r(cx + c)} ${r(cy + c)} ${r(cx)} ${r(cy + size)}`,
    `Q${r(cx - c)} ${r(cy + c)} ${r(cx - size)} ${r(cy)}`,
    `Q${r(cx - c)} ${r(cy - c)} ${r(cx)} ${r(cy - size)}`,
    'Z',
  ].join(' ')
}

/**
 * Orbit arc: ellipse rx 40, ry 9 about P0. Its circumference (Ramanujan) is
 * the dash pattern period, so one dash circles the body; the gt-orbit
 * keyframes in src/index.css move the dash offset by exactly this length.
 */
const ORBIT_RX = 40
const ORBIT_RY = 9
const ORBIT_LENGTH = 169.77
const ORBIT_DASH = 24
/** Where the dash sits in the still frame: in front of the lower body. */
const ORBIT_START = 33
const ORBIT_PERIOD_MS = 4000

/** Spark rise period (gt-spark keyframes). */
const SPARK_PERIOD_MS = 2200
const SPARK_START_Y = 80
const SPARK_RISE = 30

interface Star {
  readonly d: string
  readonly delayMs: number
  /** Twinkle period, 1.6 to 2.4 s. */
  readonly durationMs: number
}

/** One star per quadrant at a seeded angle and radius 44 to 54 from (60, 92). */
function starsFor(seed: number): readonly Star[] {
  const stars: Star[] = []
  for (let q = 0; q < 4; q += 1) {
    const angle = ((q * 90 + 15 + 60 * hash01(seed, 20, q)) * Math.PI) / 180
    const radius = 44 + 10 * hash01(seed, 21, q)
    const size = 2.5 + 1.5 * hash01(seed, 22, q)
    stars.push({
      d: starPath(60 + radius * Math.cos(angle), 92 + radius * Math.sin(angle), size),
      delayMs: -Math.round(2400 * hash01(seed, 23, q)),
      durationMs: 1600 + Math.round(800 * hash01(seed, 26, q)),
    })
  }
  return stars
}

interface Spark {
  readonly cx: number
  readonly cy: number
  readonly opacity: number
  readonly delayMs: number
}

/**
 * Sparks start near (44..76, 80) and rise 30 units while fading. The still
 * frame draws each at its seeded phase; live sparks start at y 80 and the
 * gt-spark keyframes, delayed by that phase, do the rise and fade.
 */
function sparksFor(seed: number, count: number): readonly Spark[] {
  const sparks: Spark[] = []
  for (let j = 0; j < count; j += 1) {
    const phase = (j + hash01(seed, 25, j)) / count
    sparks.push({
      cx: 44 + 32 * hash01(seed, 24, j),
      cy: SPARK_START_Y - SPARK_RISE * phase,
      opacity: 1 - phase,
      delayMs: -Math.round(SPARK_PERIOD_MS * phase),
    })
  }
  return sparks
}

function cssVars(vars: Readonly<Record<string, string>>): CSSProperties {
  return vars as CSSProperties
}

export function GhostFigure({
  tier,
  seed,
  expression,
  motion,
  idPrefix,
  width,
  whiteOverlayClass,
  overlay,
  aura = true,
}: GhostFigureProps): JSX.Element {
  const reactId = useId()
  const { frozenAt } = useContext(AnimationClockContext)
  const live = motion === 'live'
  const params = TIERS[tier]

  const base = `gt-${idPrefix === undefined ? '' : `${toIdPart(idPrefix)}-`}${toIdPart(reactId)}`
  const ids = {
    main: `${base}-main`,
    inner: `${base}-inner`,
    glow: `${base}-glow`,
    eye: `${base}-eye`,
    goo: `${base}-goo`,
    halo: `${base}-halo`,
    flame: [`${base}-flame0`, `${base}-flame1`, `${base}-flame2`] as const,
    mask: [`${base}-mask0`, `${base}-mask1`, `${base}-mask2`] as const,
    orbitClip: `${base}-orbit`,
    orbitBackClip: `${base}-orbit-back`,
  }

  // Still figures sit at the neutral pulse; live ones show the frame at t.
  const t = live ? (frozenAt ?? STILL_T) : STILL_T
  const d = live ? bodyPath(swayAt(seed, params, t)) : bodyPath(0)
  const coreTransform = live ? scaleAboutPivot(bodyScaleAt(seed, params, t)) : ''
  // Only live figures blink (Requirement 4.4); still ones keep their eyes open.
  const eyesTransform = live && blinkClosed(seed, t) ? EYES_CLOSED : undefined

  // Per-frame writes: the core group's pulse scale, the four copies of the
  // body path (halo and three layers) with the swayed tail tip, and the blink
  // squash of the open-eye group (absent for the closed-eye Expressions).
  const svgRef = useRef<SVGSVGElement>(null)
  const coreRef = useRef<SVGGElement>(null)
  const eyesRef = useRef<SVGGElement>(null)
  const pathRefs = useRef<(SVGPathElement | null)[]>([])
  const draw = useCallback(
    (now: number) => {
      const tierParams = TIERS[tier]
      coreRef.current?.setAttribute('transform', scaleAboutPivot(bodyScaleAt(seed, tierParams, now)))
      const path = bodyPath(swayAt(seed, tierParams, now))
      for (const el of pathRefs.current) {
        el?.setAttribute('d', path)
      }
      writeBlink(eyesRef.current, blinkClosed(seed, now))
    },
    [seed, tier],
  )
  useAnimationFrame(draw, live, svgRef)
  const pathRef =
    (index: number) =>
    (el: SVGPathElement | null): void => {
      pathRefs.current[index] = el
    }

  const stars = aura ? starsFor(seed) : []
  const sparks = aura ? sparksFor(seed, tier === 'wraith' ? 3 : 2) : []
  const animated = (name: string): string | undefined => (live ? `gt-anim ${name}` : undefined)

  // The orbit arc is drawn twice with the same moving dash: the far half
  // behind the body and the near half in front of it, so the dash passes
  // behind the ghost instead of across its face.
  const orbitDelay = `${-Math.round((ORBIT_START / ORBIT_LENGTH) * ORBIT_PERIOD_MS)}ms`
  const orbit = (clipId: string): JSX.Element => (
    <g transform={`rotate(-10 ${BODY_PIVOT.x} ${BODY_PIVOT.y})`}>
      <ellipse
        cx={BODY_PIVOT.x}
        cy={BODY_PIVOT.y}
        rx={ORBIT_RX}
        ry={ORBIT_RY}
        clipPath={`url(#${clipId})`}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeDasharray={`${ORBIT_DASH} ${Math.round((ORBIT_LENGTH - ORBIT_DASH) * 100) / 100}`}
        strokeDashoffset={-ORBIT_START}
        opacity={0.6}
        className={animated('gt-orbit')}
        style={live ? cssVars({ '--gt-delay': orbitDelay }) : undefined}
      />
    </g>
  )

  const size = width === undefined ? { width: '100%', height: '100%' } : { width, height: (width * 4) / 3 }

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 120 160"
      {...size}
      overflow="visible"
      aria-hidden="true"
      focusable="false"
      className="block"
    >
      <defs>
        <linearGradient id={ids.main} gradientUnits="userSpaceOnUse" x1={0} y1={145} x2={0} y2={66}>
          <stop offset={0} stopColor={params.main[0]} />
          <stop offset={0.5} stopColor={params.main[1]} />
          <stop offset={1} stopColor={params.main[2]} />
        </linearGradient>
        <linearGradient id={ids.inner} gradientUnits="userSpaceOnUse" x1={0} y1={145} x2={0} y2={66}>
          <stop offset={0} stopColor={params.inner[0]} />
          <stop offset={1} stopColor={params.inner[1]} />
        </linearGradient>
        {/* Flame paints, bottom (head top) to tip. */}
        <linearGradient id={ids.flame[0]} gradientUnits="userSpaceOnUse" x1={0} y1={72} x2={0} y2={24}>
          <stop offset={0} stopColor={params.main[1]} />
          <stop offset={1} stopColor={params.main[2]} />
        </linearGradient>
        <linearGradient id={ids.flame[1]} gradientUnits="userSpaceOnUse" x1={0} y1={72} x2={0} y2={24}>
          <stop offset={0} stopColor={params.inner[0]} />
          <stop offset={1} stopColor={params.inner[1]} />
        </linearGradient>
        <linearGradient id={ids.flame[2]} gradientUnits="userSpaceOnUse" x1={0} y1={72} x2={0} y2={24}>
          <stop offset={0} stopColor="#FFFFFF" />
          <stop offset={1} stopColor="#FFFFFF" />
        </linearGradient>
        <radialGradient id={ids.glow}>
          <stop offset={0} stopColor={params.glow} stopOpacity={0.5} />
          <stop offset={1} stopColor={params.glow} stopOpacity={0} />
        </radialGradient>
        <linearGradient id={ids.eye} x1={0} y1={0} x2={0} y2={1}>
          <stop offset={0} stopColor="#141B55" />
          <stop offset={0.55} stopColor="#2B5FC7" />
          <stop offset={1} stopColor="#7FD0FF" />
        </linearGradient>
        <filter
          id={ids.goo}
          filterUnits="userSpaceOnUse"
          x="-20%"
          y="-30%"
          width="140%"
          height="160%"
          colorInterpolationFilters="sRGB"
        >
          <feGaussianBlur stdDeviation={GOO_BLUR} />
          <feColorMatrix type="matrix" values={GOO_MATRIX} />
        </filter>
        <filter id={ids.halo} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={5} />
        </filter>
        {/* Halves of the orbit ellipse in its own (tilted) frame: lower = near side, upper = far side. */}
        <clipPath id={ids.orbitClip} clipPathUnits="userSpaceOnUse">
          <rect x={0} y={BODY_PIVOT.y} width={120} height={ORBIT_RY + 4} />
        </clipPath>
        <clipPath id={ids.orbitBackClip} clipPathUnits="userSpaceOnUse">
          <rect x={0} y={BODY_PIVOT.y - ORBIT_RY - 4} width={120} height={ORBIT_RY + 4} />
        </clipPath>
      </defs>

      <circle cx={60} cy={100} r={58} fill={`url(#${ids.glow})`} />

      <g ref={coreRef} transform={coreTransform || undefined}>
        <path ref={pathRef(0)} d={d} fill={params.glow} opacity={0.55} filter={`url(#${ids.halo})`} />
        {/* Back half of the orbit: behind the body, seen only beside it. */}
        {aura && orbit(ids.orbitBackClip)}

        {LAYERS.map(({ layer, scale, opacity }) => (
          <g key={layer} transform={scaleAboutPivot(scale) || undefined} opacity={opacity}>
            <HeadFlame
              seed={seed}
              tier={tier}
              layer={layer}
              filterId={ids.goo}
              gradientId={ids.flame[layer]}
              maskId={ids.mask[layer]}
              live={live}
            />
            <path
              ref={pathRef(layer + 1)}
              d={d}
              fill={layer === 0 ? `url(#${ids.main})` : layer === 1 ? `url(#${ids.inner})` : '#FFFFFF'}
            />
            {layer === 0 &&
              HANDS.map((h) => (
                <ellipse
                  key={h.cx}
                  cx={h.cx}
                  cy={h.cy}
                  rx={h.rx}
                  ry={h.ry}
                  transform={`rotate(${h.rotate} ${h.cx} ${h.cy})`}
                  fill={`url(#${ids.inner})`}
                />
              ))}
          </g>
        ))}

        {whiteOverlayClass !== undefined && (
          <path ref={pathRef(LAYERS.length + 1)} d={d} fill="#FFFFFF" opacity={0} className={whiteOverlayClass} />
        )}

        {/* Under the face, so brows, blush and sweat drops always paint over it. */}
        {overlay}

        <GhostFace
          expression={expression}
          eyeGradientId={ids.eye}
          eyesRef={eyesRef}
          eyesTransform={eyesTransform}
        />

        {/* Front half of the orbit, over the body and face. */}
        {aura && orbit(ids.orbitClip)}
      </g>

      {stars.map((s, q) => (
        <path
          key={q}
          d={s.d}
          fill={STAR_COLOUR}
          className={animated('gt-twinkle')}
          style={live ? cssVars({ '--gt-delay': `${s.delayMs}ms`, '--gt-dur': `${s.durationMs}ms` }) : undefined}
        />
      ))}
      {sparks.map((s, j) => (
        <circle
          key={j}
          cx={s.cx}
          cy={live ? SPARK_START_Y : s.cy}
          r={1.2}
          fill={params.spark}
          opacity={live ? undefined : s.opacity}
          className={animated('gt-spark')}
          style={live ? cssVars({ '--gt-delay': `${s.delayMs}ms` }) : undefined}
        />
      ))}
    </svg>
  )
}
