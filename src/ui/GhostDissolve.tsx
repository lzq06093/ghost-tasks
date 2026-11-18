// The Dissolve of a completed task's ghost (GT-07 Requirements 7.5 and 7.6,
// design "Lifecycle and dissolves"). Feedback only: it changes no data.
//
// Rendered by a Leaving_Ghost in place of its figure, inside the figure frame
// (the 120 x 160 unit box of the Ghost_Figure), so every length below is a
// percentage of that frame or a figure unit inside an SVG overlay.
//
// Timing: CSS keyframes on the dissolve timeline (src/index.css) do every
// motion. Each animated element carries gt-anim with --gt-delay set to its
// start on that timeline, so a frozen frame (`.gt-frozen` with --gt-t) shows
// the dissolve at t. Only the face changes by re-render: `elapsedMs` picks it
// through dissolveExpression. An element that appears with a later face (the
// Phantom halo) starts its own animation when it mounts; --gt-step tells the
// CSS where on the dissolve timeline that mount happened in a frozen frame
// (0 in live time, where the mount itself is the start).
//
// --gt-lift is the distance from the frame bottom to the scene top: the Wisp
// flies up by it, and the Phantom beam reaches up by it to the scene top.
//
// The Wraith Dissolve (Requirements 7.7 to 7.12, task 9.3) is drawn by
// WraithDissolve below: a crack, four chains, squash, struggle, sink, smoke.

import { useContext, useId } from 'react'
import type { CSSProperties, JSX } from 'react'
import type { GhostKind } from '../domain/index.ts'
import { CHAINS, CRACK_Y, LINK, approachBand, chainLinks } from './figure-geometry.ts'
import type { ChainLink } from './figure-geometry.ts'
import { AnimationClockContext } from './flame-loop.ts'
import { GhostFigure } from './GhostFigure.tsx'
import type { FigureMotion } from './GhostFigure.tsx'
import { DISSOLVE_MS, dissolveExpression, dissolveStepAt, hash01 } from './ghost-model.ts'

export interface GhostDissolveProps {
  readonly tier: GhostKind
  /** Seeded_Random seed of the task id (seedOf). */
  readonly seed: number
  /** Time since the exit started, ms; picks the face. */
  readonly elapsedMs: number
  /** Distance from the figure frame's bottom to the scene top, px. */
  readonly liftPx: number
  /** Figure width in px (the frame is 4/3 as tall). */
  readonly width: number
  /**
   * 'still' keeps the flames still and leaves out the Aura (Busy_Mode, D13,
   * Requirement 9.1); the dissolve motion still plays. Under Reduced_Motion
   * the Scene_Ghost shows a fade instead and never renders this component.
   */
  readonly motion: FigureMotion
}

/** Cream token of ui-style.md, for the Wisp stars. */
const CREAM = '#FFF6E6'
/** Halo gold of docs/visual-design.md, for the Phantom sparkles. */
const GOLD = '#FFE38A'
/**
 * Pumpkin orange of ui-style.md as a thin rim on the Phantom sparkles: gold
 * on the cream-to-gold beam has too little contrast, the warm rim keeps the
 * sparkles visible on the beam and on the night sky (checkpoint 10).
 */
const SPARKLE_EDGE = '#FF8A2B'
/** Rim width in figure units; drawn under the fill (paint-order stroke), so the star keeps its size. */
const SPARKLE_EDGE_WIDTH = 0.8

/** Motion class of the figure for the Wisp and Phantom Dissolves. */
const FIGURE_MOTION: Readonly<Record<'wisp' | 'phantom', string>> = {
  wisp: 'gt-wisp-fly',
  phantom: 'gt-phantom-rise',
}

/**
 * The Phantom beam: from above the scene top down to just below the tail tip
 * (y 150 of 160). It starts 12 px above the scene top, past the float (up to
 * 3 px), the edge blur and the glow, so the scene's clip always cuts it at
 * the top edge and it never shows a gap there (checkpoint 10).
 */
const BEAM_STYLE: CSSProperties = {
  left: '15%',
  width: '70%',
  top: 'calc(100% - var(--gt-lift, 200px) - 12px)',
  bottom: '6%',
}

/** The pool of light the beam makes on the ground, centred at y 147. */
const POOL_STYLE: CSSProperties = { left: '16%', width: '68%', top: '86%', height: '12%' }

function round2(n: number): string {
  return String(Math.round(n * 100) / 100)
}

/** Four-point star of half-size `size` centred at the origin: four concave quadratic arcs. */
function starPath(size: number): string {
  const s = round2(size)
  const c = round2(size * 0.2)
  return `M0 -${s} Q${c} -${c} ${s} 0 Q${c} ${c} 0 ${s} Q-${c} ${c} -${s} 0 Q-${c} -${c} 0 -${s} Z`
}

interface Burst {
  /** Start point in figure units. */
  readonly x: number
  readonly y: number
  /** Half-size in figure units. */
  readonly size: number
  /** Travel in figure units. */
  readonly dx: number
  readonly dy: number
  /** Start and length on the dissolve timeline, ms. */
  readonly delayMs: number
  readonly durationMs: number
}

/**
 * Seven cream stars bursting from the body to a radius of 24 to 30 units,
 * starting from 0.6 s (with a seeded stagger) and gone by 1.3 s.
 */
function wispStars(seed: number): readonly Burst[] {
  const stars: Burst[] = []
  const count = 7
  for (let j = 0; j < count; j += 1) {
    const angle = ((-90 + (360 * j) / count + 24 * (hash01(seed, 40, j) - 0.5)) * Math.PI) / 180
    const radius = 24 + 6 * hash01(seed, 41, j)
    const delayMs = 600 + Math.round(80 * hash01(seed, 43, j))
    stars.push({
      x: 60,
      y: 104,
      size: 2.2 + 1.4 * hash01(seed, 42, j),
      dx: radius * Math.cos(angle),
      dy: radius * Math.sin(angle),
      delayMs,
      durationMs: 1300 - delayMs,
    })
  }
  return stars
}

/**
 * Eight gold sparkles where the rising body is at 1.4 s (about 32 units up),
 * drifting up 18 to 32 units from 1.4 s (with a seeded stagger) until 2.0 s.
 */
function phantomSparkles(seed: number): readonly Burst[] {
  const sparkles: Burst[] = []
  for (let j = 0; j < 8; j += 1) {
    const delayMs = 1400 + Math.round(150 * hash01(seed, 55, j))
    sparkles.push({
      x: 60 + 22 * (2 * hash01(seed, 50, j) - 1),
      y: 68 + 22 * (2 * hash01(seed, 51, j) - 1),
      size: 1.6 + 1.2 * hash01(seed, 54, j),
      dx: 8 * (2 * hash01(seed, 52, j) - 1),
      dy: -(18 + 14 * hash01(seed, 53, j)),
      delayMs,
      durationMs: 2000 - delayMs,
    })
  }
  return sparkles
}

function burstStyle(b: Burst): CSSProperties {
  return {
    '--gt-delay': `${b.delayMs}ms`,
    '--gt-dur': `${b.durationMs}ms`,
    '--gt-dx': `${round2(b.dx)}px`,
    '--gt-dy': `${round2(b.dy)}px`,
  } as CSSProperties
}

/** Stars or sparkles over the figure frame, in figure units, with an optional outline colour. */
function BurstLayer({
  bursts,
  colour,
  className,
  edge,
}: {
  readonly bursts: readonly Burst[]
  readonly colour: string
  readonly className: string
  readonly edge?: string
}): JSX.Element {
  return (
    <svg
      viewBox="0 0 120 160"
      overflow="visible"
      aria-hidden="true"
      focusable="false"
      className="pointer-events-none absolute inset-0 block size-full"
    >
      {bursts.map((b, j) => (
        <g key={j} transform={`translate(${round2(b.x)} ${round2(b.y)})`}>
          <path
            d={starPath(b.size)}
            fill={colour}
            stroke={edge}
            strokeWidth={edge === undefined ? undefined : SPARKLE_EDGE_WIDTH}
            strokeLinejoin={edge === undefined ? undefined : 'round'}
            paintOrder={edge === undefined ? undefined : 'stroke'}
            className={`gt-anim ${className}`}
            style={burstStyle(b)}
          />
        </g>
      ))}
    </svg>
  )
}

// ---------------------------------------------------------------------------
// Wraith, "dragged away by chains" (4.5 s)
// ---------------------------------------------------------------------------
//
// Back to front, in figure units (the overlays use the viewBox 0 0 120 190,
// which extends the figure frame downwards):
// 1. The crack, centred on the line y = CRACK_Y: a soft orange-to-gold glow,
//    a warm rim and a dark centre. It opens over 0.5 s and closes from 3.4 s
//    to 3.9 s (gt-wraith-crack).
// 2. A clip box that hides everything below the crack line, so the ghost and
//    its chains go into the crack instead of in front of the ground.
// 3. Inside the clip, one mover (gt-wraith-body) that squashes at 1.1 s,
//    struggles with one wobble from 1.8 s and sinks from 2.5 s to 3.4 s, all
//    about the middle of the crack. It holds the straight approach chains
//    (behind the body) and the figure. The figure's overlay draws the front
//    bands over the face inside its pulsing core group, so the bands pulse
//    with the body and stay inside its outline (Property 10).
// 4. Three round smoke puffs from about 3.45 s to 4.5 s.
//
// The chains launch in CHAINS order from 0.45 s, 0.1 s apart. The links of a
// chain grow one after another, first along the straight approach out of the
// crack, then along the front band, within 0.35 s, so the last chain is done
// at 1.1 s, when the chains tighten and the face turns from angry to panic.
// The Scene_Ghost box holds its float during this Dissolve (SceneGhost.tsx),
// so the crack stays still in the ground.

/** First chain launch, the stagger between chains and one chain's growth time, ms. */
const CHAIN_START_MS = 450
const CHAIN_STAGGER_MS = 100
const CHAIN_MS = 350
/** One link grows in this long (gt-wraith-link in src/index.css). */
const LINK_GROW_MS = 80

/** The smoke puffs start about here and are gone when the Dissolve ends. */
const SMOKE_START_MS = 3450

/** Height of the overlay viewBox and of the figure frame, in figure units. */
const OVERLAY_UNITS = 190
const FRAME_UNITS = 160

/** Light lavender grey links with a darker edge (D29). */
const CHAIN_FILL = '#D8D0F0'
const CHAIN_EDGE = '#8E84B8'
/** Night sky medium of ui-style.md: the dark inside of the crack. */
const CRACK_DARK = '#241C4A'
/** Pumpkin orange and the halo gold: the only light in the crack (Requirement 7.12). */
const CRACK_ORANGE = '#FF8A2B'
const CRACK_GOLD = '#FFE38A'
/** Secondary text colour of ui-style.md, for soft smoke. */
const SMOKE = '#A99FCB'

/** Half sizes of the crack's soft glow, warm rim and dark centre, in figure units. */
const CRACK = { glowRx: 36, glowRy: 9, rimRx: 25, rimRy: 4.2, darkRx: 21, darkRy: 2.6 } as const

/** The crack line as a percentage of the figure frame height. */
const CRACK_PERCENT = `${round2((CRACK_Y / FRAME_UNITS) * 100)}%`

/** Overlay SVGs: top-aligned with the figure frame and 190 units tall. */
const OVERLAY_STYLE: CSSProperties = {
  left: 0,
  top: 0,
  width: '100%',
  height: `${round2((OVERLAY_UNITS / FRAME_UNITS) * 100)}%`,
}

/** Keeps everything above the crack line, with room for flame, stars and glow on the other sides. */
const ABOVE_CRACK_STYLE: CSSProperties = {
  clipPath: `polygon(-60% -60%, 160% -60%, 160% ${CRACK_PERCENT}, -60% ${CRACK_PERCENT})`,
}

/** The mover squashes, wobbles and sinks about the middle of the crack. */
const MOVER_STYLE: CSSProperties = { transformOrigin: `50% ${CRACK_PERCENT}` }

interface TimedLink extends ChainLink {
  /** Start of the link's growth on the Dissolve timeline, ms. */
  readonly delayMs: number
}

interface TimedChain {
  readonly side: 'left' | 'right'
  /** Links of the straight approach from the crack, drawn behind the body. */
  readonly approach: readonly TimedLink[]
  /** Links of the front band, drawn over the body. */
  readonly band: readonly TimedLink[]
}

/**
 * The four chains with the growth time of every link. The geometry is the one
 * Property 10 checks (CHAINS, approachBand, chainLinks) and has no randomness.
 */
const WRAITH_CHAINS: readonly TimedChain[] = CHAINS.map((chain, c) => {
  const approach = chainLinks(approachBand(chain))
  const band = chainLinks(chain.band)
  const count = approach.length + band.length
  const start = CHAIN_START_MS + c * CHAIN_STAGGER_MS
  const step = count > 1 ? (CHAIN_MS - LINK_GROW_MS) / (count - 1) : 0
  const timed = (link: ChainLink, j: number): TimedLink => ({ ...link, delayMs: Math.round(start + j * step) })
  return {
    side: chain.side,
    approach: approach.map((link, j) => timed(link, j)),
    band: band.map((link, j) => timed(link, approach.length + j)),
  }
})

/**
 * One link at its place on the chain, growing in at its time. The ring is a
 * face-on oval, a light line on a darker edge; the bar is an edge-on rounded
 * bar, light on a darker edge (paint-order stroke). Both stay within LINK's
 * sizes plus half the stroke, the extent Property 10 checks. Round shapes
 * only, no spikes (Requirement 7.12).
 */
function Link({ link }: { readonly link: TimedLink }): JSX.Element {
  return (
    <g transform={`translate(${round2(link.x)} ${round2(link.y)}) rotate(${round2(link.angle)})`}>
      <g className="gt-anim gt-wraith-link" style={{ '--gt-delay': `${link.delayMs}ms` } as CSSProperties}>
        {link.kind === 'ring' ? (
          <>
            <ellipse rx={LINK.ringRx} ry={LINK.ringRy} fill="none" stroke={CHAIN_EDGE} strokeWidth={LINK.stroke} />
            <ellipse rx={LINK.ringRx} ry={LINK.ringRy} fill="none" stroke={CHAIN_FILL} strokeWidth={LINK.stroke * 0.45} />
          </>
        ) : (
          <rect
            x={-LINK.barW / 2}
            y={-LINK.barH / 2}
            width={LINK.barW}
            height={LINK.barH}
            rx={LINK.barH / 2}
            fill={CHAIN_FILL}
            stroke={CHAIN_EDGE}
            strokeWidth={LINK.stroke}
            paintOrder="stroke"
          />
        )}
      </g>
    </g>
  )
}

/** The front bands: one X under the chin and one above the eyes, over the face. */
function FrontBands(): JSX.Element {
  return (
    <g data-part="chain-bands">
      {WRAITH_CHAINS.map((chain, c) => (
        <g key={c} data-chain-band={chain.side}>
          {chain.band.map((link, j) => (
            <Link key={j} link={link} />
          ))}
        </g>
      ))}
    </g>
  )
}

/** Three round smoke puffs rising from the closing crack, seeded per ghost. */
function wraithSmoke(seed: number): readonly Burst[] {
  const puffs: Burst[] = []
  for (let j = 0; j < 3; j += 1) {
    const delayMs = SMOKE_START_MS + 100 * j + Math.round(60 * hash01(seed, 60, j))
    puffs.push({
      x: 60 + 13 * (j - 1) + 3 * (2 * hash01(seed, 61, j) - 1),
      y: CRACK_Y - 2,
      size: 1.4 + 0.5 * hash01(seed, 62, j),
      dx: 5 * (j - 1) + 3 * (2 * hash01(seed, 63, j) - 1),
      dy: -(18 + 10 * hash01(seed, 64, j)),
      delayMs,
      durationMs: DISSOLVE_MS.wraith - delayMs,
    })
  }
  return puffs
}

const overlayClass = 'pointer-events-none absolute block'

interface WraithDissolveProps {
  readonly seed: number
  readonly elapsedMs: number
  readonly width: number
  readonly motion: FigureMotion
}

function WraithDissolve({ seed, elapsedMs, width, motion }: WraithDissolveProps): JSX.Element {
  const base = `gt-wraith-${useId().replace(/[^A-Za-z0-9]/g, '-')}`
  const glowId = `${base}-glow`
  const rimId = `${base}-rim`
  const smoke = wraithSmoke(seed)

  return (
    <span data-dissolve="wraith" className="gt-dissolve-wraith relative block" style={{ '--gt-delay': '0ms' } as CSSProperties}>
      <svg
        viewBox={`0 0 120 ${OVERLAY_UNITS}`}
        overflow="visible"
        aria-hidden="true"
        focusable="false"
        data-part="crack"
        className={overlayClass}
        style={OVERLAY_STYLE}
      >
        <defs>
          <radialGradient id={glowId}>
            <stop offset={0} stopColor={CRACK_GOLD} stopOpacity={0.85} />
            <stop offset={0.5} stopColor={CRACK_ORANGE} stopOpacity={0.45} />
            <stop offset={1} stopColor={CRACK_ORANGE} stopOpacity={0} />
          </radialGradient>
          <radialGradient id={rimId}>
            <stop offset={0.7} stopColor={CRACK_GOLD} />
            <stop offset={1} stopColor={CRACK_ORANGE} />
          </radialGradient>
        </defs>
        <g className="gt-anim gt-wraith-crack">
          <ellipse cx={60} cy={CRACK_Y} rx={CRACK.glowRx} ry={CRACK.glowRy} fill={`url(#${glowId})`} />
          <ellipse cx={60} cy={CRACK_Y} rx={CRACK.rimRx} ry={CRACK.rimRy} fill={`url(#${rimId})`} />
          <ellipse cx={60} cy={CRACK_Y} rx={CRACK.darkRx} ry={CRACK.darkRy} fill={CRACK_DARK} />
          {/* Warm light from deep inside, on the far wall of the crack. */}
          <ellipse cx={60} cy={CRACK_Y - 1} rx={13} ry={0.8} fill={CRACK_GOLD} opacity={0.5} />
        </g>
      </svg>

      <span className="relative block" style={ABOVE_CRACK_STYLE}>
        <span className="gt-anim gt-wraith-body relative block" style={MOVER_STYLE}>
          <svg
            viewBox={`0 0 120 ${OVERLAY_UNITS}`}
            overflow="visible"
            aria-hidden="true"
            focusable="false"
            data-part="chain-approaches"
            className={overlayClass}
            style={OVERLAY_STYLE}
          >
            {WRAITH_CHAINS.map((chain, c) => (
              <g key={c} data-chain-approach={chain.side}>
                {chain.approach.map((link, j) => (
                  <Link key={j} link={link} />
                ))}
              </g>
            ))}
          </svg>
          <span className="relative block">
            <GhostFigure
              tier="wraith"
              seed={seed}
              expression={dissolveExpression('wraith', elapsedMs)}
              motion={motion}
              aura={motion === 'live'}
              idPrefix="dissolve"
              width={width}
              overlay={<FrontBands />}
            />
          </span>
        </span>
      </span>

      <svg
        viewBox={`0 0 120 ${OVERLAY_UNITS}`}
        overflow="visible"
        aria-hidden="true"
        focusable="false"
        className={overlayClass}
        style={OVERLAY_STYLE}
      >
        {smoke.map((b, j) => (
          <g key={j} transform={`translate(${round2(b.x)} ${round2(b.y)})`}>
            <g className="gt-anim gt-wraith-smoke" style={burstStyle(b)} fill={SMOKE}>
              <circle cy={round2(-0.6 * b.size)} r={round2(2.6 * b.size)} />
              <circle cx={round2(-2.3 * b.size)} cy={round2(0.9 * b.size)} r={round2(1.9 * b.size)} />
              <circle cx={round2(2.3 * b.size)} cy={round2(0.9 * b.size)} r={round2(1.9 * b.size)} />
            </g>
          </g>
        ))}
      </svg>
    </span>
  )
}

export function GhostDissolve({ tier, seed, elapsedMs, liftPx, width, motion }: GhostDissolveProps): JSX.Element {
  const { frozenAt } = useContext(AnimationClockContext)
  if (tier === 'wraith') {
    return <WraithDissolve seed={seed} elapsedMs={elapsedMs} width={width} motion={motion} />
  }
  const expression = dissolveExpression(tier, elapsedMs)
  const stepAt = frozenAt === null ? 0 : dissolveStepAt(tier, elapsedMs)

  const rootStyle = {
    '--gt-lift': `${round2(liftPx)}px`,
    '--gt-step': `${stepAt}ms`,
    // Every animation below starts with the dissolve unless it sets its own delay.
    '--gt-delay': '0ms',
  } as CSSProperties

  return (
    <span data-dissolve={tier} className={`gt-dissolve-${tier} relative block`} style={rootStyle}>
      {tier === 'phantom' && (
        <>
          {/* The wrapper opens and closes the beam and softens its edges; the shaft holds the clipped light. */}
          <span className="gt-anim gt-phantom-light gt-phantom-beam absolute block" style={BEAM_STYLE}>
            <span className="gt-phantom-shaft absolute inset-0 block" />
          </span>
          <span className="gt-anim gt-phantom-light gt-phantom-pool absolute block rounded-full" style={POOL_STYLE} />
        </>
      )}
      {/* Positioned, so it paints above the beam in document order. */}
      <span className={`gt-anim ${FIGURE_MOTION[tier]} relative block`}>
        <GhostFigure
          tier={tier}
          seed={seed}
          expression={expression}
          motion={motion}
          aura={motion === 'live'}
          idPrefix="dissolve"
          width={width}
          whiteOverlayClass={tier === 'phantom' ? 'gt-phantom-brighten' : undefined}
        />
      </span>
      {tier === 'wisp' && <BurstLayer bursts={wispStars(seed)} colour={CREAM} className="gt-wisp-star" />}
      {tier === 'phantom' && (
        <BurstLayer bursts={phantomSparkles(seed)} colour={GOLD} className="gt-phantom-sparkle" edge={SPARKLE_EDGE} />
      )}
    </span>
  )
}
