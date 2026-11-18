// One Body_Layer with its Head_Flame as a single painted shape (GT-07 design,
// "Flame algorithm", D67).
//
// Every Flame_Tongue, break-off tip and the bed is a unit ellipse placed by a
// single `transform`. The ellipses are drawn white through the figure's gooey
// filter (blur, then a steep alpha threshold, so close tongues merge and far
// pieces split apart) into the layer's mask, next to the layer's body path,
// which is drawn white without the filter so its outline stays smooth. One
// rectangle painted with the layer's gradient (body and flame together) is
// cut out by that mask, so body and flame are one shape with no join inside
// the layer, and the edge between two layers above the eyes is the flame
// outline. Painting the ellipses directly would not work: a userSpaceOnUse
// gradient would follow each ellipse's own transform.
//
// The first render writes the frame at `frozenAt ?? STILL_T` (live) or
// STILL_T (still), so jsdom and browsers without requestAnimationFrame show a
// full flame. A live flame then registers with the shared loop (D15), which
// writes one `transform` per ellipse per frame through refs and never
// re-renders React. A still flame registers nothing.

import { useCallback, useContext, useRef } from 'react'
import type { JSX, ReactNode } from 'react'
import type { GhostKind } from '../domain/index.ts'
import { AnimationClockContext, useAnimationFrame } from './flame-loop.ts'
import { STILL_T, ellipseTransform, layerBedFrame, tongueFrame } from './flame-model.ts'
import type { FlameLayer } from './flame-model.ts'
import { TIERS } from './ghost-model.ts'

export interface HeadFlameProps {
  readonly seed: number
  readonly tier: GhostKind
  readonly layer: FlameLayer
  /** Id of the figure's gooey filter. */
  readonly filterId: string
  /** Paint of the whole layer, body and flame (a gradient url or a colour). */
  readonly fill: string
  /** Id for this layer's mask; unique per figure and layer. */
  readonly maskId: string
  /** The layer's body path, filled white; it goes into the mask unfiltered. */
  readonly body: ReactNode
  /** Live flames follow the animation clock; still flames always show STILL_T. */
  readonly live: boolean
}

/** Transform of a tip slot whose tongue has no tip in this cycle. */
const HIDDEN = 'scale(0)'

/** Area the layer (flame from y -30, body down to the tail at y 146) may cover, in figure units. */
const LAYER_AREA = { x: -10, y: -30, width: 140, height: 190 } as const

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
  fill,
  maskId,
  body,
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
      writeTransform(children[0], ellipseTransform(layerBedFrame(seed, tierParams, layer, now)))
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
      <mask id={maskId} maskUnits="userSpaceOnUse" {...LAYER_AREA}>
        {body}
        <g ref={piecesRef} filter={`url(#${filterId})`} fill="#FFFFFF">
          <ellipse rx={1} ry={1} transform={ellipseTransform(layerBedFrame(seed, params, layer, t))} />
          {pieces}
        </g>
      </mask>
      <rect {...LAYER_AREA} fill={fill} mask={`url(#${maskId})`} />
    </g>
  )
}
