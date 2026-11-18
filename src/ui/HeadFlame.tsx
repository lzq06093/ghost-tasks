// Head_Flame of one Body_Layer (GT-07 design, "Flame algorithm").
//
// Every Flame_Tongue, break-off tip and the bed is a unit ellipse placed by a
// single `transform`. The ellipses are drawn white through the figure's gooey
// filter (blur, then a steep alpha threshold, so close tongues merge and far
// pieces split apart) into a mask. The mask cuts the flame out of a rectangle
// painted with the layer's flame gradient. Painting the ellipses directly
// would not work: a userSpaceOnUse gradient would follow each ellipse's own
// transform. The bed is a tall dome over the narrow head top, so the flame
// base is about as wide as the head where it leaves the outline and head and
// flame read as one teardrop.
//
// The first render writes the frame at `frozenAt ?? STILL_T` (live) or
// STILL_T (still), so jsdom and browsers without requestAnimationFrame show a
// full flame. A live flame then registers with the shared loop (D15), which
// writes one `transform` per ellipse per frame through refs and never
// re-renders React. A still flame registers nothing.

import { useCallback, useContext, useRef } from 'react'
import type { JSX } from 'react'
import type { GhostKind } from '../domain/index.ts'
import { AnimationClockContext, useAnimationFrame } from './flame-loop.ts'
import { STILL_T, bedFrame, ellipseTransform, tongueFrame } from './flame-model.ts'
import type { FlameLayer } from './flame-model.ts'
import { TIERS } from './ghost-model.ts'

export interface HeadFlameProps {
  readonly seed: number
  readonly tier: GhostKind
  readonly layer: FlameLayer
  /** Id of the figure's gooey filter. */
  readonly filterId: string
  /** Id of this layer's flame gradient. */
  readonly gradientId: string
  /** Id for this layer's flame mask; unique per figure and layer. */
  readonly maskId: string
  /** Live flames follow the animation clock; still flames always show STILL_T. */
  readonly live: boolean
}

/** Transform of a tip slot whose tongue has no tip in this cycle. */
const HIDDEN = 'scale(0)'

/** Area the flame may cover, in figure units (head top at y 64). */
const FLAME_AREA = { x: -10, y: -30, width: 140, height: 120 } as const

/** Writes a transform only when it changed, so idle tip slots cost nothing. */
function writeTransform(el: Element | null | undefined, value: string): void {
  if (el != null && el.getAttribute('transform') !== value) {
    el.setAttribute('transform', value)
  }
}

export function HeadFlame({
  seed,
  tier,
  layer,
  filterId,
  gradientId,
  maskId,
  live,
}: HeadFlameProps): JSX.Element {
  const { frozenAt } = useContext(AnimationClockContext)
  const t = live ? (frozenAt ?? STILL_T) : STILL_T
  const params = TIERS[tier]
  const count = params.tongues[layer]

  const rootRef = useRef<SVGGElement>(null)
  // The mask group's children, in order: the bed, then per tongue its
  // ellipse and (outer and middle layers) its tip slot.
  const piecesRef = useRef<SVGGElement>(null)

  const draw = useCallback(
    (now: number) => {
      const group = piecesRef.current
      if (group === null) {
        return
      }
      const tierParams = TIERS[tier]
      const children = group.children
      writeTransform(children[0], ellipseTransform(bedFrame(seed, tierParams, now)))
      const n = tierParams.tongues[layer]
      const stride = layer === 2 ? 1 : 2
      for (let i = 0; i < n; i += 1) {
        const frame = tongueFrame(seed, tierParams, layer, i, now)
        const at = 1 + stride * i
        writeTransform(children[at], ellipseTransform(frame))
        if (layer !== 2) {
          const tip = frame.tip === null ? HIDDEN : ellipseTransform(frame.tip)
          writeTransform(children[at + 1], tip)
        }
      }
    },
    [seed, tier, layer],
  )
  useAnimationFrame(draw, live, rootRef)

  const pieces: JSX.Element[] = []
  for (let i = 0; i < count; i += 1) {
    const frame = tongueFrame(seed, params, layer, i, t)
    pieces.push(<ellipse key={`t${i}`} rx={1} ry={1} transform={ellipseTransform(frame)} />)
    // The inner core has no tips. Outer and middle layers keep one tip slot
    // per tongue, because a tongue gets or loses its tip with every cycle.
    if (layer !== 2) {
      const tip = frame.tip === null ? HIDDEN : ellipseTransform(frame.tip)
      pieces.push(<ellipse key={`p${i}`} rx={1} ry={1} transform={tip} />)
    }
  }

  return (
    <g ref={rootRef}>
      <mask id={maskId} maskUnits="userSpaceOnUse" {...FLAME_AREA}>
        <g ref={piecesRef} filter={`url(#${filterId})`} fill="#FFFFFF">
          <ellipse rx={1} ry={1} transform={ellipseTransform(bedFrame(seed, params, t))} />
          {pieces}
        </g>
      </mask>
      <rect {...FLAME_AREA} fill={`url(#${gradientId})`} mask={`url(#${maskId})`} />
    </g>
  )
}
